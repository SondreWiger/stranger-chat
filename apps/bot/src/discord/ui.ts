import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  ModalBuilder,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
  type MessageCreateOptions,
} from "discord.js";
import { ReportReason } from "@stranger-chat/db";

/** Embed side-stripe colours, from the brand palette (brand/README.md). */
export const COLORS = {
  info: 0xff6b57, // Coral: the brand colour, for normal bot messages
  ok: 0x2ec4a6, // Mint: connected, saved, done
  warn: 0xffc145, // Sun: not sent, slow down
  danger: 0xd7263d, // Alert red: bans, reports, child safety
  muted: 0x6b6680, // Slate: chat ended, neutral notices
};

/** Custom ids. Keep short: Discord caps them at 100 chars. */
export const ID = {
  acceptRules: "onb:accept",
  underage: "onb:minor",
  find: "q:find",
  cancelQueue: "q:cancel",
  next: "c:next",
  stop: "c:stop",
  nsfwConfirm: "m:nsfw-on",
  nsfwOff: "m:nsfw-off",
  deleteData: "d:confirm",
  rate: (sessionId: string, score: number) => `rate:${sessionId}:${score}`,
  report: (sessionId: string) => `rep:${sessionId}`,
  reportReason: (sessionId: string) => `repr:${sessionId}`,
  reportModal: (sessionId: string, reason: string) => `repm:${sessionId}:${reason}`,
} as const;

const embed = (color: number, title: string, description?: string) => {
  const e = new EmbedBuilder().setColor(color).setTitle(title);
  if (description) e.setDescription(description);
  return e;
};

export function rulesMessage(rulesUrl?: string): MessageCreateOptions {
  const e = embed(
    COLORS.info,
    "Before you start: 18+ only",
    [
      "This is an anonymous chat with random strangers. Please read this first.",
      "",
      "**You must be 18 or older.** Anyone who says or shows they are under 18 is banned permanently.",
      "**Zero tolerance for child sexual abuse material or sexualising minors.** It is reported to NCMEC and the police (Kripos in Norway).",
      "**Adult content only in Adult mode**, and only with people who also turned it on. Images from strangers are hidden behind a spoiler until you choose to see them.",
      "**No** non-consensual or revenge content, threats, hate, scams, spam or sharing someone's personal info.",
      "**Stay safe:** don't share your real name, address, socials or face unless you're sure. Nobody from the staff will ask for your password.",
      "",
      "**Images and videos are checked by moderators** (in all chats, Adult mode too) to catch abuse and protect minors. We keep only a link to them for up to 7 days, never a copy.",
      "**Privacy:** the bot passes text messages along and does not save them. If a chat is reported or flagged, the last messages of that chat are kept as evidence for 90 days (a year for child-safety cases, longer only if the police need them). We store your Discord id, settings, ratings and reports.",
      "",
      "Rate or report every chat when it ends. Reports go to human moderators.",
    ].join("\n"),
  );
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(ID.acceptRules).setStyle(ButtonStyle.Success).setLabel("I'm 18+ and I agree"),
    new ButtonBuilder().setCustomId(ID.underage).setStyle(ButtonStyle.Secondary).setLabel("I'm under 18"),
  );
  if (rulesUrl) row.addComponents(new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(rulesUrl).setLabel("Full rules"));
  return { embeds: [e], components: [row] };
}

export function underageMessage(): MessageCreateOptions {
  return {
    embeds: [
      embed(
        COLORS.muted,
        "Sorry, this bot is for adults only",
        "You can't use this bot. If you ever feel unsafe online, talk to an adult you trust. In Norway you can call or chat with Alarmtelefonen for barn og unge on **116 111**, or visit **kors.no** (Kors på halsen).",
      ),
    ],
    components: [],
  };
}

