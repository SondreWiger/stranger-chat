# How to change Stranger Chat

A plain guide to how the pieces fit, where each setting lives, and how to change things safely.

## 1. The four pieces

| Piece | What it does | Where it runs | How it updates |
|---|---|---|---|
| **Code** | Everything below, in one GitHub repo | `github.com/SondreWiger/stranger-chat` | You (or Claude) change it, usually through a pull request |
| **Bot** (`apps/bot`) | Talks to users in Discord DMs, matches and relays chats, runs the safety checks | Wispbyte (free Node.js server) | **Press Restart in Wispbyte** after a change is merged into `main` |
| **Dashboard** (`apps/web`) | The admin website: reports, flags, image review, bans | Vercel | **Automatic**: every merge into `main` redeploys in about 1–2 minutes |
| **Database** (`packages/db`) | Stores users, chats, reports, bans and the image queue | Neon (Postgres, EU) | Changes are "migrations" (see section 6) |

Rule of thumb: **merge into `main` → Vercel updates by itself → restart Wispbyte for the bot.**

## 2. The safe way to make a change

1. **Ask Claude in this project** ("make the queue wait 30 seconds", "change the rules text"). Claude makes a branch, opens a pull request (PR), and tests it.
2. Look at the PR on GitHub. Vercel posts a **Preview** link on it, so you can click through the dashboard change before it goes live.
3. **Merge** the PR (button at the bottom; choose *Create a merge commit*).
4. Vercel deploys the dashboard. **Restart Wispbyte** so the bot picks it up. The first start after a change takes 3–5 minutes on the free plan.
5. Watch the Wispbyte **Console** until you see `[start] starting the bot` and `bot ready`.

### Small text changes by yourself
On GitHub, open a file, click the ✏️ pencil, edit, then choose **"Create a new branch and start a pull request"**. Merge it when the Vercel preview looks right.

## 3. Where settings live

Settings ("environment variables") are kept outside the code, because some of them are secrets.

### Bot settings: the `.env` file in Wispbyte's File Manager (top folder)
Restart Wispbyte after changing any of these.

| Setting | What it does | Default |
|---|---|---|
| `DISCORD_TOKEN` | The bot's password for Discord (Developer Portal → Bot → Reset Token) | required |
| `DISCORD_CLIENT_ID` | The app's ID (Developer Portal → General Information) | required |
| `DATABASE_URL` | Neon connection line. Click **Show password** in Neon before copying! | required |
| `INTEREST_WAIT_SECONDS` | How long people with interests wait for a tag match before going random | 15 |
| `QUEUE_TIMEOUT_MINUTES` | Remove someone from the queue after this long without a match | 10 |
| `CHAT_IDLE_MINUTES` | End a chat after this long with no messages | 15 |
| `MIN_ACCOUNT_AGE_DAYS` | Discord accounts younger than this can't chat (stops throwaway accounts) | 30 |
| `RULES_URL` | Link shown on the rules card, e.g. `https://stranger-chat-indol.vercel.app/rules` | none |
| `SUPPORT_SERVER_URL` | Invite link to your Discord server | none |
| `DASHBOARD_URL` | Dashboard link used in mod alerts | none |
| `MOD_ALERT_WEBHOOK_URL` | Discord webhook in a private mod channel for urgent alerts | none |
| `MOD_ROLE_ID` | Role pinged on child-safety alerts | none |
| `BLOCKED_LINK_DOMAINS` | Extra domains to block, comma separated | none |
| `PHOTODNA_KEY`, `PHOTODNA_ENDPOINT` | Microsoft PhotoDNA for automatic CSAM detection (apply for free) | off |

All of these are also listed in `.env.example` in the repo.

### Dashboard settings: Vercel → Settings → Environment Variables
**Redeploy after changing any of these** (Deployments → ⋯ → Redeploy). Saving alone does nothing.

