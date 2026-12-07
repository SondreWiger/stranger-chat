import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type Interaction,
  type InteractionReplyOptions,
  type InteractionUpdateOptions,
  type MessageCreateOptions,
  type ModalSubmitInteraction,
  type StringSelectMenuInteraction,
} from "discord.js";
import { BanReason, EndReason, ReportReason, type PrismaClient, type User } from "@stranger-chat/db";
import type { Config } from "../config.js";
import { errInfo, log } from "../log.js";
import { parseInterests } from "../matching/matcher.js";
import type { ChatService } from "../services/chat.js";
import type { FeedbackService } from "../services/feedback.js";
import type { UserService } from "../services/users.js";
import { fileAppeal } from "../services/appeals.js";
import { deleteUserData } from "../services/retention.js";
import {
  COLORS,
  ID,
  notice,
  nsfwConfirmMessage,
  queuedMessage,
  reportDetailsModal,
  reportReasonPicker,
  rulesMessage,
  settingsMessage,
  underageMessage,
} from "./ui.js";

export interface ReportEvent {
  reportId: string;
  sessionId: string;
  reporterId: string;
  reportedId: string;
  reason: ReportReason;
}

export interface InteractionDeps {
  cfg: Config;
  db: PrismaClient;
  users: UserService;
  chat: ChatService;
  feedback: FeedbackService;
  /** Called after a new report is saved (safety escalation hooks in here). */
  onReport?: (e: ReportEvent) => Promise<void>;
  /** Extra gate before someone may queue (e.g. Discord account age). Returns a refusal message or null. */
  canQueue?: (userId: string) => Promise<MessageCreateOptions | null>;
}

type Repliable = ChatInputCommandInteraction | ButtonInteraction | StringSelectMenuInteraction | ModalSubmitInteraction;

const asReply = (m: MessageCreateOptions): InteractionReplyOptions =>
  ({ content: m.content, embeds: m.embeds, components: m.components }) as InteractionReplyOptions;
const asUpdate = (m: MessageCreateOptions): InteractionUpdateOptions =>
  ({ content: m.content ?? null, embeds: m.embeds ?? [], components: m.components ?? [] }) as InteractionUpdateOptions;

function banMessage(until: Date | null, reason: BanReason): MessageCreateOptions {
  const when = until ? `until <t:${Math.floor(until.getTime() / 1000)}:f>` : "permanently";
  const extra =
    reason === BanReason.MINOR
      ? "\nThis bot is for adults only."
      : "\nIf you think this is a mistake, you can appeal in the support server.";
  return notice("You can't use this bot", `You are banned ${when}.${extra}`, COLORS.danger);
}

