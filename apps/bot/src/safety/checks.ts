import { FlagKind } from "@stranger-chat/db";
import type { Transport } from "../discord/transport.js";
import { COLORS, notice } from "../discord/ui.js";
import type { ActiveSession } from "../services/chat.js";
import type { SafetyActions } from "./actions.js";
import { checkLinks, detectGrooming, detectMinor, extractUrls, RateLimiter } from "./detectors.js";
import type { EvidenceBuffer } from "./evidence.js";
import type { RelayInput, SafetyCheck, Verdict } from "./pipeline.js";
import { scanSafely, type ImageScanner } from "./scanner.js";

const ALLOW: Verdict = { action: "allow" };
const BLOCK: Verdict = { action: "block" };

/** First in the pipeline: keeps the chat's recent messages in memory (never on disk unless reported). */
export class EvidenceRecorder implements SafetyCheck {
  name = "evidence";
  constructor(private readonly evidence: EvidenceBuffer) {}
  async inspect(input: RelayInput, s: ActiveSession) {
    this.evidence.record(s.id, input);
    return ALLOW;
  }
  async onSessionEnd(s: ActiveSession) {
    this.evidence.ended(s.id);
  }
}

/** Wraps another check so a block marks the recorded message as "not delivered". */
function markBlocked(evidence: EvidenceBuffer, s: ActiveSession, from: string) {
  evidence.markLastBlocked(s.id, from);
  return BLOCK;
}

export class RateLimitCheck implements SafetyCheck {
  name = "rate-limit";
  private burst = new RateLimiter(6, 8_000);
  private sustained = new RateLimiter(60, 5 * 60_000);
  private warned = new RateLimiter(1, 30_000);
  private strikes = new Map<string, number>();

  constructor(
    private readonly transport: Transport,
    private readonly actions: SafetyActions,
    private readonly evidence: EvidenceBuffer,
  ) {}

  async inspect(input: RelayInput, s: ActiveSession) {
    if (this.burst.take(input.from) && this.sustained.take(input.from)) return ALLOW;
    if (this.warned.take(input.from)) {
      await this.transport.send(input.from, notice("Slow down", "You're sending messages too fast. Some weren't delivered.", COLORS.warn)).catch(() => undefined);
      const key = `${s.id}:${input.from}`;
      const strikes = (this.strikes.get(key) ?? 0) + 1;
      this.strikes.set(key, strikes);
      if (strikes === 3) await this.actions.flag(input.from, s.id, FlagKind.SPAM, 1, "Hit the message rate limit 3 times in one chat");
    }
    return markBlocked(this.evidence, s, input.from);
  }

  async onSessionEnd(s: ActiveSession) {
    this.strikes.delete(`${s.id}:${s.a}`);
    this.strikes.delete(`${s.id}:${s.b}`);
    this.burst.prune();
    this.sustained.prune();
    this.warned.prune();
  }
}

export class ChildSafetyCheck implements SafetyCheck {
  name = "child-safety";
  /** One flag per rule per person per chat, so moderators aren't flooded. */
  private flagged = new Set<string>();
  /** Sessions where someone gave a (weak) minor signal. */
  private minorSignal = new Set<string>();

  constructor(
    private readonly actions: SafetyActions,
    private readonly evidence: EvidenceBuffer,
  ) {}

  private once(key: string) {
    if (this.flagged.has(key)) return false;
    this.flagged.add(key);
    return true;
  }

  async inspect(input: RelayInput, s: ActiveSession) {
    if (!input.content) return ALLOW;

    const minor = detectMinor(input.content);
    if (minor?.strength === "strong") {
      this.evidence.markLastBlocked(s.id, input.from);
      await this.actions.banMinor(input.from, s, `${minor.rule}: "${minor.excerpt}"`);
      return BLOCK;
    }
    if (minor && this.once(`${s.id}:${input.from}:minor`)) {
      this.minorSignal.add(s.id);
      await this.actions.flag(input.from, s.id, FlagKind.MINOR_SIGNAL, s.nsfw ? 3 : 2, `${minor.rule}: "${minor.excerpt}"`);
    }

    const grooming = detectGrooming(input.content);
    if (grooming && this.once(`${s.id}:${input.from}:${grooming.rule}`)) {
      const severity = this.minorSignal.has(s.id) || s.nsfw ? 3 : 2;
      await this.actions.flag(input.from, s.id, FlagKind.GROOMING_SIGNAL, severity, `${grooming.rule}: "${grooming.excerpt}"`);
    }
    return ALLOW;
  }