export function queuedMessage(opts: { nsfw: boolean; interests: string[] }): MessageCreateOptions {
  const lines = [`Mode: **${opts.nsfw ? "Adult (18+)" : "Normal"}**`];
  lines.push(opts.interests.length ? `Interests: ${opts.interests.map((t) => `\`${t}\``).join(" ")}` : "Interests: none (fully random)");
  return {
    embeds: [embed(COLORS.info, "Looking for a stranger…", lines.join("\n"))],
    components: [
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder().setCustomId(ID.cancelQueue).setStyle(ButtonStyle.Secondary).setLabel("Cancel"),
      ),
    ],
  };
}

export function chatControls() {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(ID.next).setStyle(ButtonStyle.Primary).setLabel("Next stranger"),
    new ButtonBuilder().setCustomId(ID.stop).setStyle(ButtonStyle.Danger).setLabel("Stop"),
  );
}

export function matchedMessage(opts: { nsfw: boolean; shared: string[] }): MessageCreateOptions {
  const lines = [
    "You're now chatting with a random stranger. Say hi!",
    "",
    opts.shared.length ? `You both like: ${opts.shared.map((t) => `\`${t}\``).join(" ")}` : "Matched at random.",
    `Mode: **${opts.nsfw ? "Adult (18+)" : "Normal"}**`,
    "",
    "Use `/next` for someone new, `/stop` to end, `/report` if something is wrong.",
  ];
  return { embeds: [embed(COLORS.ok, "Stranger connected", lines.join("\n"))], components: [chatControls()] };
}

export function endedMessage(opts: { sessionId: string; byYou: boolean; reason: string }): MessageCreateOptions {
  const title = opts.byYou ? "You left the chat" : "The stranger left the chat";
  const ratingRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
    [1, 2, 3, 4, 5].map((n) =>
      new ButtonBuilder().setCustomId(ID.rate(opts.sessionId, n)).setStyle(ButtonStyle.Secondary).setLabel(`${n} ★`),
    ),
  );
  const actionRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(ID.find).setStyle(ButtonStyle.Primary).setLabel("Find a new stranger"),
    new ButtonBuilder().setCustomId(ID.report(opts.sessionId)).setStyle(ButtonStyle.Danger).setLabel("Report"),
  );
  return {
    embeds: [embed(COLORS.muted, title, `${opts.reason}\nHow was this chat? Your rating is anonymous.`)],
    components: [ratingRow, actionRow],
  };
}

export const REPORT_REASONS: { value: ReportReason; label: string; description: string }[] = [
  { value: ReportReason.MINOR, label: "They might be under 18", description: "Said or showed they are a minor" },
  { value: ReportReason.CSAM, label: "Sexual content involving a minor", description: "Highest priority, reviewed first" },
  { value: ReportReason.NON_CONSENSUAL, label: "Non-consensual or revenge content", description: "Intimate content shared without consent" },
  { value: ReportReason.UNWANTED_NSFW, label: "Unwanted sexual content", description: "Sexual content after I said no" },
  { value: ReportReason.HARASSMENT, label: "Harassment or threats", description: "Bullying, threats, doxxing" },
  { value: ReportReason.HATE, label: "Hate speech", description: "Attacks on identity" },
  { value: ReportReason.SPAM_SCAM, label: "Spam, scam or ads", description: "Bots, scams, selling, phishing links" },
  { value: ReportReason.OTHER, label: "Something else", description: "Tell us more in the next step" },
];

export function reportReasonPicker(sessionId: string): MessageCreateOptions {
  const menu = new StringSelectMenuBuilder()
    .setCustomId(ID.reportReason(sessionId))
    .setPlaceholder("What happened?")
    .addOptions(REPORT_REASONS.map((r) => ({ label: r.label, value: r.value, description: r.description })));
  return {
    embeds: [embed(COLORS.danger, "Report this stranger", "Pick the closest reason. You won't be matched with them again.")],
    components: [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu)],
  };
}

export function reportDetailsModal(sessionId: string, reason: string) {
  return new ModalBuilder()
    .setCustomId(ID.reportModal(sessionId, reason))
    .setTitle("Report details")
    .addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId("details")
          .setLabel("Anything moderators should know? (optional)")
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(false)
          .setMaxLength(1000),
      ),
    );
}

export function nsfwConfirmMessage(): MessageCreateOptions {
  return {
    embeds: [
      embed(
        COLORS.warn,
        "Turn on Adult mode?",
        [
          "In Adult mode you are only matched with other adults who also turned it on, and chats may include sexual content.",
          "",
          "Consent still applies: if someone says stop, stop. Images are hidden behind a spoiler until you open them.",
          "Anything involving minors, non-consent or real people without their permission gets you banned and reported.",
          "",
          "You can turn it off at any time with `/settings`.",
        ].join("\n"),
      ),
    ],
    components: [
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder().setCustomId(ID.nsfwConfirm).setStyle(ButtonStyle.Danger).setLabel("I'm 18+, turn it on"),
      ),
    ],
  };
}

export function settingsMessage(opts: { nsfw: boolean; interests: string[] }): MessageCreateOptions {
  const e = embed(
    COLORS.info,
    "Your settings",
    [
      `Mode: **${opts.nsfw ? "Adult (18+)" : "Normal"}**`,
      `Interests: ${opts.interests.length ? opts.interests.map((t) => `\`${t}\``).join(" ") : "none"}`,
      "",
      "Change interests with `/interests`. Turn on Adult mode with `/nsfw` (Discord only shows that command if age-restricted commands are allowed in your DM settings).",
    ].join("\n"),
  );
  const components = opts.nsfw
    ? [
        new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder().setCustomId(ID.nsfwOff).setStyle(ButtonStyle.Secondary).setLabel("Turn Adult mode off"),
        ),
      ]
    : [];
  return { embeds: [e], components };
}

export function notice(title: string, description: string, color = COLORS.muted): MessageCreateOptions {
  return { embeds: [embed(color, title, description)] };
}
