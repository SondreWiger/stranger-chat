"use server";

import { Agency, BanReason, FlagKind, FlagStatus, MediaStatus, ReportStatus } from "@stranger-chat/db";
import { revalidatePath } from "next/cache";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { dmUser } from "@/lib/discord";
import { requireStaff } from "@/lib/staff";

const DAY = 86_400_000;
const DURATIONS: Record<string, number | null> = { "24h": DAY, "7d": 7 * DAY, "30d": 30 * DAY, perm: null };

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

function parseBan(f: FormData): { reason: BanReason; expiresAt: Date | null } | null {
  const duration = str(f, "duration");
  if (!duration || duration === "none") return null;
  const reason = str(f, "reason") as BanReason;
  if (!(reason in BanReason)) throw new Error("Unknown ban reason");
  if (!(duration in DURATIONS)) throw new Error("Unknown duration");
  // Minor and CSAM bans are always permanent.
  const ms = reason === "MINOR" || reason === "CSAM" ? null : DURATIONS[duration]!;
  return { reason, expiresAt: ms === null ? null : new Date(Date.now() + ms) };
}

async function applyBan(staffId: string, userId: string, ban: { reason: BanReason; expiresAt: Date | null }, note: string) {
  // Replace any active ban so there's exactly one in force.
  await db().ban.updateMany({ where: { userId, liftedAt: null }, data: { liftedAt: new Date(), liftedById: staffId } });
  await db().ban.create({ data: { userId, reason: ban.reason, expiresAt: ban.expiresAt, note: note || null, createdById: staffId } });
}

export async function resolveReport(f: FormData) {
  const staff = await requireStaff();
  const id = str(f, "id");
  const outcome = str(f, "outcome") === "dismiss" ? ReportStatus.DISMISSED : ReportStatus.ACTIONED;
  const note = str(f, "note");
  const report = await db().report.update({
    where: { id },
    data: { status: outcome, resolvedAt: new Date(), resolvedById: staff.id, resolutionNote: note || null },
  });
  const ban = outcome === ReportStatus.ACTIONED ? parseBan(f) : null;
  if (ban) await applyBan(staff.id, report.reportedId, ban, `Report ${id}: ${note}`);
  if (str(f, "unlockNsfw") === "on") await db().user.update({ where: { id: report.reportedId }, data: { nsfwLocked: false } });
  await audit(staff, `report.${outcome.toLowerCase()}`, `report:${id}`, ban ? `ban ${ban.reason} until ${ban.expiresAt?.toISOString() ?? "permanent"}` : note);
  revalidatePath("/reports");
  revalidatePath(`/reports/${id}`);
}

export async function resolveFlag(f: FormData) {
  const staff = await requireStaff();
  const id = str(f, "id");
  const outcome = str(f, "outcome") === "dismiss" ? FlagStatus.DISMISSED : FlagStatus.ACTIONED;
  const flag = await db().flag.update({ where: { id }, data: { status: outcome, reviewedAt: new Date(), reviewedById: staff.id } });
  const ban = outcome === FlagStatus.ACTIONED ? parseBan(f) : null;
  if (ban) await applyBan(staff.id, flag.userId, ban, `Flag ${id}: ${str(f, "note")}`);
  await audit(staff, `flag.${outcome.toLowerCase()}`, `flag:${id}`, ban ? `ban ${ban.reason}` : undefined);
  revalidatePath("/flags");
  revalidatePath(`/flags/${id}`);
}

export async function banUser(f: FormData) {
  const staff = await requireStaff();
  const userId = str(f, "userId");
  const ban = parseBan(f);
  if (!ban) return;
  await db().user.upsert({ where: { id: userId }, create: { id: userId }, update: {} });
  await applyBan(staff.id, userId, ban, str(f, "note"));
  await audit(staff, "user.ban", `user:${userId}`, `${ban.reason} until ${ban.expiresAt?.toISOString() ?? "permanent"}`);
  revalidatePath(`/users/${userId}`);
  revalidatePath("/bans");
}

