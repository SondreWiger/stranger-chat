import { BanReason, FlagKind, ReportReason, type PrismaClient } from "@stranger-chat/db";
import type { ReportEvent } from "../discord/interactions.js";
import type { Transport } from "../discord/transport.js";
import { COLORS, notice, underageMessage } from "../discord/ui.js";
import { errInfo, log } from "../log.js";
import type { ActiveSession, ChatService } from "../services/chat.js";
import type { UserService } from "../services/users.js";
import type { EvidenceBuffer } from "./evidence.js";

const DAY = 24 * 60 * 60 * 1000;

/** Auto-moderation thresholds from reports by distinct people. Tuned for a small community. */
export const THRESHOLDS = {
  /** 3 different people report someone within 24h: 24h suspension pending review. */
  short: { reporters: 3, windowMs: DAY, banMs: DAY },
  /** 6 different people within 7 days: 7-day suspension pending review. */
  long: { reporters: 6, windowMs: 7 * DAY, banMs: 7 * DAY },
  /** "Might be a minor" reports from this many people in 30 days: banned as a minor pending review. */
  minorReporters: 2,
};

export interface AlertSink {
  /** Posts a short alert to the moderators (no message content, no user names). */
  send(text: string): Promise<void>;
}

/** Posts to a Discord webhook in the companion server's private mod channel. */
export class WebhookAlerts implements AlertSink {
  constructor(
    private readonly url: string | undefined,
    private readonly dashboardUrl?: string,
  ) {}
  async send(text: string) {
    if (!this.url) return;
    const link = this.dashboardUrl ? `\n${this.dashboardUrl}` : "";
    await fetch(this.url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ content: `${text}${link}`, allowed_mentions: { parse: ["roles"] } }),
    }).catch((err) => log.error("mod alert failed", errInfo(err)));
  }
}

/** Everything the safety system can do to a user. Each action is logged as a Flag for review. */
export class SafetyActions {
  constructor(
    private readonly db: PrismaClient,
    private readonly users: UserService,
    private readonly chat: ChatService,
    private readonly transport: Transport,
    private readonly evidence: EvidenceBuffer,
    private readonly alerts: AlertSink,
    private readonly modRoleId?: string,
  ) {}

  private urgent(text: string) {
    const ping = this.modRoleId ? `<@&${this.modRoleId}> ` : "";
    return this.alerts.send(`${ping}🚨 ${text}`);
  }

  async flag(userId: string, sessionId: string | null, kind: FlagKind, severity: 1 | 2 | 3, detail: string) {
    const f = await this.db.flag.create({ data: { userId, sessionId, kind, severity, detail: detail.slice(0, 500) } });
    if (sessionId) await this.evidence.persist(sessionId, `flag:${f.id}`, { childSafety: severity === 3 });
    log.warn("flag", { kind, severity, flag: f.id });
    if (severity === 3) await this.urgent(`Child-safety flag (${kind}). Review it in the dashboard now. Flag \`${f.id}\``);
    return f;
  }

  /** Someone clearly said they're under 18: ban, end the chat, keep evidence. */
  async banMinor(userId: string, session: ActiveSession | undefined, detail: string) {
    await this.users.ban(userId, BanReason.MINOR, { note: `Auto: ${detail}`.slice(0, 500) });
    await this.flag(userId, session?.id ?? null, FlagKind.MINOR_SIGNAL, 3, detail);
    if (session?.nsfw) {
      // The other person was in an adult chat with a minor: needs a human look.
      const partner = this.chat.partnerOf(session, userId);
      await this.flag(partner, session.id, FlagKind.MINOR_CONTACT, 3, "Partner stated they are under 18 in an Adult mode chat");
    }
    await this.chat.removeUser(userId);
    await this.transport.send(userId, underageMessage()).catch(() => undefined);
  }

