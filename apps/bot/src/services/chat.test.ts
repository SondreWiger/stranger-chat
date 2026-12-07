/**
 * Integration test for the chat flow against a real Postgres.
 * Runs only when TEST_DATABASE_URL is set (a throwaway database; tables are wiped).
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createPrismaClient, ReportReason } from "@stranger-chat/db";
import type { MessageCreateOptions } from "discord.js";
import type { Transport } from "../discord/transport.js";
import { UnreachableError } from "../discord/transport.js";
import { SafetyPipeline } from "../safety/pipeline.js";
import { ChatService } from "./chat.js";
import { FeedbackService } from "./feedback.js";
import { UserService } from "./users.js";

const url = process.env.TEST_DATABASE_URL;
const d = url ? describe : describe.skip;

class FakeTransport {
  sent: { to: string; payload: MessageCreateOptions }[] = [];
  unreachable = new Set<string>();
  async send(to: string, payload: MessageCreateOptions) {
    if (this.unreachable.has(to)) throw new UnreachableError(to);
    this.sent.push({ to, payload });
  }
  async typing() {}
  forget() {}
  to(id: string) {
    return this.sent.filter((s) => s.to === id);
  }
  titles(id: string) {
    return this.to(id).map((s) => (s.payload.embeds?.[0] as { data?: { title?: string } } | undefined)?.data?.title ?? s.payload.content);
  }
}

d("ChatService", () => {
  const db = createPrismaClient(url);
  const users = new UserService(db);
  const feedback = new FeedbackService(db);
  let t: FakeTransport;
  let chat: ChatService;
  const cfg = { INTEREST_WAIT_SECONDS: 15, QUEUE_TIMEOUT_MINUTES: 10, CHAT_IDLE_MINUTES: 15 };

  beforeEach(async () => {
    await db.$executeRawUnsafe('TRUNCATE "Rating","Report","Ban","ChatSession","User" CASCADE');
    t = new FakeTransport();
    chat = new ChatService(db, t as unknown as Transport, cfg, new SafetyPipeline(), (id) => users.blockedIds(id));
  });
  afterAll(() => db.$disconnect());

  const onboard = async (id: string, extra: { nsfw?: boolean; interests?: string[] } = {}) => {
    await users.acceptRules(id);
    return db.user.update({ where: { id }, data: { nsfwOptIn: extra.nsfw ?? false, interests: extra.interests ?? [] } });
  };

  it("matches two people, relays text and media as spoilers, and ends cleanly", async () => {
    const a = await onboard("1");
    const b = await onboard("2");
    await chat.enqueue(a);
    await chat.enqueue(b);
    await chat.tick();

    const s = chat.sessionOf("1");
    expect(s).toBeDefined();
    expect(chat.sessionOf("2")).toBe(s);
    expect(t.titles("1")).toContain("Stranger connected");

    await chat.relay({
      from: "1",
      content: "hi https://example.com",
      attachments: [{ url: "https://cdn/x.png", name: "x.png", size: 100, contentType: "image/png" }],
    });
    const relayed = t.to("2").at(-1)!.payload;
    expect(relayed.content).toBe("hi https://example.com");
    expect((relayed.files as { name: string }[])[0]!.name).toBe("SPOILER_x.png");

    await chat.stop("1");
    expect(chat.sessionOf("1")).toBeUndefined();
    expect(chat.sessionOf("2")).toBeUndefined();
    expect(t.titles("1").at(-1)).toBe("You left the chat");
    expect(t.titles("2").at(-1)).toBe("The stranger left the chat");
    const row = await db.chatSession.findUniqueOrThrow({ where: { id: s!.id } });
    expect(row.endReason).toBe("STOP");
    expect(row.messageCount).toBe(1);
  });

  it("refuses non-media files", async () => {
    await chat.enqueue(await onboard("1"));
    await chat.enqueue(await onboard("2"));
    await chat.tick();
    const res = await chat.relay({
      from: "1",
      content: "",
      attachments: [{ url: "u", name: "virus.exe", size: 10, contentType: "application/octet-stream" }],
    });
    expect(res).toBe("blocked");
    expect(t.titles("1").at(-1)).toBe("Not sent");
  });

  it("never matches adult mode with normal mode", async () => {
    await chat.enqueue(await onboard("1", { nsfw: true }));
    await chat.enqueue(await onboard("2"));
    await chat.tick();
    expect(chat.sessionOf("1")).toBeUndefined();
  });

  it("does not rematch people after a report, and stores rating and report", async () => {
    await chat.enqueue(await onboard("1"));
    await chat.enqueue(await onboard("2"));
    await chat.tick();
    const s = chat.sessionOf("1")!;
    await chat.stop("2");

    expect(await feedback.rate(s.id, "1", 4)).toBe("ok");
    expect(await feedback.rate(s.id, "1", 2)).toBe("ok"); // can change
    expect(await feedback.rate(s.id, "3", 5)).toBe("invalid"); // not a participant
    const r = await feedback.report(s.id, "1", ReportReason.HARASSMENT, "rude");
    expect(r.status).toBe("ok");
    expect((await feedback.report(s.id, "1", ReportReason.HARASSMENT)).status).toBe("duplicate");

    // Fresh service (as after a restart): blocks come from the database.
    const chat2 = new ChatService(db, t as unknown as Transport, cfg, new SafetyPipeline(), (id) => users.blockedIds(id));
    await chat2.enqueue((await db.user.findUnique({ where: { id: "1" } }))!);
    await chat2.enqueue((await db.user.findUnique({ where: { id: "2" } }))!);
    await chat2.tick();
    expect(chat2.sessionOf("1")).toBeUndefined();

    const stats = await users.stats("2");
    expect(stats.chats).toBe(1);
    expect(stats.ratingCount).toBe(1);
  });

  it("requeues the reachable person when the partner can't be reached", async () => {
    t.unreachable.add("2");
    await chat.enqueue(await onboard("1"));
    await chat.enqueue(await onboard("2"));
    await chat.tick();
    expect(chat.sessionOf("1")).toBeUndefined();
    expect(chat.isQueued("1")).toBe(true);
  });

  it("next ends the chat for the partner and queues the skipper", async () => {
    const a = await onboard("1");
    await chat.enqueue(a);
    await chat.enqueue(await onboard("2"));
    await chat.tick();
    await chat.next(a);
    expect(chat.isQueued("1")).toBe(true);
    expect(t.titles("2").at(-1)).toBe("The stranger left the chat");
  });

  it("times out idle chats", async () => {
    await chat.enqueue(await onboard("1"));
    await chat.enqueue(await onboard("2"));
    await chat.tick();
    await chat.sweep(Date.now() + 16 * 60_000);
    expect(chat.sessionOf("1")).toBeUndefined();
  });

  it("closes sessions left open by a restart", async () => {
    await onboard("1");
    await onboard("2");
    await db.chatSession.create({ data: { userAId: "1", userBId: "2" } });
    await chat.recoverAfterRestart();
    expect(await db.chatSession.count({ where: { endedAt: null } })).toBe(0);
  });
});
