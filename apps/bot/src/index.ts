import { Client, Events, GatewayIntentBits, Partials } from "discord.js";
import { createPrismaClient } from "@stranger-chat/db";
import { loadConfig } from "./config.js";
import { createInteractionHandler } from "./discord/interactions.js";
import { createMessageHandler, createTypingHandler } from "./discord/messages.js";
import { Transport } from "./discord/transport.js";
import { startHealthServer } from "./health.js";
import { errInfo, log } from "./log.js";
import { SafetyPipeline } from "./safety/pipeline.js";
import { ChatService } from "./services/chat.js";
import { FeedbackService } from "./services/feedback.js";
import { UserService } from "./services/users.js";

const cfg = loadConfig();
const db = createPrismaClient(cfg.DATABASE_URL);

const client = new Client({
  // DMs only. Message content in DMs to the bot doesn't need the privileged intent.
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.DirectMessages, GatewayIntentBits.DirectMessageTyping],
  partials: [Partials.Channel, Partials.Message, Partials.User],
});

const transport = new Transport(client);
const users = new UserService(db);
const feedback = new FeedbackService(db);
const safety = new SafetyPipeline();
const chat = new ChatService(db, transport, cfg, safety, (id) => users.blockedIds(id));

client.on(Events.InteractionCreate, createInteractionHandler({ cfg, db, users, chat, feedback }));
client.on(Events.MessageCreate, createMessageHandler(chat));
client.on(Events.TypingStart, createTypingHandler(chat));

const timers: NodeJS.Timeout[] = [];
client.once(Events.ClientReady, async (c) => {
  log.info("bot ready", { tag: c.user.tag });
  await chat.recoverAfterRestart().catch((err) => log.error("recover failed", errInfo(err)));
  timers.push(setInterval(() => void chat.tick().catch((err) => log.error("tick failed", errInfo(err))), 2_000));
  timers.push(setInterval(() => void chat.sweep().catch((err) => log.error("sweep failed", errInfo(err))), 30_000));
});

const health = startHealthServer(cfg.PORT, () => ({ ready: client.isReady(), ...chat.stats }));

let stopping = false;
async function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  log.info("shutting down", { signal });
  timers.forEach(clearInterval);
  await chat.shutdown().catch((err) => log.error("shutdown failed", errInfo(err)));
  await client.destroy();
  await db.$disconnect();
  health.close();
  process.exit(0);
}
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("unhandledRejection", (err) => log.error("unhandled rejection", errInfo(err)));

await client.login(cfg.DISCORD_TOKEN);