  async onSessionEnd(s: ActiveSession) {
    this.minorSignal.delete(s.id);
    for (const key of this.flagged) if (key.startsWith(`${s.id}:`)) this.flagged.delete(key);
  }
}

export class LinkCheck implements SafetyCheck {
  name = "links";
  private sent = new Map<string, number>();
  /** Links are allowed from someone's Nth message in a chat on: stops drive-by spam bots. */
  static readonly MIN_MESSAGES_BEFORE_LINKS = 3;

  constructor(
    private readonly transport: Transport,
    private readonly actions: SafetyActions,
    private readonly evidence: EvidenceBuffer,
    private readonly extraBlocked: readonly string[] = [],
  ) {}

  async inspect(input: RelayInput, s: ActiveSession) {
    if (!input.content || extractUrls(input.content).length === 0 && !/discord\.gg|discord(app)?\.com\/invite/i.test(input.content)) return ALLOW;
    const problem = checkLinks(input.content, this.extraBlocked);
    if (problem) {
      const text =
        problem.kind === "invite"
          ? "Server invites can't be sent to strangers."
          : "That link goes to an IP-logging or tracking site, so it was blocked.";
      await this.transport.send(input.from, notice("Not sent", text, COLORS.warn)).catch(() => undefined);
      if (problem.kind === "ip-logger") await this.actions.flag(input.from, s.id, FlagKind.BAD_LINK, 1, `IP logger: ${problem.url}`);
      return markBlocked(this.evidence, s, input.from);
    }
    const count = this.sent.get(`${s.id}:${input.from}`) ?? 0;
    if (count < LinkCheck.MIN_MESSAGES_BEFORE_LINKS - 1) {
      await this.transport
        .send(input.from, notice("Not sent", "Chat a little first: links can be sent from your 3rd message on.", COLORS.warn))
        .catch(() => undefined);
      return markBlocked(this.evidence, s, input.from);
    }
    return ALLOW;
  }

  async afterRelay(input: RelayInput, s: ActiveSession) {
    const key = `${s.id}:${input.from}`;
    this.sent.set(key, (this.sent.get(key) ?? 0) + 1);
  }

  async onSessionEnd(s: ActiveSession) {
    this.sent.delete(`${s.id}:${s.a}`);
    this.sent.delete(`${s.id}:${s.b}`);
  }
}

export class ImageScanCheck implements SafetyCheck {
  name = "image-scan";
  constructor(
    private readonly scanner: ImageScanner,
    private readonly transport: Transport,
    private readonly actions: SafetyActions,
    private readonly evidence: EvidenceBuffer,
  ) {}

  async inspect(input: RelayInput, s: ActiveSession) {
    for (const a of input.attachments) {
      if (!a.contentType?.startsWith("image/")) continue;
      const result = await scanSafely(this.scanner, a.url, a.contentType);
      if (result?.match) {
        this.evidence.markLastBlocked(s.id, input.from);
        await this.actions.csamMatch(input.from, s, result.reference ?? "unknown");
        return BLOCK;
      }
      if (result === null && s.nsfw) {
        // Fail closed in Adult mode: if we can't check an image, it doesn't go through.
        await this.transport
          .send(input.from, notice("Not sent", "We couldn't check that image just now. Please try again in a moment.", COLORS.warn))
          .catch(() => undefined);
        return markBlocked(this.evidence, s, input.from);
      }
    }
    return ALLOW;
  }
}
