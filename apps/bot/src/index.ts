import { Client, Events, GatewayIntentBits, Partials } from "discord.js";
import { createPrismaClient } from "@stranger-chat/db";
import { loadConfig } from "./config.js";
import { createInteractionHandler } from "./discord/interactions.js";
import { createMessageHandler, createTypingHandler } from "./discord/messages.js";
import { Transport } from "./discord/transport.js";
import { COLORS, notice } from "./discord/ui.js";
import { startHealthServer } from "./health.js";
import { errInfo, log } from "./log.js";
import { SafetyActions, WebhookAlerts } from "./safety/actions.js";
import { ChildSafetyCheck, EvidenceRecorder, ImageScanCheck, LinkCheck, RateLimitCheck } from "./safety/checks.js";
import { accountCreatedAt, RateLimiter } from "./safety/detectors.js";
import { EvidenceBuffer } from "./safety/evidence.js";
import { MediaReviewRecorder } from "./safety/media.js";
import { SafetyPipeline } from "./safety/pipeline.js";
import { createScanner } from "./safety/scanner.js";
import { ChatService } from "./services/chat.js";
import { FeedbackService } from "./services/feedback.js";
import { runRetention } from "./services/retention.js";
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
const evidence = new EvidenceBuffer(db);
const safety = new SafetyPipeline();
const chat = new ChatService(db, transport, cfg, safety, (id) => users.blockedIds(id));
const alerts = new WebhookAlerts(cfg.MOD_ALERT_WEBHOOK_URL, cfg.DASHBOARD_URL);
const actions = new SafetyActions(db, users, chat, transport, evidence, alerts, cfg.MOD_ROLE_ID);

// Order matters: record first (so blocked messages are still evidence), then cheap checks, then network calls.
safety.add(new EvidenceRecorder(evidence));
safety.add(new RateLimitCheck(transport, actions, evidence));
safety.add(new ChildSafetyCheck(actions, evidence));
safety.add(new LinkCheck(transport, actions, evidence, cfg.BLOCKED_LINK_DOMAINS));
safety.add(new ImageScanCheck(createScanner(), transport, actions, evidence));
// Runs after a successful relay: queues images and videos for moderator review.
safety.add(new MediaReviewRecorder(db));

const queueJoins = new RateLimiter(15, 10 * 60_000);
async function canQueue(userId: string) {
  const ageDays = (Date.now() - accountCreatedAt(userId).getTime()) / 86_400_000;
  if (ageDays < cfg.MIN_ACCOUNT_AGE_DAYS) {
    return notice(
      "Your Discord account is too new",
      `Accounts must be at least ${cfg.MIN_ACCOUNT_AGE_DAYS} days old to chat with strangers. This helps keep out spam and ban evaders.`,
      COLORS.warn,
    );
  }
  if (!queueJoins.take(userId)) {
    return notice("Slow down", "You've started a lot of chats in a short time. Take a short break and try again in a few minutes.", COLORS.warn);
  }
  return null;
}

client.on(
  Events.InteractionCreate,
  createInteractionHandler({ cfg, db, users, chat, feedback, canQueue, onReport: (e) => actions.onReport(e) }),
);
client.on(Events.MessageCreate, createMessageHandler(chat));
client.on(Events.TypingStart, createTypingHandler(chat));

const timers: NodeJS.Timeout[] = [];
const every = (ms: number, name: string, fn: () => Promise<unknown>) =>
  timers.push(setInterval(() => void fn().catch((err) => log.error(`${name} failed`, errInfo(err))), ms));

client.once(Events.ClientReady, async (c) => {
  log.info("bot ready", { tag: c.user.tag });
  await chat.recoverAfterRestart().catch((err) => log.error("recover failed", errInfo(err)));
  every(2_000, "tick", () => chat.tick());
  every(30_000, "sweep", async () => {
    await chat.sweep();
    evidence.sweep();
    queueJoins.prune();
  });
  // Bans made in the dashboard: end the banned person's chat or queue spot within a few seconds.
  let lastBanCheck = new Date();
  every(10_000, "ban sync", async () => {
    const since = lastBanCheck;
    lastBanCheck = new Date();
    const fresh = await db.ban.findMany({ where: { createdAt: { gte: since }, liftedAt: null }, select: { userId: true } });
    for (const b of fresh) await chat.removeUser(b.userId);
  });
  every(6 * 60 * 60_000, "retention", () => runRetention(db));
  void runRetention(db).catch((err) => log.error("retention failed", errInfo(err)));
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
