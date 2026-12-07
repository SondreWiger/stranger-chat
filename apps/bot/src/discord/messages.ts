import type { Message, Typing } from "discord.js";
import { errInfo, log } from "../log.js";
import type { ChatService } from "../services/chat.js";
import { COLORS, notice } from "./ui.js";

/** Handles DMs to the bot: relays them inside a chat, otherwise nudges toward /start. */
export function createMessageHandler(chat: ChatService) {
  const lastHint = new Map<string, number>();

  return async function onMessage(m: Message) {
    if (m.author.bot || m.inGuild() || m.system) return;
    try {
      if (!chat.sessionOf(m.author.id)) {
        // Remind at most once a minute so typing into an empty DM isn't spammy.
        const now = Date.now();
        if (now - (lastHint.get(m.author.id) ?? 0) < 60_000) return;
        lastHint.set(m.author.id, now);
        const text = chat.isQueued(m.author.id)
          ? "Still looking for a stranger. Your message wasn't sent to anyone."
          : "You're not in a chat, so that message wasn't sent. Use `/start` to meet a stranger.";
        await m.reply({ ...notice("Not sent", text), allowedMentions: { repliedUser: false } });
        return;
      }
      if (m.stickers.size > 0 && !m.content && m.attachments.size === 0) {
        await m.reply({ ...notice("Not sent", "Stickers can't be sent to strangers.", COLORS.warn), allowedMentions: { repliedUser: false } });
        return;
      }
      await chat.relay({
        from: m.author.id,
        content: m.content,
        attachments: [...m.attachments.values()].map((a) => ({
          url: a.url,
          name: a.name,
          size: a.size,
          contentType: a.contentType,
        })),
      });
    } catch (err) {
      log.error("relay failed", errInfo(err));
      await m.react("⚠️").catch(() => undefined);
    }
  };
}

export function createTypingHandler(chat: ChatService) {
  return async function onTyping(t: Typing) {
    if (t.user.bot || !t.channel.isDMBased()) return;
    await chat.typing(t.user.id);
  };
}
