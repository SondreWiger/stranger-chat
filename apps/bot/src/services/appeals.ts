import type { PrismaClient } from "@stranger-chat/db";

const DAY = 24 * 60 * 60 * 1000;
export const APPEAL_COOLDOWN_DAYS = 30;

export type AppealResult = "created" | "not-banned" | "pending" | "cooldown";

export async function fileAppeal(db: PrismaClient, userId: string, text: string): Promise<AppealResult> {
  const ban = await db.ban.findFirst({
    where: { userId, liftedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
    orderBy: { createdAt: "desc" },
  });
  if (!ban) return "not-banned";
  const last = await db.appeal.findFirst({ where: { userId, banId: ban.id }, orderBy: { createdAt: "desc" } });
  if (last?.status === "PENDING") return "pending";
  if (last?.status === "DENIED" && last.decidedAt && Date.now() - last.decidedAt.getTime() < APPEAL_COOLDOWN_DAYS * DAY) {
    return "cooldown";
  }
  await db.appeal.create({ data: { userId, banId: ban.id, text: text.slice(0, 1500) } });
  return "created";
}
