/**
 * One-off setup of the companion Discord server. Safe to run again: it only creates what's missing.
 *
 *   docker compose -f deploy/docker-compose.yml run --rm -e GUILD_ID=<server id> bot node apps/bot/dist/scripts/setup-server.js
 *
 * The bot must already be in the server with the Administrator permission for the run
 * (you can take it away afterwards; the bot needs no server permissions to work).
 */
import {
  ActionRowBuilder,
  AutoModerationActionType,
  AutoModerationRuleEventType,
  AutoModerationRuleKeywordPresetType,
  AutoModerationRuleTriggerType,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  Client,
  EmbedBuilder,
  GatewayIntentBits,
  GuildDefaultMessageNotifications,
  GuildExplicitContentFilter,
  GuildVerificationLevel,
  PermissionFlagsBits,
  type CategoryChannel,
  type Guild,
  type OverwriteResolvable,
  type Role,
  type TextChannel,
} from "discord.js";

const token = process.env.DISCORD_TOKEN;
const clientId = process.env.DISCORD_CLIENT_ID;
const guildId = process.env.GUILD_ID;
const rulesUrl = process.env.RULES_URL;
if (!token || !clientId || !guildId) throw new Error("DISCORD_TOKEN, DISCORD_CLIENT_ID and GUILD_ID must be set");

const USER_INSTALL_URL = `https://discord.com/oauth2/authorize?client_id=${clientId}&integration_type=1&scope=applications.commands`;
const out: string[] = [];
const say = (s: string) => {
  console.log(s);
  out.push(s);
};

async function role(guild: Guild, name: string, opts: { color: number; hoist?: boolean; permissions?: bigint[] }): Promise<Role> {
  const existing = guild.roles.cache.find((r) => r.name === name);
  if (existing) return existing;
  say(`+ role ${name}`);
  return guild.roles.create({ name, colors: { primaryColor: opts.color }, hoist: opts.hoist ?? false, permissions: opts.permissions ?? [] });
}

async function category(guild: Guild, name: string, overwrites: OverwriteResolvable[]): Promise<CategoryChannel> {
  const existing = guild.channels.cache.find((c) => c.type === ChannelType.GuildCategory && c.name === name) as CategoryChannel | undefined;
  if (existing) return existing;
  say(`+ category ${name}`);
  return guild.channels.create({ name, type: ChannelType.GuildCategory, permissionOverwrites: overwrites });
}

async function text(
  guild: Guild,
  parent: CategoryChannel,
  name: string,
  topic: string,
  overwrites?: OverwriteResolvable[],
): Promise<{ channel: TextChannel; created: boolean }> {
  // Channel names carry a brand emoji ("👋・welcome"). Match on the part after "・" too, so channels
  // made before the rebrand, or renamed by hand, are found and not created twice.
  const base = (n: string) => n.split("・").pop();
  const existing = guild.channels.cache.find((c) => c.type === ChannelType.GuildText && base(c.name) === base(name)) as TextChannel | undefined;
  if (existing) return { channel: existing, created: false };
  say(`+ #${name}`);
  const channel = await guild.channels.create({
    name,
    type: ChannelType.GuildText,
    parent,
    topic,
    nsfw: false,
    ...(overwrites ? { permissionOverwrites: overwrites } : {}),
  });
  return { channel, created: true };
}

const embed = (title: string, description: string, color = 0xff6b57) => new EmbedBuilder().setTitle(title).setDescription(description).setColor(color);