export function createInteractionHandler(deps: InteractionDeps) {
  const { cfg, users, chat, feedback } = deps;

  /** Returns the user if they may chat, otherwise replies with why not. */
  async function gate(i: Repliable): Promise<User | null> {
    const access = await users.access(i.user.id);
    if (access.ok) return access.user;
    if (access.reason === "banned") await i.reply(asReply(banMessage(access.until, access.banReason)));
    else await i.reply(asReply(rulesMessage(cfg.RULES_URL)));
    return null;
  }

  async function startLooking(i: Repliable, user: User, mode: "reply" | "update") {
    const refusal = await deps.canQueue?.(user.id);
    if (refusal) {
      await (mode === "update" && i.isButton() ? i.update(asUpdate(refusal)) : i.reply(asReply(refusal)));
      return;
    }
    const res = await chat.enqueue(user);
    const msg =
      res === "in-chat"
        ? notice("You're already in a chat", "Use `/next` for someone new or `/stop` to end it.")
        : queuedMessage({ nsfw: user.nsfwOptIn, interests: user.interests });
    if (mode === "update" && i.isButton()) await i.update(asUpdate(msg));
    else await i.reply(asReply(msg));
  }

  async function reportPicker(i: Repliable) {
    const live = chat.sessionOf(i.user.id);
    let sessionId = live?.id;
    if (!sessionId) {
      const last = await deps.db.chatSession.findFirst({
        where: {
          OR: [{ userAId: i.user.id }, { userBId: i.user.id }],
          endedAt: { gt: new Date(Date.now() - 24 * 60 * 60 * 1000) },
        },
        orderBy: { startedAt: "desc" },
      });
      sessionId = last?.id;
    }
    if (!sessionId) {
      await i.reply(asReply(notice("Nothing to report", "You haven't chatted with anyone in the last 24 hours.")));
      return;
    }
    await i.reply(asReply(reportReasonPicker(sessionId)));
  }

  async function onCommand(i: ChatInputCommandInteraction) {
    if (i.commandName === "help") {
      await i.reply(asReply(helpMessage(cfg)));
      return;
    }
    // These work for banned users too.
    if (i.commandName === "appeal") {
      const res = await fileAppeal(deps.db, i.user.id, i.options.getString("message", true));
      const text = {
        created: "Your appeal was sent. A moderator will look at it, and the bot will DM you the answer.",
        "not-banned": "You're not banned, so there's nothing to appeal.",
        pending: "You already have an appeal waiting. Please be patient.",
        cooldown: "Your last appeal was turned down recently. You can appeal again 30 days after that decision.",
      }[res];
      await i.reply(asReply(notice("Appeal", text, res === "created" ? COLORS.ok : COLORS.muted)));
      return;
    }
    if (i.commandName === "deletedata") {
      await i.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(COLORS.warn)
            .setTitle("Delete your data?")
            .setDescription(
              "This deletes your settings, interests, ratings and chat history, and you'll need to accept the rules again.\n\nBans, reports and evidence from reported chats are kept until they expire, because they protect other users.",
            ),
        ],
        components: [
          new ActionRowBuilder<ButtonBuilder>().addComponents(
            new ButtonBuilder().setCustomId(ID.deleteData).setStyle(ButtonStyle.Danger).setLabel("Delete my data"),
          ),
        ],
      });
      return;
    }
    const user = await gate(i);
    if (!user) return;

    switch (i.commandName) {
      case "start":
        return startLooking(i, user, "reply");
      case "next": {
        const refusal = await deps.canQueue?.(user.id);
        if (refusal) return void (await i.reply(asReply(refusal)));
        await i.deferReply();
        await chat.next(user);
        await i.deleteReply().catch(() => undefined);
        return;
      }
      case "stop": {
        const res = await chat.stop(user.id);
        if (res === "ended") {
          await i.reply({ content: "Chat ended." });
        } else {
          await i.reply(asReply(notice(res === "left-queue" ? "Stopped looking" : "You're not in a chat", "Use `/start` whenever you want to chat.")));
        }
        return;
      }
      case "report":
        return reportPicker(i);
      case "interests": {
        const tags = parseInterests(i.options.getString("tags") ?? "");
        await users.setInterests(user.id, tags);
        await i.reply(
          asReply(
            notice(
              "Interests saved",
              tags.length
                ? `You'll be matched with people who share ${tags.map((t) => `\`${t}\``).join(" ")} first, or anyone after ${cfg.INTEREST_WAIT_SECONDS} seconds. Applies to your next chat.`
                : "Interests cleared. You'll be matched completely at random.",
              COLORS.ok,
            ),
          ),
        );
        return;
      }
      case "nsfw":
        if (user.nsfwLocked) {
          return void (await i.reply(asReply(notice("Adult mode is locked", "Adult mode is paused on your account while moderators review a report. You can still use normal mode."))));
        }
        if (user.nsfwOptIn) return void (await i.reply(asReply(notice("Adult mode is already on", "Turn it off in `/settings`."))));
        return void (await i.reply(asReply(nsfwConfirmMessage())));
      case "settings":
        return void (await i.reply(asReply(settingsMessage({ nsfw: user.nsfwOptIn, interests: user.interests }))));
      case "stats":
        return void (await i.reply(asReply(await statsMessage(users, user.id))));
    }
  }

  async function onButton(i: ButtonInteraction) {
    const id = i.customId;

    if (id === ID.acceptRules) {
      const ban = await users.activeBan(i.user.id);
      if (ban) return void (await i.update(asUpdate(banMessage(ban.expiresAt, ban.reason))));
      await users.acceptRules(i.user.id);
      log.info("rules accepted");
      return void (await i.update(asUpdate(welcomeMessage())));
    }
    if (id === ID.underage) {
      // Stated minor: ban immediately and remove from any chat. Not reversible by the user.
      await users.ban(i.user.id, BanReason.MINOR, { note: "Selected 'I'm under 18' at the age gate" });
      await chat.removeUser(i.user.id);
      log.warn("self-declared minor banned at gate");
      return void (await i.update(asUpdate(underageMessage())));
    }

    if (id === ID.deleteData) {
      chat.dequeue(i.user.id);
      const live = chat.sessionOf(i.user.id);
      if (live) await chat.endSession(live, EndReason.STOP, i.user.id);
      const res = await deleteUserData(deps.db, i.user.id);
      log.info("user data deletion", { res });
      return void (await i.update(asUpdate(notice("Done", res === "deleted" ? "Your data was deleted." : "Your data was deleted, except records we must keep for safety.", COLORS.ok))));
    }

    const user = await gate(i);
    if (!user) return;

    if (id === ID.find) return startLooking(i, user, "update");
    if (id === ID.cancelQueue) {
      chat.dequeue(user.id);
      return void (await i.update(asUpdate(notice("Stopped looking", "Use `/start` whenever you want to chat."))));
    }
    if (id === ID.next) {
      const refusal = await deps.canQueue?.(user.id);
      if (refusal) return void (await i.reply(asReply(refusal)));
      await i.deferUpdate();
      await i.editReply({ components: [] }).catch(() => undefined);
      await chat.next(user);
      return;
    }
    if (id === ID.stop) {
      await i.update({ components: [] });
      await chat.stop(user.id);
      return;
    }
    if (id === ID.nsfwConfirm) {
      if (user.nsfwLocked) return void (await i.update(asUpdate(notice("Adult mode is locked", "Adult mode is paused on your account while moderators review a report."))));
      await users.setNsfw(user.id, true);
      if (chat.dequeue(user.id)) await chat.enqueue({ ...user, nsfwOptIn: true });
      return void (await i.update(asUpdate(notice("Adult mode is on", "Applies from your next chat. Turn it off any time in `/settings`.", COLORS.ok))));
    }
    if (id === ID.nsfwOff) {
      await users.setNsfw(user.id, false);
      if (chat.dequeue(user.id)) await chat.enqueue({ ...user, nsfwOptIn: false });
      return void (await i.update(asUpdate(notice("Adult mode is off", "Applies from your next chat.", COLORS.ok))));
    }

    const [kind, sessionId, arg] = id.split(":");
    if (kind === "rate" && sessionId && arg) {
      const score = Number(arg);
      const res = await feedback.rate(sessionId, user.id, score);
      if (res !== "ok") {
        return void (await i.reply(asReply(notice("Couldn't save rating", res === "expired" ? "Ratings close 24 hours after a chat." : "That chat wasn't found."))));
      }
      // Highlight the chosen score; people can still change it.
      const rows = i.message.components.map((row) => ActionRowBuilder.from<ButtonBuilder>(row as never));
      const ratingRow = rows[0];
      ratingRow?.components.forEach((b, idx) => b.setStyle(idx + 1 === score ? ButtonStyle.Success : ButtonStyle.Secondary));
      return void (await i.update({ components: rows }));
    }
    if (kind === "rep" && sessionId) return void (await i.reply(asReply(reportReasonPicker(sessionId))));
  }

  async function onSelect(i: StringSelectMenuInteraction) {
    const [kind, sessionId] = i.customId.split(":");
    if (kind !== "repr" || !sessionId) return;
    const reason = i.values[0];
    if (!reason || !(reason in ReportReason)) return;
    await i.showModal(reportDetailsModal(sessionId, reason));
  }

  async function onModal(i: ModalSubmitInteraction) {
    const [kind, sessionId, reasonRaw] = i.customId.split(":");
    if (kind !== "repm" || !sessionId || !reasonRaw || !(reasonRaw in ReportReason)) return;
    const reason = reasonRaw as ReportReason;
    const details = i.fields.getTextInputValue("details");
    const res = await feedback.report(sessionId, i.user.id, reason, details);
    if (res.status === "invalid") return void (await i.reply(asReply(notice("Couldn't file report", "That chat wasn't found."))));

    chat.block(i.user.id, res.reportedId);
    // If they're still chatting with the person they reported, end it now.
    const live = chat.sessionOf(i.user.id);
    if (live && live.id === sessionId) await chat.endSession(live, EndReason.STOP, i.user.id);

    await i.reply(
      asReply(
        notice(
          res.status === "duplicate" ? "Already reported" : "Report sent",
          "Thank you. Moderators will review it, and you won't be matched with this person again." +
            (reason === ReportReason.CSAM || reason === ReportReason.MINOR
              ? "\nThis is treated as urgent. Please don't forward or save any images involving a minor; we keep what's needed as evidence."
              : ""),
          COLORS.ok,
        ),
      ),
    );
    if (res.status === "ok") {
      await deps.onReport?.({ reportId: res.reportId, sessionId, reporterId: i.user.id, reportedId: res.reportedId, reason });
    }
  }

  return async function handle(i: Interaction) {
    try {
      if (i.inGuild()) {
        if (i.isRepliable()) await i.reply({ content: "I only work in DMs. Send me a direct message!", flags: MessageFlags.Ephemeral });
        return;
      }
      if (i.isChatInputCommand()) await onCommand(i);
      else if (i.isButton()) await onButton(i);
      else if (i.isStringSelectMenu()) await onSelect(i);
      else if (i.isModalSubmit()) await onModal(i);
    } catch (err) {
      log.error("interaction failed", { kind: i.type, ...errInfo(err) });
      if (i.isRepliable() && !i.replied && !i.deferred) {
        await i.reply({ content: "Something went wrong. Please try again." }).catch(() => undefined);
      }
    }
  };
}

function welcomeMessage(): MessageCreateOptions {
  return {
    embeds: [
      new EmbedBuilder()
        .setColor(COLORS.ok)
        .setTitle("You're all set")
        .setDescription(
          "Press the button or use `/start` to meet a stranger.\nOptional: `/interests` to match on things you like, `/nsfw` for Adult mode.",
        ),
    ],
    components: [
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder().setCustomId(ID.find).setStyle(ButtonStyle.Primary).setLabel("Find a stranger"),
      ),
    ],
  };
}

function helpMessage(cfg: Config): MessageCreateOptions {
  const lines = [
    "Chat anonymously with random strangers, right here in DMs. They never see your name or profile, and you don't see theirs.",
    "",
    "`/start` find a stranger",
    "`/next` skip to someone new",
    "`/stop` end the chat",
    "`/report` report the stranger",
    "`/interests` match on shared interests",
    "`/nsfw` Adult mode (18+, both people must turn it on)",
    "`/settings` your mode and interests",
    "`/stats` your chat stats",
    "`/appeal` appeal a ban, `/deletedata` delete your data",
    "",
    "Images you receive are hidden behind a spoiler until you click them.",
  ];
  if (cfg.SUPPORT_SERVER_URL) lines.push("", `Support, appeals and rules: ${cfg.SUPPORT_SERVER_URL}`);
  return notice("How it works", lines.join("\n"), COLORS.info);
}

async function statsMessage(users: UserService, id: string): Promise<MessageCreateOptions> {
  const s = await users.stats(id);
  const rating =
    s.ratingCount >= 3 && s.ratingAvg !== null
      ? `${s.ratingAvg.toFixed(1)} ★ from ${s.ratingCount} ratings`
      : "Not enough ratings yet (needs 3)";
  return notice(
    "Your stats",
    [
      `Chats: **${s.chats}**`,
      `Time chatting: **${s.totalMinutes} min** (longest ${s.longestMinutes} min)`,
      `Messages in your chats: **${s.messages}**`,
      `Your rating (last 90 days): **${rating}**`,
      `Ratings you've given: **${s.ratingsGiven}**`,
      `Member since <t:${Math.floor(s.memberSince.getTime() / 1000)}:D>`,
    ].join("\n"),
    COLORS.info,
  );
}