export async function liftBan(f: FormData) {
  const staff = await requireStaff();
  const id = str(f, "banId");
  const ban = await db().ban.findUniqueOrThrow({ where: { id } });
  // Lifting a child-safety ban needs an admin.
  if (ban.reason === "MINOR" || ban.reason === "CSAM") await requireStaff("admin");
  await db().ban.update({ where: { id }, data: { liftedAt: new Date(), liftedById: staff.id } });
  await audit(staff, "ban.lift", `user:${ban.userId}`, str(f, "note"));
  revalidatePath(`/users/${ban.userId}`);
  revalidatePath("/bans");
}

export async function setNsfwLock(f: FormData) {
  const staff = await requireStaff();
  const userId = str(f, "userId");
  const locked = str(f, "locked") === "true";
  await db().user.update({ where: { id: userId }, data: { nsfwLocked: locked, ...(locked ? { nsfwOptIn: false } : {}) } });
  await audit(staff, locked ? "user.nsfw-lock" : "user.nsfw-unlock", `user:${userId}`);
  revalidatePath(`/users/${userId}`);
}

export async function decideAppeal(f: FormData) {
  const staff = await requireStaff();
  const id = str(f, "id");
  const accept = str(f, "decision") === "accept";
  const response = str(f, "response");
  const appeal = await db().appeal.findUniqueOrThrow({ where: { id } });
  const ban = await db().ban.findUnique({ where: { id: appeal.banId } });
  if (accept && ban && (ban.reason === "MINOR" || ban.reason === "CSAM")) await requireStaff("admin");
  await db().appeal.update({
    where: { id },
    data: { status: accept ? "ACCEPTED" : "DENIED", decidedAt: new Date(), decidedById: staff.id, response: response || null },
  });
  if (accept && ban && !ban.liftedAt) await db().ban.update({ where: { id: ban.id }, data: { liftedAt: new Date(), liftedById: staff.id } });
  await dmUser(
    appeal.userId,
    accept
      ? `Your appeal was accepted and your ban is lifted. Welcome back. Please follow the rules.${response ? `\nModerator note: ${response}` : ""}`
      : `Your appeal was reviewed and the ban stays in place.${response ? `\nModerator note: ${response}` : ""}\nYou can appeal again in 30 days.`,
  ).catch(() => false);
  await audit(staff, accept ? "appeal.accept" : "appeal.deny", `user:${appeal.userId}`, response);
  revalidatePath("/appeals");
}

export async function createEscalation(f: FormData) {
  const staff = await requireStaff("admin");
  const userId = str(f, "userId");
  const sessionId = str(f, "sessionId") || null;
  const agency = str(f, "agency") as Agency;
  if (!(agency in Agency)) throw new Error("Unknown agency");
  const e = await db().escalation.create({ data: { userId, sessionId, agency, notes: str(f, "notes") || null, createdById: staff.id } });
  // Evidence for an escalated case must not expire.
  if (sessionId) await db().evidence.updateMany({ where: { sessionId }, data: { legalHold: true } });
  await audit(staff, "escalation.create", `user:${userId}`, `${agency} ${e.id}`);
  revalidatePath("/escalations");
}

export async function markEscalationSubmitted(f: FormData) {
  const staff = await requireStaff("admin");
  const id = str(f, "id");
  await db().escalation.update({
    where: { id },
    data: { status: "SUBMITTED", reference: str(f, "reference") || null, submittedAt: new Date(), submittedById: staff.id },
  });
  await audit(staff, "escalation.submitted", `escalation:${id}`, str(f, "reference"));
  revalidatePath("/escalations");
}

