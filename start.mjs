// Start script for panel hosts such as Wispbyte (Pterodactyl "Node.js" servers).
// Set the panel's startup file to `start.mjs`. It:
//   1. loads .env from this folder,
//   2. installs and builds only the bot (not the dashboard),
//   3. applies database migrations and registers the slash commands,
//   4. runs the bot and restarts it if it crashes,
//   5. checks GitHub every few minutes and redeploys itself when `main` changes.
import { execSync, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
process.chdir(root);
const major = Number(process.versions.node.split(".")[0]);
if (major < 22) {
  console.log(`[start] This server runs Node ${process.versions.node}, but the bot needs Node 22 or newer.`);
  console.log("[start] In your host's Startup settings, change the Docker image / Node version to 22, then restart.");
  process.exit(1);
}
if (existsSync(".env")) process.loadEnvFile(".env");

const BRANCH = process.env.DEPLOY_BRANCH || "main";
const UPDATE_MINUTES = Number(process.env.AUTO_UPDATE_MINUTES ?? 2);
const log = (msg) => console.log(`[start] ${new Date().toISOString()} ${msg}`);
const env = { ...process.env, CI: "true", COREPACK_ENABLE_DOWNLOAD_PROMPT: "0" };
const run = (cmd) => execSync(cmd, { stdio: "inherit", env });
const out = (cmd) => execSync(cmd, { env, stdio: ["ignore", "pipe", "ignore"] }).toString().trim();

function pnpmCommand() {
  try { out("pnpm --version"); return "pnpm"; } catch {}
  try { out("corepack pnpm --version"); return "corepack pnpm"; } catch {}
  return "npx --yes pnpm@10.28.0";
}

for (const key of ["DISCORD_TOKEN", "DISCORD_CLIENT_ID", "DATABASE_URL"]) {
  if (!process.env[key]) {
    log(`${key} is missing. Create a .env file next to start.mjs (copy .env.example) and restart.`);
    process.exit(1);
  }
}

const pnpm = pnpmCommand();
log(`using ${pnpm}`);

function build() {
  log("installing the bot's packages");
  run(`${pnpm} install --frozen-lockfile --prod=false --config.confirmModulesPurge=false --filter "@stranger-chat/bot..."`);
  log("building");
  run(`${pnpm} --filter @stranger-chat/db build`);
  run(`${pnpm} --filter @stranger-chat/bot build`);
  log("applying database migrations");
  run(`${pnpm} --filter @stranger-chat/db migrate:deploy`);
  log("registering slash commands");
  try { run("node apps/bot/dist/register.js"); } catch { log("could not register slash commands; the bot still starts"); }
}

let child = null;
let stopping = false;
let restartTimer = null;
let delay = 5;
function startBot() {
  log("starting the bot");
  const startedAt = Date.now();
  child = spawn(process.execPath, ["apps/bot/dist/index.js"], { stdio: "inherit", env: process.env });
  child.on("exit", (code, signal) => {
    child = null;
    if (stopping) return;
    // Back off when it keeps crashing (for example a wrong token), up to 5 minutes.
    delay = Date.now() - startedAt > 60_000 ? 5 : Math.min(delay * 2, 300);
    log(`bot exited (${signal ?? code}); restarting in ${delay}s`);
    restartTimer = setTimeout(startBot, delay * 1000);
  });
}
function stopBot() {
  clearTimeout(restartTimer);
  return new Promise((resolve) => {
    if (!child) return resolve();
    stopping = true;
    child.once("exit", () => { stopping = false; resolve(); });
    child.kill("SIGTERM");
    setTimeout(() => child?.kill("SIGKILL"), 15000);
  });
}

const isGit = existsSync(".git");
let updating = false;
async function checkForUpdate() {
  if (updating) return;
  updating = true;
  try {
    run(`git fetch --quiet origin ${BRANCH}`);
    const head = out("git rev-parse HEAD");
    const remote = out(`git rev-parse origin/${BRANCH}`);
    if (head === remote) return;
    log(`new version ${remote.slice(0, 7)} on ${BRANCH}; updating`);
    await stopBot();
    run(`git reset --hard --quiet origin/${BRANCH}`);
    build();
    startBot();
  } catch (err) {
    log(`update failed: ${err.message}`);
    if (!child) startBot();
  } finally {
    updating = false;
  }
}

for (const sig of ["SIGTERM", "SIGINT"]) {
  process.on(sig, async () => { await stopBot(); process.exit(0); });
}

build();
startBot();
if (isGit && UPDATE_MINUTES > 0) {
  log(`checking GitHub for updates every ${UPDATE_MINUTES} min`);
  setInterval(checkForUpdate, UPDATE_MINUTES * 60_000);
} else if (!isGit) {
  log("not a git checkout, so automatic updates are off");
}
