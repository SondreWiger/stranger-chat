import type { Prisma, PrismaClient } from "@stranger-chat/db";
import type { RelayInput } from "./pipeline.js";

export interface EvidenceMessage {
  at: string;
  from: string;
  content: string;
  /** Not relayed (blocked by a safety check). */
  blocked?: boolean;
  attachments: { name: string; contentType: string | null; size: number; url: string }[];
}

const MAX_MESSAGES = 100;
/** How long a finished chat's buffer is kept in memory, so a report filed after the chat still has context. */
const KEEP_AFTER_END_MS = 30 * 60_000;

export const RETENTION_DAYS = {
  /** Ordinary reports and flags. */
  default: 90,
  /** Anything involving a possible minor or CSAM: long enough for a police request. */
  childSafety: 365,
};

/**
 * Rolling, in-memory buffer of the last messages of each live chat. Nothing here touches the
 * database unless the chat is reported or flagged, in which case `persist` saves a copy.
 */
export class EvidenceBuffer {
  private buffers = new Map<string, { messages: EvidenceMessage[]; endedAt?: number }>();

  constructor(private readonly db: PrismaClient) {}

  record(sessionId: string, input: RelayInput, blocked = false) {
    const buf = this.buffers.get(sessionId) ?? { messages: [] };
    buf.messages.push({
      at: new Date().toISOString(),
      from: input.from,
      content: input.content.slice(0, 4000),
      blocked: blocked || undefined,
      attachments: input.attachments.map((a) => ({ name: a.name, contentType: a.contentType, size: a.size, url: a.url })),
    });
    if (buf.messages.length > MAX_MESSAGES) buf.messages.splice(0, buf.messages.length - MAX_MESSAGES);
    this.buffers.set(sessionId, buf);
  }

  /** Marks the last recorded message from `from` as blocked (not delivered). */
  markLastBlocked(sessionId: string, from: string) {
    const msgs = this.buffers.get(sessionId)?.messages ?? [];
    for (let i = msgs.length - 1; i >= 0; i--) {
      if (msgs[i]!.from === from) {
        msgs[i]!.blocked = true;
        return;
      }
    }
  }

  ended(sessionId: string) {
    const buf = this.buffers.get(sessionId);
    if (buf) buf.endedAt = Date.now();
  }

  sweep(now = Date.now()) {
    for (const [id, buf] of this.buffers) {
      if (buf.endedAt && now - buf.endedAt > KEEP_AFTER_END_MS) this.buffers.delete(id);
    }
  }

  /** Saves the chat's recent messages to the database. Safe to call more than once per trigger. */
  async persist(sessionId: string, trigger: string, opts: { childSafety?: boolean } = {}) {
    const messages = this.buffers.get(sessionId)?.messages ?? [];
    const days = opts.childSafety ? RETENTION_DAYS.childSafety : RETENTION_DAYS.default;
    const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
    await this.db.evidence.upsert({
      where: { sessionId_trigger: { sessionId, trigger } },
      create: { sessionId, trigger, messages: messages as unknown as Prisma.InputJsonValue, expiresAt },
      update: { messages: messages as unknown as Prisma.InputJsonValue },
    });
  }
}
