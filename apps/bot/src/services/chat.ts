import { EndReason, type PrismaClient, type User } from "@stranger-chat/db";
import { MessageFlags, type MessageCreateOptions } from "discord.js";
import type { Config } from "../config.js";
import { Transport, UnreachableError } from "../discord/transport.js";
import { endedMessage, matchedMessage, notice, queuedMessage, COLORS } from "../discord/ui.js";
import { errInfo, log } from "../log.js";
import { findMatches, type Match, type QueueEntry } from "../matching/matcher.js";
import type { RelayInput, SafetyPipeline } from "../safety/pipeline.js";

export interface ActiveSession {
  id: string;
  a: string;
  b: string;
  nsfw: boolean;
  shared: string[];
  startedAt: number;
  lastActivity: number;
  messageCount: number;
}

/** Media types we relay. Everything else (executables, archives, documents) is refused. */
const RELAYABLE_MEDIA = /^(image|video|audio)\//;
/** Bots can upload at most 10 MB per message without boosts. */
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const RECENT_PARTNERS_KEPT = 5;

const END_TEXT: Record<EndReason, { you: string; them: string }> = {
  STOP: { you: "Chat ended.", them: "The stranger ended the chat." },
  SKIP: { you: "Looking for someone new…", them: "The stranger moved on to someone new." },
  PARTNER_UNREACHABLE: { you: "Chat ended.", them: "We couldn't reach the stranger any more (they may have closed their DMs)." },
  BANNED: { you: "Chat ended.", them: "The chat was ended by safety systems." },
  IDLE: { you: "The chat ended because nobody wrote for a while.", them: "The chat ended because nobody wrote for a while." },
  RESTART: { you: "The bot restarted, so the chat ended.", them: "The bot restarted, so the chat ended." },
};

/**
 * Owns the queue and live chats. State is in memory (single bot process); the database holds
 * session history. On restart, open sessions are closed by `recoverAfterRestart`.
 */
export class ChatService {
  private readonly queue = new Map<string, QueueEntry>();
  private readonly byUser = new Map<string, ActiveSession>();
  private readonly recent = new Map<string, string[]>();
  private readonly blocks = new Map<string, Set<string>>();
  private running?: Promise<void>;
  private rerun = false;

  constructor(
    private readonly db: PrismaClient,
    private readonly transport: Transport,
    private readonly cfg: Pick<Config, "INTEREST_WAIT_SECONDS" | "QUEUE_TIMEOUT_MINUTES" | "CHAT_IDLE_MINUTES">,
    private readonly safety: SafetyPipeline,
    private readonly loadBlocks: (userId: string) => Promise<Set<string>>,
  ) {}

  sessionOf(userId: string): ActiveSession | undefined {
    return this.byUser.get(userId);
  }

  isQueued(userId: string): boolean {
    return this.queue.has(userId);
  }

  get stats() {
    return { queued: this.queue.size, chats: new Set(this.byUser.values()).size };
  }

  partnerOf(s: ActiveSession, userId: string): string {
    return s.a === userId ? s.b : s.a;
  }

  /** Adds a user to the queue. The caller shows the "looking" message; matching runs right after. */
  async enqueue(user: User, joinedAt = Date.now()): Promise<"queued" | "in-chat" | "already-queued"> {
    if (this.byUser.has(user.id)) return "in-chat";
    if (this.queue.has(user.id)) return "already-queued";
    this.blocks.set(user.id, await this.loadBlocks(user.id));
    // Adult mode only if opted in and not locked by moderators.
    const nsfw = user.nsfwOptIn && !user.nsfwLocked;
    this.queue.set(user.id, { userId: user.id, interests: user.interests, nsfw, joinedAt });
    log.debug("queued", { queued: this.queue.size });
    queueMicrotask(() => void this.tick());
    return "queued";
  }

  dequeue(userId: string): boolean {
    return this.queue.delete(userId);
  }

  /** Records that a and b must never be matched again (after a report). */
  block(a: string, b: string) {
    for (const [x, y] of [[a, b], [b, a]] as const) {
      const set = this.blocks.get(x) ?? new Set();
      set.add(y);
      this.blocks.set(x, set);
    }
  }

  private isBlockedPair = (a: string, b: string) =>
    (this.recent.get(a) ?? []).includes(b) || !!this.blocks.get(a)?.has(b) || !!this.blocks.get(b)?.has(a);

