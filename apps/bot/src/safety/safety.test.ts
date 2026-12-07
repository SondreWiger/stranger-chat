/**
 * Integration tests for the safety layer. Runs only when TEST_DATABASE_URL is set (tables are wiped).
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createPrismaClient, ReportReason } from "@stranger-chat/db";
import type { MessageCreateOptions } from "discord.js";
import type { Transport } from "../discord/transport.js";
import { fileAppeal } from "../services/appeals.js";
import { ChatService } from "../services/chat.js";
import { FeedbackService } from "../services/feedback.js";
import { deleteUserData, runRetention } from "../services/retention.js";
import { UserService } from "../services/users.js";
import { SafetyActions, type AlertSink } from "./actions.js";
import { ChildSafetyCheck, EvidenceRecorder, ImageScanCheck, LinkCheck, RateLimitCheck } from "./checks.js";
import { EvidenceBuffer } from "./evidence.js";
import { MediaReviewRecorder } from "./media.js";
import { SafetyPipeline } from "./pipeline.js";
import type { ImageScanner } from "./scanner.js";

const url = process.env.TEST_DATABASE_URL;
const d = url ? describe : describe.skip;

class FakeTransport {
  sent: { to: string; payload: MessageCreateOptions }[] = [];
  async send(to: string, payload: MessageCreateOptions) {
    this.sent.push({ to, payload });
  }
  async typing() {}
  forget() {}
  titles(id: string) {
    return this.sent
      .filter((s) => s.to === id)
      .map((s) => (s.payload.embeds?.[0] as { data?: { title?: string } } | undefined)?.data?.title ?? s.payload.content);
  }
  relayedTo(id: string) {
    return this.sent.filter((s) => s.to === id && !s.payload.embeds);
  }
}

d("safety", () => {
  const db = createPrismaClient(url);
  const users = new UserService(db);
  const feedback = new FeedbackService(db);
  let t: FakeTransport;
  let chat: ChatService;
  let actions: SafetyActions;
  let alerts: string[];
  let csamUrls: Set<string>;

  beforeEach(async () => {
    await db.$executeRawUnsafe(
      'TRUNCATE "Rating","Report","Ban","ChatSession","User","Flag","Evidence","Appeal","Escalation","AuditLog","MediaItem" CASCADE',
    );
    t = new FakeTransport();
    alerts = [];
    csamUrls = new Set();
    const sink: AlertSink = { send: async (x) => void alerts.push(x) };
    const scanner: ImageScanner = {
      name: "fake",
      scan: async (u) => ({ match: csamUrls.has(u), reference: "ref-1", provider: "fake" }),
    };
    const evidence = new EvidenceBuffer(db);
    const pipeline = new SafetyPipeline();
    const tr = t as unknown as Transport;
    chat = new ChatService(db, tr, { INTEREST_WAIT_SECONDS: 15, QUEUE_TIMEOUT_MINUTES: 10, CHAT_IDLE_MINUTES: 15 }, pipeline, (id) =>
      users.blockedIds(id),
    );
    actions = new SafetyActions(db, users, chat, tr, evidence, sink);
    pipeline.add(new EvidenceRecorder(evidence));
    pipeline.add(new RateLimitCheck(tr, actions, evidence));
    pipeline.add(new ChildSafetyCheck(actions, evidence));
    pipeline.add(new LinkCheck(tr, actions, evidence));
    pipeline.add(new ImageScanCheck(scanner, tr, actions, evidence));
    pipeline.add(new MediaReviewRecorder(db));
  });
  afterAll(() => db.$disconnect());

  async function pair(a: string, b: string, nsfw = false) {
    for (const id of [a, b]) {
      await users.acceptRules(id);
      const u = await db.user.update({ where: { id }, data: { nsfwOptIn: nsfw } });
      await chat.enqueue(u);
    }
    await chat.tick();
    const s = chat.sessionOf(a);
    if (!s) throw new Error("not matched");
    return s;
  }
  const say = (from: string, content: string, attachments: { url: string; name: string }[] = []) =>
    chat.relay({
      from,
      content,
      attachments: attachments.map((a) => ({ ...a, size: 100, contentType: "image/png" })),
    });

  it("bans a user who says they are a minor, blocks the message and keeps evidence", async () => {
    const s = await pair("1", "2", true);
    await say("2", "hey whats up");
    expect(await say("1", "hi im 15")).toBe("blocked");

    expect(t.relayedTo("2").map((m) => m.payload.content)).not.toContain("hi im 15");
    expect(await users.activeBan("1")).toMatchObject({ reason: "MINOR" });
    expect(chat.sessionOf("2")).toBeUndefined();
    expect(t.titles("2").at(-1)).toBe("The stranger left the chat");

    const flags = await db.flag.findMany({ orderBy: { createdAt: "asc" } });
    expect(flags.map((f) => [f.userId, f.kind, f.severity])).toEqual([
      ["1", "MINOR_SIGNAL", 3],
      ["2", "MINOR_CONTACT", 3],
    ]);
    const ev = await db.evidence.findFirstOrThrow({ where: { sessionId: s.id } });
    const msgs = ev.messages as { content: string; blocked?: boolean }[];
    expect(msgs.map((m) => m.content)).toEqual(["hey whats up", "hi im 15"]);
    expect(msgs[1]!.blocked).toBe(true);
    expect(ev.expiresAt.getTime() - Date.now()).toBeGreaterThan(360 * 86_400_000);
    expect(alerts.length).toBeGreaterThan(0);
  });

  it("flags but does not ban weak signals", async () => {
    await pair("1", "2");
    expect(await say("1", "my 9th grade teacher was strict")).toBe("relayed");
    expect(await users.activeBan("1")).toBeNull();
    expect(await db.flag.count({ where: { kind: "MINOR_SIGNAL", severity: 2 } })).toBe(1);
  });

  it("blocks early links and IP loggers", async () => {
    await pair("1", "2");
    expect(await say("1", "https://example.com")).toBe("blocked");
    await say("1", "hi");
    await say("1", "how are you");
    expect(await say("1", "https://example.com")).toBe("relayed");
    expect(await say("1", "https://grabify.link/x")).toBe("blocked");
    expect(await say("1", "discord.gg/abc")).toBe("blocked");
  });

  it("blocks and bans on a CSAM hash match", async () => {
    const s = await pair("1", "2");
    csamUrls.add("https://cdn/bad.png");
    expect(await say("1", "", [{ url: "https://cdn/bad.png", name: "bad.png" }])).toBe("blocked");
    expect(t.relayedTo("2")).toHaveLength(0);
    expect(await users.activeBan("1")).toMatchObject({ reason: "CSAM", expiresAt: null });
    expect(await db.evidence.findFirst({ where: { sessionId: s.id, legalHold: true } })).not.toBeNull();
  });

  it("queues relayed images for review in every chat, but not blocked ones", async () => {
    const s = await pair("1", "2", true);
    await say("1", "", [{ url: "https://cdn/ok.png", name: "ok.png" }]);
    csamUrls.add("https://cdn/bad.png");
    await say("2", "", [{ url: "https://cdn/bad.png", name: "bad.png" }]);
    const items = await db.mediaItem.findMany();
    expect(items.map((i) => [i.senderId, i.receiverId, i.url, i.nsfwChat, i.sessionId])).toEqual([
      ["1", "2", "https://cdn/ok.png", true, s.id],
    ]);
  });

  it("deletes media review entries after 7 days", async () => {
    const base = { sessionId: "s", senderId: "1", receiverId: "2", nsfwChat: false, url: "u", name: "n" };
    await db.mediaItem.create({ data: { ...base, createdAt: new Date(Date.now() - 8 * 86_400_000) } });
    await db.mediaItem.create({ data: base });
    expect((await runRetention(db)).media).toBe(1);
    expect(await db.mediaItem.count()).toBe(1);
  });

  it("rate limits floods", async () => {
    await pair("1", "2");
    const results = [];
    for (let i = 0; i < 10; i++) results.push(await say("1", `msg ${i}`));
    expect(results.filter((r) => r === "relayed")).toHaveLength(6);
  });

  it("suspends after reports from 3 different people in a day", async () => {
    for (const reporter of ["2", "3", "4"]) {
      const s = await pair("1", reporter);
      await chat.stop("1");
      const r = await feedback.report(s.id, reporter, ReportReason.HARASSMENT);
      if (r.status !== "ok") throw new Error("report failed");
      await actions.onReport({ reportId: r.reportId, sessionId: s.id, reporterId: reporter, reportedId: "1", reason: ReportReason.HARASSMENT });
    }
    expect(await users.activeBan("1")).toMatchObject({ reason: "REPORT_THRESHOLD" });
  });

  it("locks Adult mode after one minor report, bans after two", async () => {
    const s1 = await pair("1", "2", true);
    await chat.stop("1");
    const r1 = await feedback.report(s1.id, "2", ReportReason.MINOR);
    if (r1.status !== "ok") throw new Error();
    await actions.onReport({ reportId: r1.reportId, sessionId: s1.id, reporterId: "2", reportedId: "1", reason: ReportReason.MINOR });
    expect((await db.user.findUniqueOrThrow({ where: { id: "1" } })).nsfwLocked).toBe(true);
    expect(await users.activeBan("1")).toBeNull();

    // Locked users go to normal mode, so pair them in normal mode for the second report.
    const s2 = await pair("1", "3");
    expect(s2.nsfw).toBe(false);
    await chat.stop("1");
    const r2 = await feedback.report(s2.id, "3", ReportReason.MINOR);
    if (r2.status !== "ok") throw new Error();
    await actions.onReport({ reportId: r2.reportId, sessionId: s2.id, reporterId: "3", reportedId: "1", reason: ReportReason.MINOR });
    expect(await users.activeBan("1")).toMatchObject({ reason: "MINOR" });
  });

  it("handles appeals with one pending at a time", async () => {
    await users.ban("1", "HARASSMENT");
    expect(await fileAppeal(db, "1", "I was not harassing anyone, it was a joke between us")).toBe("created");
    expect(await fileAppeal(db, "1", "please")).toBe("pending");
    expect(await fileAppeal(db, "2", "not banned")).toBe("not-banned");
  });

  it("deletes expired evidence and old unreported sessions, keeps reported ones", async () => {
    const s = await pair("1", "2");
    await chat.stop("1");
    const old = new Date(Date.now() - 100 * 86_400_000);
    await db.chatSession.update({ where: { id: s.id }, data: { startedAt: old } });
    await db.evidence.create({ data: { sessionId: "x", trigger: "t", messages: [], expiresAt: new Date(Date.now() - 1000) } });
    const res = await runRetention(db);
    expect(res.sessions).toBe(1);
    expect(res.evidence).toBe(1);

    const s2 = await pair("1", "3");
    await chat.stop("1");
    await db.chatSession.update({ where: { id: s2.id }, data: { startedAt: old } });
    await feedback.report(s2.id, "3", ReportReason.SPAM_SCAM);
    expect((await runRetention(db)).sessions).toBe(0);
  });

  it("lets users delete their data but keeps safety records", async () => {
    const s = await pair("1", "2");
    await chat.stop("1");
    await feedback.rate(s.id, "1", 5);
    expect(await deleteUserData(db, "1")).toBe("deleted");
    expect(await db.user.findUnique({ where: { id: "1" } })).toBeNull();

    await users.ban("3", "SPAM_SCAM");
    expect(await deleteUserData(db, "3")).toBe("minimised");
    expect(await users.activeBan("3")).not.toBeNull();
  });
});