| Setting | What it does |
|---|---|
| `DATABASE_URL` | Same Neon line as the bot |
| `NEXTAUTH_SECRET` | Random secret that signs logins. Changing it logs everyone out |
| `NEXTAUTH_URL` | `https://stranger-chat-indol.vercel.app` (no slash at the end) |
| `ADMIN_PASSWORD` | Dashboard password (12+ characters). Change it to lock out anyone who knows the old one |
| `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, `ADMIN_DISCORD_IDS`, `MOD_DISCORD_IDS` | Optional Discord login for staff. Leave empty to use only the password |
| `DISCORD_BOT_TOKEN` | Optional: lets the dashboard DM users about appeal decisions |

## 4. Common tasks

| I want to… | Do this |
|---|---|
| Change the dashboard password | Vercel → `ADMIN_PASSWORD` → new value → Redeploy |
| Add a moderator (Discord login) | Add their Discord user ID to `MOD_DISCORD_IDS` in Vercel (comma separated) → Redeploy. Needs the Discord login set up |
| Change how long matching waits | Bot `.env`: `INTEREST_WAIT_SECONDS` → Restart Wispbyte |
| Change the rules text in the bot | Ask Claude, or edit `rulesMessage` in `apps/bot/src/discord/ui.ts`. For a real rule change, also bump `TOS_VERSION` in `apps/bot/src/config.ts` so everyone re-accepts |
| Change the rules / privacy web pages | `apps/web/app/rules/page.tsx` and `apps/web/app/privacy/page.tsx` |
| Change a bot reply or command description | `apps/bot/src/discord/ui.ts` (messages) and `apps/bot/src/discord/commands.ts` (commands). Commands re-register on every bot start |
| Ban or unban someone | Dashboard → Users (search the ID) or Bans |
| Review images | Dashboard → Image review. **Child safety** = permanent ban + Kripos draft. Never download or screenshot such images |
| Handle a child-safety case | Dashboard → Escalations: file the draft with Kripos (kripos@politiet.no, or 112 in an emergency) and NCMEC, then mark it submitted. Also report the message to Discord at dis.gd/report |
| See what the bot is doing | Wispbyte → Console |
| See dashboard errors | Vercel → your project → Logs |
| Rotate a leaked secret | Discord token: Developer Portal → Reset Token → bot `.env` → Restart. Database: Neon → Roles → reset password → update **both** `.env` and Vercel |

## 5. Things to remember

- **Log in to Wispbyte at least every 14 days**, or the free server stops. Put it in your calendar.
- **Wispbyte must use Node 22** (Startup → Docker image). Older versions crash.
- **Restart Wispbyte after merges.** It doesn't pull new code by itself.
- **Every image and video goes into Image review** and is deleted after 7 days. Users are told this in the rules. Keep it that way: if you ever change what is collected, update the rules and privacy pages and bump `TOS_VERSION`.
- **Tests:** there's no automatic CI (GitHub Actions is locked on your account), so Claude runs the tests before opening a PR.

## 6. Database changes

When a change needs a new table or column (like the image review queue), it comes with a **migration**: a file in `packages/db/prisma/migrations/`. The bot applies pending migrations automatically when it starts (`applying database migrations` in the console). If the dashboard needs the new table before the bot restarts, ask Claude to apply it to Neon first, as was done for image review.

Never delete or edit an old migration file. Make a new one instead.

## 7. When something breaks

1. **Bot offline:** Wispbyte Console, scroll to the bottom, read the first red line.
   - `Authentication failed against database` → wrong `DATABASE_URL` password (use **Show password** in Neon).
   - `process.loadEnvFile is not a function` / "needs Node 22" → set the Node 22 image.
   - `An invalid token was provided` → reset the Discord token, update `.env`.
2. **Dashboard says "setup"** → a required Vercel setting is missing. The page lists which one. Add it, then Redeploy.
3. **Dashboard 500 / error** → Vercel → Logs.
4. **Stuck?** Paste the last 20 lines of the console into this project and ask Claude.

## 8. Where things are in the code

```
apps/bot/src/
  config.ts              settings and TOS_VERSION
  discord/commands.ts    slash commands
  discord/ui.ts          every message and button the bot shows
  matching/matcher.ts    who gets matched with whom
  services/chat.ts       the chat relay
  safety/                child-safety checks, link checks, image scanning, image review
  services/retention.ts  how long data is kept (GDPR)
apps/web/app/
  (admin)/               dashboard pages: reports, flags, media, bans, users, escalations, audit
  rules/, privacy/       public pages
packages/db/prisma/
  schema.prisma          database layout
  migrations/            database changes, in order
docs/                    setup.md, safety.md, server.md, wispbyte.md
start.mjs                how the bot starts on Wispbyte
```