async function main(guild: Guild) {
  await guild.roles.fetch();
  await guild.channels.fetch();
  const everyone = guild.roles.everyone;

  // --- Server safety settings ---
  await guild.edit({
    verificationLevel: GuildVerificationLevel.High, // verified email + member for 10 minutes before talking
    explicitContentFilter: GuildExplicitContentFilter.AllMembers,
    defaultMessageNotifications: GuildDefaultMessageNotifications.OnlyMentions,
  });
  say("• server: verification High, explicit media filter for everyone, notifications @mentions only");

  // --- Roles ---
  const admin = await role(guild, "Admin", { color: 0xff6b57, hoist: true, permissions: [PermissionFlagsBits.Administrator] });
  const mod = await role(guild, "Moderator", {
    color: 0x2ec4a6,
    hoist: true,
    permissions: [
      PermissionFlagsBits.KickMembers,
      PermissionFlagsBits.BanMembers,
      PermissionFlagsBits.ModerateMembers,
      PermissionFlagsBits.ManageMessages,
      PermissionFlagsBits.ViewAuditLog,
    ],
  });

  // --- Channels ---
  const readOnly: OverwriteResolvable[] = [
    { id: everyone.id, deny: [PermissionFlagsBits.SendMessages, PermissionFlagsBits.CreatePublicThreads, PermissionFlagsBits.AddReactions] },
    { id: mod.id, allow: [PermissionFlagsBits.SendMessages] },
  ];
  const staffOnly: OverwriteResolvable[] = [
    { id: everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
    { id: mod.id, allow: [PermissionFlagsBits.ViewChannel] },
    { id: admin.id, allow: [PermissionFlagsBits.ViewChannel] },
  ];
  const noMedia: OverwriteResolvable[] = [
    // Community channels are text only: no images or embeds, so nothing explicit lands in the server.
    { id: everyone.id, deny: [PermissionFlagsBits.AttachFiles, PermissionFlagsBits.EmbedLinks] },
  ];

  const info = await category(guild, "📌 START HERE", readOnly);
  const welcome = await text(guild, info, "👋・welcome", "What this is and how to start chatting", readOnly);
  const rules = await text(guild, info, "📜・rules", "The rules. Breaking them gets you banned.", readOnly);
  await text(guild, info, "📣・announcements", "Updates and downtime", readOnly);

  const support = await category(guild, "🛟 SUPPORT", []);
  const help = await text(guild, support, "❓・help", "Questions about the bot. Never post personal info or anything explicit here.", noMedia);
  const appeals = await text(guild, support, "⚖️・appeals", "How to appeal a ban", readOnly);
  await text(guild, support, "💡・feedback", "Ideas and bug reports", noMedia);

  const community = await category(guild, "💬 COMMUNITY", []);
  await text(guild, community, "💬・general", "SFW chat only. No explicit content, no hookup requests, no sharing socials.", noMedia);

  const staff = await category(guild, "🔒 STAFF", staffOnly);
  const alerts = await text(guild, staff, "🚨・mod-alerts", "Automatic safety alerts from the bot. Child-safety alerts first.", staffOnly);
  await text(guild, staff, "🗨️・mod-chat", "Staff discussion", staffOnly);
  const modLog = await text(guild, staff, "📋・mod-log", "AutoMod and moderation log", staffOnly);

  // --- Messages (only when the channel was just created, so re-runs don't spam) ---
  const addBot = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(USER_INSTALL_URL).setLabel("Add the bot to your account"),
    ...(rulesUrl ? [new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(rulesUrl).setLabel("Full rules")] : []),
  );
  if (welcome.created) {
    await welcome.channel.send({
      embeds: [
        embed(
          "Welcome to RandomChat",
          [
            "Chat 1:1 with random strangers, anonymously, in your DMs with the bot. **18+ only.**",
            "",
            "**How to start**",
            "1. Press **Add the bot to your account** (or DM the bot from the member list).",
            "2. In your DMs with the bot, type `/start`.",
            "3. Confirm you're 18+ and accept the rules, then you're matched.",
            "",
            "`/interests` to match on things you like · `/next` to skip · `/stop` to end · `/report` if something's wrong.",
            "",
            "This server is for support and SFW community only. **Adult content stays in the 1:1 chats**, between two people who both opted in.",
          ].join("\n"),
        ),
      ],
      components: [addBot],
    });
  }
  if (rules.created) {
    await rules.channel.send({
      embeds: [
        embed(
          "Rules",
          [
            "**1. 18+ only.** Under 18? You'll be banned. If someone tells you they're under 18, stop and `/report`.",
            "**2. Zero tolerance for anything sexual involving minors**, including drawings and roleplay. We report to NCMEC and the police.",
            "**3. Consent.** Adult content only in Adult mode, with people who opted in. No means no. No intimate images of others, ever.",
            "**4. Be decent.** No threats, harassment, hate, scams, spam, ads or doxxing. No IP-logger links.",
            "**5. Stay safe.** Don't share your real name, address, socials or face unless you're sure. Staff never ask for passwords.",
            "**6. This server is SFW.** No explicit content, hookup requests or socials in server channels.",
            "",
            "Breaking these gets you suspended or banned, here and in the bot.",
          ].join("\n"),
          0xd7263d,
        ),
      ],
      components: rulesUrl ? [new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(rulesUrl).setLabel("Full rules and privacy"))] : [],
    });
  }
  if (appeals.created) {
    await appeals.channel.send({
      embeds: [
        embed(
          "Appealing a ban",
          "DM the bot and use `/appeal` with a short explanation. A moderator reviews it and the bot DMs you the answer. One appeal at a time, and if it's denied you can try again after 30 days.\n\nDon't appeal in this server or DM moderators. It won't be faster.",
        ),
      ],
    });
  }
  if (help.created) {
    await help.channel.send({
      embeds: [
        embed(
          "Getting help",
          "Ask here about how the bot works. **Never** post screenshots of chats, personal info or anything explicit. To report a stranger, use `/report` in your DMs with the bot. It goes straight to moderators with the right context.\n\nIf a child is in danger, contact the police (112 in Norway) first.",
        ),
      ],
    });
  }

  // --- Webhook for bot alerts ---
  const hooks = await alerts.channel.fetchWebhooks();
  const hook = hooks.find((h) => h.name === "Safety alerts") ?? (await alerts.channel.createWebhook({ name: "Safety alerts" }));
  say(`\nMOD_ALERT_WEBHOOK_URL=${hook.url}`);
  say(`MOD_ROLE_ID=${mod.id}`);

  // --- AutoMod ---
  const rulesNow = await guild.autoModerationRules.fetch();
  const alertAction = { type: AutoModerationActionType.SendAlertMessage, metadata: { channel: modLog.channel.id } };
  const block = { type: AutoModerationActionType.BlockMessage, metadata: { customMessage: "Blocked by AutoMod. This server is SFW." } };
  const want = [
    {
      name: "Explicit content and slurs",
      triggerType: AutoModerationRuleTriggerType.KeywordPreset,
      triggerMetadata: {
        presets: [AutoModerationRuleKeywordPresetType.SexualContent, AutoModerationRuleKeywordPresetType.Slurs],
      },
      actions: [block, alertAction],
    },
    {
      name: "Minors and grooming",
      triggerType: AutoModerationRuleTriggerType.Keyword,
      triggerMetadata: {
        // Mirrors the bot's strong signals; matches are blocked and shown to moderators.
        regexPatterns: [
          "(?i)\\b(i'?m|i am|im)\\s+(only\\s+|just\\s+)?1[1-7]\\b(\\s*(y/?o|years?\\s*old))?\\s*$",
          "(?i)\\b(i'?m|i am|im)\\s+(a\\s+)?(minor|underage)\\b",
          "(?i)\\b(jeg|eg|æ)\\s+(er|e)\\s+1[1-7]\\b",
          "(?i)\\b(loli|shota|jailbait|cp\\s*(trade|links?|for\\s*sale))\\b",
        ],
      },
      actions: [block, alertAction],
    },
    {
      name: "Invites, IP loggers and socials",
      triggerType: AutoModerationRuleTriggerType.Keyword,
      triggerMetadata: {
        keywordFilter: ["discord.gg/*", "*grabify*", "*iplogger*", "*2no.co*", "*yip.su*", "add me on snap*", "snap:*"],
      },
      actions: [block, alertAction],
    },
    {
      name: "Mention spam",
      triggerType: AutoModerationRuleTriggerType.MentionSpam,
      triggerMetadata: { mentionTotalLimit: 5, mentionRaidProtectionEnabled: true },
      actions: [block, alertAction, { type: AutoModerationActionType.Timeout, metadata: { durationSeconds: 3600 } }],
    },
    {
      name: "Spam",
      triggerType: AutoModerationRuleTriggerType.Spam,
      triggerMetadata: {},
      actions: [block, alertAction],
    },
  ];
  for (const r of want) {
    if (rulesNow.some((x) => x.name === r.name)) continue;
    try {
      await guild.autoModerationRules.create({
        name: r.name,
        eventType: AutoModerationRuleEventType.MessageSend,
        triggerType: r.triggerType,
        triggerMetadata: r.triggerMetadata,
        actions: r.actions,
        enabled: true,
        exemptRoles: [mod.id, admin.id],
      });
      say(`+ AutoMod: ${r.name}`);
    } catch (err) {
      say(`! AutoMod "${r.name}" not created: ${(err as Error).message}`);
    }
  }

  const invite = await welcome.channel.createInvite({ maxAge: 0, unique: false, reason: "Permanent invite for the bot's /help" });
  say(`SUPPORT_SERVER_URL=${invite.url}`);
  say("\nDone. Put the three values above in the bot's .env and restart it. Then do the manual steps in docs/server.md.");
}

const client = new Client({ intents: [GatewayIntentBits.Guilds] });
client.once("ready", async () => {
  try {
    const guild = await client.guilds.fetch(guildId);
    await main(guild);
  } catch (err) {
    console.error("Setup failed:", err);
    process.exitCode = 1;
  } finally {
    await client.destroy();
  }
});
await client.login(token);
