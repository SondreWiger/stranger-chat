import type { PrismaClient, ReportReason } from "@stranger-chat/db";

const RATING_WINDOW_MS = 24 * 60 * 60 * 1000;

export class FeedbackService {
  constructor(private readonly db: PrismaClient) {}

  private async participantSession(sessionId: string, userId: string) {
    const s = await this.db.chatSession.findUnique({ where: { id: sessionId } });
    if (!s || (s.userAId !== userId && s.userBId !== userId)) return null;
    return { session: s, partnerId: s.userAId === userId ? s.userBId : s.userAId };
  }

  /** Saves (or changes) a 1-5 rating. Only participants, within 24h of the end. */
  async rate(sessionId: string, raterId: string, score: number): Promise<"ok" | "invalid" | "expired"> {
    if (!Number.isInteger(score) || score < 1 || score > 5) return "invalid";
    const p = await this.participantSession(sessionId, raterId);
    if (!p) return "invalid";
    const ended = p.session.endedAt ?? new Date();
    if (Date.now() - ended.getTime() > RATING_WINDOW_MS) return "expired";
    await this.db.rating.upsert({
      where: { sessionId_raterId: { sessionId, raterId } },
      create: { sessionId, raterId, rateeId: p.partnerId, score },
      update: { score },
    });
    return "ok";
  }

  /** Files a report against the other person in a session. One report per person per chat. */
  async report(
    sessionId: string,
    reporterId: string,
    reason: ReportReason,
    details?: string,
  ): Promise<{ status: "ok" | "duplicate"; reportId: string; reportedId: string } | { status: "invalid" }> {
    const p = await this.participantSession(sessionId, reporterId);
    if (!p) return { status: "invalid" };
    const existing = await this.db.report.findUnique({ where: { sessionId_reporterId: { sessionId, reporterId } } });
    if (existing) return { status: "duplicate", reportId: existing.id, reportedId: existing.reportedId };
    const r = await this.db.report.create({
      data: { sessionId, reporterId, reportedId: p.partnerId, reason, details: details?.trim() || null },
    });
    return { status: "ok", reportId: r.id, reportedId: p.partnerId };
  }
}
