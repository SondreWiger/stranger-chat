import {
  ApplicationIntegrationType,
  InteractionContextType,
  SlashCommandBuilder,
} from "discord.js";

const dmCommand = (name: string, description: string) =>
  new SlashCommandBuilder()
    .setName(name)
    .setDescription(description)
    // Usable only in DMs with the bot, whether the bot was added to a server or to the user's account.
    .setContexts(InteractionContextType.BotDM)
    .setIntegrationTypes(ApplicationIntegrationType.GuildInstall, ApplicationIntegrationType.UserInstall);

export const commands = [
  dmCommand("start", "Find a random stranger to chat with"),
  dmCommand("next", "Leave this chat and find someone new"),
  dmCommand("stop", "End the chat or stop looking"),
  dmCommand("report", "Report the stranger you're chatting with (or your last chat)"),
  dmCommand("interests", "Set interests to match on, comma separated. Leave empty to clear.").addStringOption((o) =>
    o.setName("tags").setDescription("e.g. gaming, music, anime").setMaxLength(300).setRequired(false),
  ),
  // Age-restricted: Discord only lets 18+ accounts that allow age-restricted commands in DMs use it.
  dmCommand("nsfw", "Turn on Adult (18+) mode").setNSFW(true),
  dmCommand("settings", "See and change your settings"),
  dmCommand("stats", "Your chat stats"),
  dmCommand("help", "How this bot works"),
  dmCommand("appeal", "Appeal a ban").addStringOption((o) =>
    o.setName("message").setDescription("Why should the ban be lifted?").setMinLength(20).setMaxLength(1500).setRequired(true),
  ),
  dmCommand("deletedata", "Delete your data from the bot"),
];

export const commandJson = commands.map((c) => c.toJSON());