  /**
   * Runs matching. If a run is already in progress, another run is scheduled right after it and
   * the returned promise resolves once that run is done.
   */
  tick(): Promise<void> {
    if (this.running) {
      this.rerun = true;
      return this.running;
    }
    this.running = (async () => {
      try {
        do {
          this.rerun = false;
          await this.matchOnce();
        } while (this.rerun);
      } finally {
        this.running = undefined;
      }
    })();
    return this.running;
  }

  private async matchOnce() {
    const matches = findMatches([...this.queue.values()], {
      now: Date.now(),
      interestWaitMs: this.cfg.INTEREST_WAIT_SECONDS * 1000,
      isBlockedPair: this.isBlockedPair,
    });
    for (const m of matches) {
      this.queue.delete(m.a.userId);
      this.queue.delete(m.b.userId);
    }
    await Promise.all(matches.map((m) => this.start(m).catch((err) => log.error("start session failed", errInfo(err)))));
  }

  private remember(a: string, b: string) {
    for (const [x, y] of [[a, b], [b, a]] as const) {
      const list = [y, ...(this.recent.get(x) ?? []).filter((id) => id !== y)].slice(0, RECENT_PARTNERS_KEPT);
      this.recent.set(x, list);
    }
  }

  private async start(m: Match) {
    const row = await this.db.chatSession.create({
      data: { userAId: m.a.userId, userBId: m.b.userId, nsfw: m.a.nsfw, sharedInterests: m.shared },
    });
    const now = Date.now();
    const s: ActiveSession = {
      id: row.id,
      a: m.a.userId,
      b: m.b.userId,
      nsfw: m.a.nsfw,
      shared: m.shared,
      startedAt: now,
      lastActivity: now,
      messageCount: 0,
    };
    this.byUser.set(s.a, s);
    this.byUser.set(s.b, s);
    this.remember(s.a, s.b);
    log.info("session started", { session: s.id, nsfw: s.nsfw, shared: s.shared.length });

    const msg = matchedMessage({ nsfw: s.nsfw, shared: s.shared });
    const results = await Promise.allSettled([this.transport.send(s.a, msg), this.transport.send(s.b, msg)]);
    const failed = results.findIndex((r) => r.status === "rejected");
    if (failed !== -1) {
      const gone = failed === 0 ? s.a : s.b;
      const stay = this.partnerOf(s, gone);
      const original = failed === 0 ? m.b : m.a;
      await this.endSession(s, EndReason.PARTNER_UNREACHABLE, gone, { notify: [] });
      // Put the reachable person straight back in line, keeping their place.
      const user = await this.db.user.findUnique({ where: { id: stay } });
      if (user) await this.enqueue(user, original.joinedAt);
    }
  }

  /**
   * Ends a chat. Idempotent. `notify` defaults to both people; each gets the rating card.
   */
  async endSession(
    s: ActiveSession,
    reason: EndReason,
    endedById: string | null,
    opts: { notify?: string[] } = {},
  ): Promise<void> {
    if (this.byUser.get(s.a) !== s && this.byUser.get(s.b) !== s) return;
    if (this.byUser.get(s.a) === s) this.byUser.delete(s.a);
    if (this.byUser.get(s.b) === s) this.byUser.delete(s.b);
    log.info("session ended", { session: s.id, reason, seconds: Math.round((Date.now() - s.startedAt) / 1000) });

    await this.db.chatSession
      .update({
        where: { id: s.id },
        data: { endedAt: new Date(), endReason: reason, endedById, messageCount: s.messageCount },
      })
      .catch((err) => log.error("end session db update failed", { session: s.id, ...errInfo(err) }));
    await this.safety.onSessionEnd?.(s);

    const notify = opts.notify ?? [s.a, s.b];
    await Promise.allSettled(
      notify.map((uid) => {
        const byYou = uid === endedById;
        const text = byYou ? END_TEXT[reason].you : END_TEXT[reason].them;
        return this.transport.send(uid, endedMessage({ sessionId: s.id, byYou, reason: text }));
      }),
    );
  }

  /** `/stop`: ends the chat, or leaves the queue. */
  async stop(userId: string): Promise<"ended" | "left-queue" | "idle"> {
    const s = this.byUser.get(userId);
    if (s) {
      await this.endSession(s, EndReason.STOP, userId);
      return "ended";
    }
    return this.dequeue(userId) ? "left-queue" : "idle";
  }

  /** `/next`: ends the current chat (if any) and queues again. */
  async next(user: User): Promise<void> {
    const s = this.byUser.get(user.id);
    if (s) await this.endSession(s, EndReason.SKIP, user.id, { notify: [this.partnerOf(s, user.id)] });
    const res = await this.enqueue(user);
    if (res !== "in-chat") {
      await this.transport.send(user.id, queuedMessage({ nsfw: user.nsfwOptIn && !user.nsfwLocked, interests: user.interests }));
    }
  }

