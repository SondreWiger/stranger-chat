import type { ActiveSession } from "../services/chat.js";

export interface RelayAttachment {
  url: string;
  name: string;
  size: number;
  contentType: string | null;
}

export interface RelayInput {
  from: string;
  content: string;
  attachments: RelayAttachment[];
}

export type Verdict =
  /** Relay it; `content` replaces the text if a check rewrote it. */
  | { action: "allow"; content?: string }
  /** Don't relay. The check has already told the sender (and done anything else needed). */
  | { action: "block" };

/** One safety check. Checks run in order; the first non-allow verdict wins. */
export interface SafetyCheck {
  name: string;
  inspect(input: RelayInput, session: ActiveSession): Promise<Verdict>;
  afterRelay?(input: RelayInput, session: ActiveSession): Promise<void>;
  onSessionEnd?(session: ActiveSession): Promise<void>;
}

export class SafetyPipeline {
  constructor(private readonly checks: SafetyCheck[] = []) {}

  add(check: SafetyCheck) {
    this.checks.push(check);
  }

  async inspect(input: RelayInput, session: ActiveSession): Promise<Verdict> {
    let content = input.content;
    for (const check of this.checks) {
      const v = await check.inspect({ ...input, content }, session);
      if (v.action === "block") return v;
      if (v.content !== undefined) content = v.content;
    }
    return { action: "allow", content };
  }

  async afterRelay(input: RelayInput, session: ActiveSession) {
    for (const c of this.checks) await c.afterRelay?.(input, session);
  }

  async onSessionEnd(session: ActiveSession) {
    for (const c of this.checks) await c.onSessionEnd?.(session);
  }
}
