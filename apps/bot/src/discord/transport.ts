import {
  DiscordAPIError,
  type Client,
  type DMChannel,
  type MessageCreateOptions,
} from "discord.js";

/** The partner's DMs are closed, they blocked the bot, or their account is gone. */
export class UnreachableError extends Error {
  constructor(public readonly userId: string) {
    super(`User ${userId} cannot receive DMs`);
  }
}

const UNREACHABLE_CODES = new Set([50007, 10013, 50278]);

/** Sends DMs to users by id, caching DM channels. All bot output to users goes through here. */
export class Transport {
  private channels = new Map<string, DMChannel>();
  private lastTyping = new Map<string, number>();

  constructor(private readonly client: Client) {}

  private async channel(userId: string): Promise<DMChannel> {
    const cached = this.channels.get(userId);
    if (cached) return cached;
    try {
      const user = await this.client.users.fetch(userId);
      const dm = await user.createDM();
      this.channels.set(userId, dm);
      return dm;
    } catch (err) {
      if (err instanceof DiscordAPIError && UNREACHABLE_CODES.has(Number(err.code))) throw new UnreachableError(userId);
      throw err;
    }
  }

  async send(userId: string, payload: MessageCreateOptions): Promise<void> {
    const dm = await this.channel(userId);
    try {
      // Never let relayed text ping anyone.
      await dm.send({ allowedMentions: { parse: [] }, ...payload });
    } catch (err) {
      if (err instanceof DiscordAPIError && UNREACHABLE_CODES.has(Number(err.code))) {
        this.channels.delete(userId);
        throw new UnreachableError(userId);
      }
      throw err;
    }
  }

  /** Shows "Bot is typing..." to the user, at most once every 8 seconds. */
  async typing(userId: string): Promise<void> {
    const now = Date.now();
    if (now - (this.lastTyping.get(userId) ?? 0) < 8_000) return;
    this.lastTyping.set(userId, now);
    const dm = await this.channel(userId);
    await dm.sendTyping().catch(() => undefined);
  }

  forget(userId: string) {
    this.channels.delete(userId);
    this.lastTyping.delete(userId);
  }
}