  /** Ends any chat and queue entry for a user who was just banned. */
  async removeUser(userId: string) {
    this.dequeue(userId);
    const s = this.byUser.get(userId);
    if (s) await this.endSession(s, EndReason.BANNED, userId, { notify: [this.partnerOf(s, userId)] });
  }

  /** Passes a DM from one participant to the other, after the safety checks. */
  async relay(input: RelayInput): Promise<"relayed" | "blocked" | "no-session"> {
    const s = this.byUser.get(input.from);
    if (!s) return "no-session";
    const partner = this.partnerOf(s, input.from);

    const media = input.attachments.filter((a) => RELAYABLE_MEDIA.test(a.contentType ?? ""));
    const refused = input.attachments.length - media.length;
    const tooBig = media.filter((a) => a.size > MAX_UPLOAD_BYTES);
    if (refused > 0 || tooBig.length > 0) {
      await this.transport.send(
        input.from,
        notice(
          "Not sent",
          refused > 0
            ? "Only images, videos and audio can be sent to strangers."
            : "That file is too big. The limit is 10 MB.",
          COLORS.warn,
        ),
      );
      if (!input.content) return "blocked";
    }
    const sendable = media.filter((a) => a.size <= MAX_UPLOAD_BYTES);

    const verdict = await this.safety.inspect({ ...input, attachments: sendable }, s);
    if (verdict.action !== "allow") return "blocked";
    const content = verdict.content ?? input.content;
    if (!content && sendable.length === 0) return "blocked";

    const payload: MessageCreateOptions = {
      content: content || undefined,
      // Partner media is always sent as a spoiler: the receiver chooses to open it.
      files: sendable.map((a) => ({ attachment: a.url, name: `SPOILER_${a.name.replace(/^SPOILER_/, "")}` })),
      // No automatic link previews, so a link can't show an image the receiver didn't choose to open.
      flags: MessageFlags.SuppressEmbeds,
    };

    try {
      await this.transport.send(partner, payload);
    } catch (err) {
      if (err instanceof UnreachableError) {
        await this.endSession(s, EndReason.PARTNER_UNREACHABLE, partner, { notify: [input.from] });
        return "blocked";
      }
      throw err;
    }
    s.lastActivity = Date.now();
    s.messageCount += 1;
    await this.safety.afterRelay?.({ ...input, content, attachments: sendable }, s);
    return "relayed";
  }

  async typing(from: string) {
    const s = this.byUser.get(from);
    if (s) await this.transport.typing(this.partnerOf(s, from)).catch(() => undefined);
  }

  /** Periodic housekeeping: queue timeouts and idle chats. */
  async sweep(now = Date.now()) {
    const queueLimit = this.cfg.QUEUE_TIMEOUT_MINUTES * 60_000;
    for (const e of [...this.queue.values()]) {
      if (now - e.joinedAt < queueLimit) continue;
      this.queue.delete(e.userId);
      await this.transport
        .send(e.userId, notice("Nobody found", "Nobody matched with you in time. Try again with `/start`, maybe with fewer interests."))
        .catch(() => undefined);
    }
    const idleLimit = this.cfg.CHAT_IDLE_MINUTES * 60_000;
    for (const s of new Set(this.byUser.values())) {
      if (now - s.lastActivity >= idleLimit) await this.endSession(s, EndReason.IDLE, null);
    }
  }

  /** Closes chats left open by a crash or deploy and lets those people know. */
  async recoverAfterRestart() {
    const open = await this.db.chatSession.findMany({ where: { endedAt: null } });
    if (open.length === 0) return;
    await this.db.chatSession.updateMany({
      where: { id: { in: open.map((o) => o.id) } },
      data: { endedAt: new Date(), endReason: EndReason.RESTART },
    });
    log.warn("closed sessions left open by restart", { count: open.length });
    for (const o of open) {
      for (const uid of [o.userAId, o.userBId]) {
        await this.transport
          .send(uid, endedMessage({ sessionId: o.id, byYou: false, reason: END_TEXT.RESTART.them }))
          .catch(() => undefined);
      }
    }
  }

  /** On shutdown: tell people their chat is ending and close sessions cleanly. */
  async shutdown() {
    for (const s of new Set(this.byUser.values())) await this.endSession(s, EndReason.RESTART, null);
    for (const id of this.queue.keys()) {
      await this.transport
        .send(id, notice("Back soon", "The bot is restarting. Please try `/start` again in a minute."))
        .catch(() => undefined);
    }
    this.queue.clear();
  }
}
