import type { PrismaClient } from "@stranger-chat/db";
import { log } from "../log.js";

const DAY = 24 * 60 * 60 * 1000;

/** How long things are kept. Documented for users in the rules and in docs/safety.md. */
export const RETENTION = {
  /** Chat metadata (who, when, how long; never content) and the ratings on it. */
  sessionsDays: 90,
  /** Dashboard audit log. */
  auditDays: 730,
  /** Closed reports and reviewed flags. */
  closedCasesDays: 365,
  /** Lifted or expired bans, and decided appeals. */
  oldBansDays: 365,
  /** Accounts with no activity, no history and no active ban. */
  inactiveUsersDays: 365,
  /** Media review queue entries (only Discord links, which expire on their own). */
  mediaDays: 7,
};

/**
 * Deletes data that is past its retention period (GDPR data minimisation).
 * Evidence expires on its own `expiresAt`, unless a moderator put it on legal hold.
 */
export async function runRetention(db: PrismaClient, now = new Date()) {
  const before = (days: number) => new Date(now.getTime() - days * DAY);

  const evidence = await db.evidence.deleteMany({ where: { expiresAt: { lt: now }, legalHold: false } });

  const flags = await db.flag.deleteMany({ where: { status: { not: "OPEN" }, createdAt: { lt: before(RETENTION.closedCasesDays) } } });
  const reports = await db.report.deleteMany({ where: { status: { not: "OPEN" }, createdAt: { lt: before(RETENTION.closedCasesDays) } } });

  // Old sessions go unless a report still points at them or evidence is still kept for them.
  const keptSessionIds = (
    await db.evidence.findMany({ select: { sessionId: true }, distinct: ["sessionId"] })
  ).map((e) => e.sessionId);
  const sessions = await db.chatSession.deleteMany({
    where: {
      startedAt: { lt: before(RETENTION.sessionsDays) },
      reports: { none: {} },
      id: { notIn: keptSessionIds },
    },
  });

  const oldBans = await db.ban.findMany({
    where: {
      OR: [{ liftedAt: { lt: before(RETENTION.oldBansDays) } }, { expiresAt: { lt: before(RETENTION.oldBansDays) } }],
    },
    select: { id: true },
  });
  // Minor and CSAM bans are permanent (expiresAt null) and never lifted automatically, so they stay.
  await db.appeal.deleteMany({ where: { banId: { in: oldBans.map((b) => b.id) } } });
  const bans = await db.ban.deleteMany({ where: { id: { in: oldBans.map((b) => b.id) } } });

  const media = await db.mediaItem.deleteMany({ where: { createdAt: { lt: before(RETENTION.mediaDays) } } });

  const audit = await db.auditLog.deleteMany({ where: { createdAt: { lt: before(RETENTION.auditDays) } } });

  const users = await db.user.deleteMany({
    where: {
      lastSeenAt: { lt: before(RETENTION.inactiveUsersDays) },
      sessionsA: { none: {} },
      sessionsB: { none: {} },
      ratingsGiven: { none: {} },
      ratingsGot: { none: {} },
      reportsFiled: { none: {} },
      reportsAgainst: { none: {} },
      bans: { none: {} },
    },
  });

  const summary = {
    evidence: evidence.count,
    flags: flags.count,
    reports: reports.count,
    sessions: sessions.count,
    bans: bans.count,
    users: users.count,
    audit: audit.count,
    media: media.count,
  };
  log.info("retention run", summary);
  return summary;
}

/**
 * A user's own request to delete their data (`/deletedata`).
 * Settings, ratings and chat history go. Bans, reports and evidence stay, because we have a
 * legitimate interest in keeping people safe (GDPR art. 6(1)(f) and 17(3)); they still expire
 * on the normal schedule above.
 */
export async function deleteUserData(db: PrismaClient, userId: string) {
  await db.rating.deleteMany({ where: { OR: [{ raterId: userId }, { rateeId: userId }] } });
  await db.chatSession.deleteMany({
    where: { OR: [{ userAId: userId }, { userBId: userId }], reports: { none: {} } },
  });
  const user = await db.user.findUnique({
    where: { id: userId },
    include: {
      _count: { select: { sessionsA: true, sessionsB: true, reportsFiled: true, reportsAgainst: true, bans: true } },
    },
  });
  if (!user) return "nothing";
  const c = user._count;
  if (c.sessionsA + c.sessionsB + c.reportsFiled + c.reportsAgainst + c.bans === 0) {
    await db.user.delete({ where: { id: userId } });
    return "deleted";
  }
  await db.user.update({
    where: { id: userId },
    data: { interests: [], nsfwOptIn: false, ageConfirmedAt: null, tosVersion: null, tosAcceptedAt: null },
  });
  return "minimised";
}