  /** Image matched known CSAM: permanent ban, evidence on long hold, urgent alert. */
  async csamMatch(userId: string, session: ActiveSession, reference: string) {
    await this.users.ban(userId, BanReason.CSAM, { note: `Hash match ${reference}` });
    const f = await this.flag(userId, session.id, FlagKind.CSAM_MATCH, 3, `Hash match, reference ${reference}`);
    await this.db.evidence.updateMany({ where: { sessionId: session.id, trigger: `flag:${f.id}` }, data: { legalHold: true } });
    await this.chat.removeUser(userId);
    await this.urgent(`Known CSAM hash matched. User banned. This must be reported to NCMEC and Kripos (see the Escalations page).`);
  }

  /** Called after each new report: keep evidence, prioritise, and apply thresholds. */
  async onReport(e: ReportEvent) {
    const childSafety = e.reason === ReportReason.MINOR || e.reason === ReportReason.CSAM;
    const priority = childSafety ? 3 : e.reason === ReportReason.NON_CONSENSUAL ? 2 : 1;
    await this.db.report.update({ where: { id: e.reportId }, data: { priority } });
    await this.evidence.persist(e.sessionId, `report:${e.reportId}`, { childSafety });

    if (e.reason === ReportReason.CSAM) {
      // Suspend straight away; a moderator confirms (permanent + escalate) or lifts it.
      await this.users.ban(e.reportedId, BanReason.CSAM, {
        note: `Auto: reported for CSAM (report ${e.reportId}), pending review`,
        expiresAt: new Date(Date.now() + 30 * DAY),
      });
      await this.chat.removeUser(e.reportedId);
      await this.urgent(`CSAM report. User suspended pending review. Report \`${e.reportId}\``);
      return;
    }

    if (e.reason === ReportReason.MINOR) {
      const reporters = await this.distinctReporters(e.reportedId, 30 * DAY, ReportReason.MINOR);
      if (reporters >= THRESHOLDS.minorReporters) {
        await this.banMinor(e.reportedId, this.chat.sessionOf(e.reportedId), `Reported as under 18 by ${reporters} people`);
      } else {
        // One report: no Adult mode until a moderator has looked.
        await this.db.user.update({ where: { id: e.reportedId }, data: { nsfwLocked: true } });
        await this.urgent(`"Might be a minor" report. Adult mode locked for that user pending review. Report \`${e.reportId}\``);
      }
      return;
    }

    if (e.reason === ReportReason.NON_CONSENSUAL) {
      await this.alerts.send(`Non-consensual content report. Report \`${e.reportId}\``);
    }

    for (const t of [THRESHOLDS.long, THRESHOLDS.short]) {
      const reporters = await this.distinctReporters(e.reportedId, t.windowMs);
      if (reporters < t.reporters) continue;
      const existing = await this.users.activeBan(e.reportedId);
      if (existing) break;
      await this.users.ban(e.reportedId, BanReason.REPORT_THRESHOLD, {
        note: `Auto: ${reporters} people reported within ${Math.round(t.windowMs / DAY)} day(s), pending review`,
        expiresAt: new Date(Date.now() + t.banMs),
      });
      await this.flag(e.reportedId, e.sessionId, FlagKind.REPORT_THRESHOLD, 2, `${reporters} distinct reporters`);
      await this.chat.removeUser(e.reportedId);
      await this.transport
        .send(e.reportedId, notice("You've been suspended", "Several people reported you, so you're suspended while moderators review it. You can `/appeal`.", COLORS.danger))
        .catch(() => undefined);
      break;
    }
  }

  private async distinctReporters(userId: string, windowMs: number, reason?: ReportReason) {
    const rows = await this.db.report.findMany({
      where: { reportedId: userId, createdAt: { gt: new Date(Date.now() - windowMs) }, ...(reason ? { reason } : {}) },
      distinct: ["reporterId"],
      select: { reporterId: true },
    });
    return rows.length;
  }
}
