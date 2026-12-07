# Companion server

The companion server is for support, appeals, announcements and SFW community. **It has no NSFW channels.** Adult content stays in the 1:1 chats, between two adults who both opted in. Keeping the server SFW keeps it within Discord's rules, out of trouble, and safe for anyone who stumbles in.

## What the setup script creates

| | |
| --- | --- |
| Server settings | Verification **High** (verified email, and 10 minutes as a member before talking), explicit media filter for **all members**, notifications for @mentions only |
| Roles | `Admin`, `Moderator` |
| 📌 START HERE | `#welcome` (how to start, with an "Add the bot to your account" button), `#rules`, `#announcements`. All read-only. |
| 🛟 SUPPORT | `#help`, `#appeals` (read-only), `#feedback`. Text only, no uploads or embeds. |
| 💬 COMMUNITY | `#general`. SFW, text only. |
| 🔒 STAFF | `#mod-alerts` (the bot's safety alerts arrive here through a webhook), `#mod-chat`, `#mod-log` (AutoMod hits) |
| AutoMod | Blocks Discord's sexual-content and slur word lists, statements of being a minor, grooming terms, invites, IP-logger links, "add me on snap", mention spam (plus a 1-hour timeout) and spam. Staff are exempt. |

It prints `MOD_ALERT_WEBHOOK_URL`, `MOD_ROLE_ID` and `SUPPORT_SERVER_URL` for the bot's `.env`. Running it again only adds what's missing.

## Steps

1. **Create the server** in Discord ("Create My Own" → "For a club or community").
2. **Invite the bot with Administrator, for setup only.** Open this link, replacing `CLIENT_ID`:
   `https://discord.com/oauth2/authorize?client_id=CLIENT_ID&scope=bot+applications.commands&permissions=8`
3. **Copy the server id.** Turn on Developer Mode (User Settings → Advanced), then right-click the server → Copy Server ID.
4. **Run the setup** on the Oracle server:
   ```sh
   cd ~/stranger-chat
   docker compose -f deploy/docker-compose.yml run --rm -e GUILD_ID=<server id> bot node apps/bot/dist/scripts/setup-server.js
   ```
   Add the three printed values to `~/stranger-chat/.env`, then restart the bot: `docker compose -f deploy/docker-compose.yml up -d`.
5. **Take Administrator away from the bot.** Server Settings → Roles → the bot's role → turn off Administrator. The bot needs no server permissions to work: chats happen in DMs, and alerts use the webhook.
6. **Manual settings** that the API can't set:
   - Server Settings → **Enable Community**. Then under **Onboarding / Rules Screening**, add the rules so members must agree before they can talk.
   - Server Settings → **Safety Setup**:
     - turn on **Require 2FA for moderator actions**
     - turn on **DM spam filter** and **raid protection**
     - set **Security actions** to alert `#mod-log`
   - Give your moderators the `Moderator` role, and add their Discord ids to `MOD_DISCORD_IDS` in Vercel so they can use the dashboard.
   - Move the `Moderator` and `Admin` roles above `@everyone`, and keep the bot's role below `Moderator`.
7. **Try it yourself.** Join with a second account, check that `#rules` screening appears, then DM the bot `/start`.

## If you ever add NSFW channels

Don't, unless you really need them. If you do: mark each one **Age-Restricted** in the channel settings, keep uploads off unless moderators can watch them, and put the 18+ rule in the channel topic. Discord may age-restrict the whole server if it is mainly about sexual content.
