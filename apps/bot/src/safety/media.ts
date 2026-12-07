import type { PrismaClient } from "@stranger-chat/db";
import { log } from "../log.js";
import type { ActiveSession } from "../services/chat.js";
import type { RelayInput, SafetyCheck, Verdict } from "./pipeline.js";

const REVIEWED_MEDIA = /^(image|video)\//;

/**
 * Puts every relayed image and video in the moderators' review queue (all chats, Adult mode too).
 * Users are told in the rules (TOS v2). Only Discord's link is stored, never a copy of the file;
 * Discord's links stop working within about a day, and the rows are deleted after 7 days.
 */
export class MediaReviewRecorder implements SafetyCheck {
  name = "media-review";

  constructor(private readonly db: PrismaClient) {}

  async inspect(): Promise<Verdict> {
    return { action: "allow" };
  }

  async afterRelay(input: RelayInput, s: ActiveSession) {
    const items = input.attachments.filter((a) => REVIEWED_MEDIA.test(a.contentType ?? ""));
    if (items.length === 0) return;
    const receiverId = input.from === s.a ? s.b : s.a;
    await this.db.mediaItem
      .createMany({
        data: items.map((a) => ({
          sessionId: s.id,
          senderId: input.from,
          receiverId,
          nsfwChat: s.nsfw,
          url: a.url,
          name: a.name,
          contentType: a.contentType,
        })),
      })
      .catch((err) => log.error("media review: could not record", { err: String(err) }));
  }
}