export async function setLegalHold(f: FormData) {
  const staff = await requireStaff("admin");
  const id = str(f, "evidenceId");
  const hold = str(f, "hold") === "true";
  const ev = await db().evidence.update({ where: { id }, data: { legalHold: hold } });
  await audit(staff, hold ? "evidence.hold" : "evidence.release", `session:${ev.sessionId}`);
  revalidatePath("/");
}

// --- Media review -------------------------------------------------------------------------

/** Returns the link only to staff, and logs every look. The page never contains links up front. */
export async function revealMedia(id: string): Promise<{ url: string; contentType: string | null } | null> {
  const staff = await requireStaff();
  const item = await db().mediaItem.findUnique({ where: { id } });
  if (!item || !item.url) return null;
  await audit(staff, "media.reveal", `media:${id}`, `from user:${item.senderId}`);
  return { url: item.url, contentType: item.contentType };
}

export async function markMediaOk(f: FormData) {
  const staff = await requireStaff();
  const ids = f.getAll("id").map(String).filter(Boolean);
  if (ids.length === 0) return;
  await db().mediaItem.updateMany({
    where: { id: { in: ids }, status: MediaStatus.PENDING },
    data: { status: MediaStatus.OK, reviewedAt: new Date(), reviewedById: staff.id },
  });
  await audit(staff, "media.ok", `media:${ids.length === 1 ? ids[0] : `${ids.length} items`}`);
  revalidatePath("/media");
}

/** Rule break that isn't child safety, e.g. nudes outside Adult mode: optional ban, item closed. */
export async function actionMedia(f: FormData) {
  const staff = await requireStaff();
  const id = str(f, "id");
  const item = await db().mediaItem.update({
    where: { id },
    data: { status: MediaStatus.ACTIONED, reviewedAt: new Date(), reviewedById: staff.id },
  });
  const ban = parseBan(f);
  if (ban) {
    await db().user.upsert({ where: { id: item.senderId }, create: { id: item.senderId }, update: {} });
    await applyBan(staff.id, item.senderId, ban, `Media ${id}: ${str(f, "note")}`);
  }
  await audit(staff, "media.action", `user:${item.senderId}`, ban ? `ban ${ban.reason} until ${ban.expiresAt?.toISOString() ?? "permanent"}` : str(f, "note"));
  revalidatePath("/media");
}

/**
 * Child-safety case: permanent CSAM ban, the link is wiped so nobody can open it again,
 * a severity-3 flag and a Kripos escalation draft are created, and the chat's evidence is held.
 */
export async function mediaChildSafety(f: FormData) {
  const staff = await requireStaff();
  const id = str(f, "id");
  const item = await db().mediaItem.update({
    where: { id },
    data: { status: MediaStatus.ACTIONED, reviewedAt: new Date(), reviewedById: staff.id, url: "" },
  });
  await db().user.upsert({ where: { id: item.senderId }, create: { id: item.senderId }, update: {} });
  await applyBan(staff.id, item.senderId, { reason: BanReason.CSAM, expiresAt: null }, `Media review ${id}`);
  await db().flag.create({
    data: {
      userId: item.senderId,
      sessionId: item.sessionId,
      kind: FlagKind.MEDIA_CHILD_SAFETY,
      severity: 3,
      detail: `Image marked as child safety in media review (${item.name}). Receiver: ${item.receiverId}`,
      status: FlagStatus.ACTIONED,
      reviewedAt: new Date(),
      reviewedById: staff.id,
    },
  });
  await db().escalation.create({
    data: {
      userId: item.senderId,
      sessionId: item.sessionId,
      agency: Agency.KRIPOS,
      notes: `From media review: ${item.name} sent ${item.createdAt.toISOString()} to ${item.receiverId}. Also report the message to Discord (dis.gd/report).`,
      createdById: staff.id,
    },
  });
  await db().evidence.updateMany({ where: { sessionId: item.sessionId }, data: { legalHold: true } });
  await audit(staff, "media.child_safety", `user:${item.senderId}`, `media:${id}`);
  revalidatePath("/media");
  revalidatePath("/escalations");
}
