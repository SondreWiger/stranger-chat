import { BanReason, type PrismaClient, type User } from "@stranger-chat/db";
import { TOS_VERSION } from "../config.js";

export type Access =
  | { ok: true; user: User }
  | { ok: false; reason: "banned"; until: Date | null; banReason: BanReason }
  | { ok: false; reason: "needs-onboarding"; user: User };

export class UserService {
  constructor(private readonly db: PrismaClient) {}

  async touch(id: string): Promise<User> {
    return this.db.user.upsert({
      where: { id },
      create: { id },
      update: { lastSeenAt: new Date() },
    });
  }

  async activeBan(id: string) {
    return this.db.ban.findFirst({
      where: { userId: id, liftedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
      orderBy: { createdAt: "desc" },
    });
  }

  /** Checks ban and onboarding state before someone may chat. */
  async access(id: string): Promise<Access> {
    const ban = await this.activeBan(id);
    if (ban) return { ok: false, reason: "banned", until: ban.expiresAt, banReason: ban.reason };
    const user = await this.touch(id);
    if (!user.ageConfirmedAt || (user.tosVersion ?? 0) < TOS_VERSION) return { ok: false, reason: "needs-onboarding", user };
    return { ok: true, user };
  }

  async acceptRules(id: string): Promise<User> {
    const now = new Date();
    return this.db.user.upsert({
      where: { id },
      create: { id, ageConfirmedAt: now, tosVersion: TOS_VERSION, tosAcceptedAt: now },
      update: { ageConfirmedAt: now, tosVersion: TOS_VERSION, tosAcceptedAt: now },
    });
  }

  async ban(userId: string, reason: BanReason, opts: { note?: string; expiresAt?: Date | null; by?: string } = {}) {
    await this.touch(userId);
    return this.db.ban.create({
      data: {
        userId,
        reason,
        note: opts.note,
        expiresAt: opts.expiresAt ?? null,
        createdById: opts.by ?? "system",
      },
    });
  }

  async setInterests(id: string, interests: string[]) {
    return this.db.user.update({ where: { id }, data: { interests } });
  }

  async setNsfw(id: string, on: boolean) {
    return this.db.user.update({ where: { id }, data: { nsfwOptIn: on } });
  }

  /** People this user must never be matched with: anyone they reported or who reported them. */
  async blockedIds(id: string): Promise<Set<string>> {
    const rows = await this.db.report.findMany({
      where: { OR: [{ reporterId: id }, { reportedId: id }] },
      select: { reporterId: true, reportedId: true },
    });
    return new Set(rows.map((r) => (r.reporterId === id ? r.reportedId : r.reporterId)));
  }

  async stats(id: string) {
    const [user, sessions, ratingAgg, given] = await Promise.all([
      this.db.user.findUnique({ where: { id } }),
      this.db.chatSession.findMany({
        where: { OR: [{ userAId: id }, { userBId: id }], endedAt: { not: null } },
        select: { startedAt: true, endedAt: true, messageCount: true },
      }),
      this.db.rating.aggregate({ where: { rateeId: id }, _avg: { score: true }, _count: true }),
      this.db.rating.count({ where: { raterId: id } }),
    ]);
    const totalMs = sessions.reduce((s, x) => s + (x.endedAt!.getTime() - x.startedAt.getTime()), 0);
    return {
      memberSince: user?.createdAt ?? new Date(),
      chats: sessions.length,
      totalMinutes: Math.round(totalMs / 60_000),
      longestMinutes: Math.round(
        sessions.reduce((m, x) => Math.max(m, x.endedAt!.getTime() - x.startedAt.getTime()), 0) / 60_000,
      ),
      messages: sessions.reduce((s, x) => s + x.messageCount, 0),
      ratingAvg: ratingAgg._avg.score,
      ratingCount: ratingAgg._count,
      ratingsGiven: given,
    };
  }
}
