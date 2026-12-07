# Setup (all free tiers)

| Piece | Where | Cost |
| --- | --- | --- |
| Bot | Oracle Cloud "Always Free" VM, in Docker | Free (card needed at sign-up for an identity check only) |
| Database | Neon Postgres free tier | Free, no card |
| Admin dashboard | Vercel Hobby (`apps/web`) | Free |
| Deploys | The server pulls `main` every minute and rebuilds on change (or GitHub Actions, if your account has them) | Free |

Why the bot isn't on Vercel: a Discord bot keeps a connection to Discord open all the time. Vercel only runs short requests, so the bot needs a small always-on server.

## 1. Discord application

1. Go to <https://discord.com/developers/applications> and create an application.
2. **Bot** tab: reset and copy the token (`DISCORD_TOKEN`). No privileged intents are needed (message content in DMs to the bot is always delivered).
3. **General Information**: copy the Application ID (`DISCORD_CLIENT_ID`). Say clearly in the description that it is 18+.
4. **Installation**: enable both *User Install* and *Guild Install*.
   - User Install scope: `applications.commands`. This lets people add the bot to their own account and DM it without joining a server.
   - Guild Install scopes: `applications.commands` and `bot`, with no extra permissions. Used for the companion server.

## 2. Database (Neon)

1. Sign up at <https://neon.tech>, create a project in **AWS Europe Central (Frankfurt)** (closest to Norway and keeps data in the EU).
2. Copy the **pooled** connection string. It looks like `postgresql://…-pooler…/neondb?sslmode=require`. That is `DATABASE_URL`.

Migrations run automatically when the bot container starts.

## 3. Oracle Cloud VM

1. Sign up at <https://www.oracle.com/cloud/free/>. Pick **Stockholm** or **Frankfurt** as the home region (you can't change it later).
2. Create a compute instance:
   - Image: **Ubuntu 24.04**.
   - Shape: **VM.Standard.A1.Flex** (Ampere), **1 OCPU and 2 GB memory**. Keeping memory small matters: Oracle may reclaim "idle" free VMs where CPU, network *and* memory all stay under 20% for a week, and on a 2 GB VM the bot plus Docker sit above that memory line.
   - Save the SSH private key it offers you.
   - If it says "out of capacity", try another availability domain or try again later.
3. SSH in: `ssh -i your-key ubuntu@<public-ip>`. No ports other than SSH need to be opened.
4. Install Docker:
   ```sh
   curl -fsSL https://get.docker.com | sudo sh
   sudo usermod -aG docker ubuntu && exit   # log in again afterwards
   ```
5. Give the server read access to the private repo with a deploy key:
   ```sh
   ssh-keygen -t ed25519 -f ~/.ssh/github_deploy -N ""
   cat ~/.ssh/github_deploy.pub   # add on GitHub: repo Settings > Deploy keys (read-only)
   printf "Host github.com\n  IdentityFile ~/.ssh/github_deploy\n" >> ~/.ssh/config
   git clone git@github.com:SondreWiger/stranger-chat.git ~/stranger-chat
   ```
6. Create `~/stranger-chat/.env` from `.env.example` and fill it in.
7. Start it once by hand and register the slash commands:
   ```sh
   cd ~/stranger-chat
   docker compose -f deploy/docker-compose.yml up -d --build
   docker compose -f deploy/docker-compose.yml run --rm bot node apps/bot/dist/register.js
   docker compose -f deploy/docker-compose.yml logs -f bot   # Ctrl+C to leave
   ```
   Re-run the `register.js` line whenever commands change.

## 4. Automatic deploys

Pick one. Both mean: push to `main` and the bot updates itself.

### Option A: the server pulls (recommended, no GitHub Actions needed)

The server checks GitHub every minute and rebuilds when `main` has changed. On the server:

```sh
crontab -e
# add this line, save and quit:
* * * * * flock -n /tmp/stranger-chat-deploy.lock ~/stranger-chat/deploy/autodeploy.sh >> ~/autodeploy.log 2>&1
```

See what it did with `tail ~/autodeploy.log`. Run the tests yourself before merging (`pnpm test`).

### Option B: GitHub Actions pushes

Needs working GitHub Actions on your account. The workflow in `.github/workflows/ci.yml` is manual-only for now; switch its `on:` block as described at the top of the file to run tests on every PR and deploy `main` over SSH.

1. Make a key the GitHub Action will use to log in to the server (run on the server):
   ```sh
   ssh-keygen -t ed25519 -f ~/actions_key -N ""
   cat ~/actions_key.pub >> ~/.ssh/authorized_keys
   cat ~/actions_key        # copy this, then: rm ~/actions_key ~/actions_key.pub
   ```
2. On GitHub: repo **Settings > Secrets and variables > Actions**, add:
   - `SERVER_HOST`: the VM's public IP
   - `SERVER_USER`: `ubuntu`
   - `SERVER_SSH_KEY`: the private key you copied
3. Until the secrets exist, the deploy step is skipped. Don't use both options at once.

## 5. Admin dashboard (Vercel)

The dashboard is in `apps/web`. It's where moderators handle reports, flags, bans, appeals and escalations, and it hosts the public `/rules` and `/privacy` pages.

1. **Vercel project settings → Build and Deployment → Root Directory: `apps/web`.** Leave "Include files outside the root directory" on. `apps/web/vercel.json` sets the install and build commands.
2. **Environment variables** (see `apps/web/.env.example`):
   - `DATABASE_URL`: the same Neon pooled URL as the bot
   - `NEXTAUTH_SECRET`: a random string (`openssl rand -base64 32`)
   - `DISCORD_CLIENT_ID` and `DISCORD_CLIENT_SECRET`: Developer Portal → OAuth2
   - `ADMIN_DISCORD_IDS`: your Discord user id (Discord settings → Advanced → Developer Mode, then right-click your name → Copy User ID). Separate several with commas.
   - `MOD_DISCORD_IDS`: moderators. They can handle reports, flags, bans and appeals, but can't escalate, set legal holds or lift child-safety bans.
   - `DISCORD_BOT_TOKEN` (optional): lets the dashboard DM people the outcome of their appeal.
3. **Discord Developer Portal → OAuth2 → Redirects:** add `https://<your-project>.vercel.app/api/auth/callback/discord`.
4. Redeploy. Sign in at `https://<your-project>.vercel.app`.
5. In the bot's `.env` on the server, set `RULES_URL=https://<your-project>.vercel.app/rules` and `DASHBOARD_URL=https://<your-project>.vercel.app`.

Every push to `main` redeploys the dashboard, and every branch gets a preview URL, so no GitHub Actions are needed.

## Local development

```sh
pnpm install
cp .env.example .env            # point DATABASE_URL at a local or Neon dev database
pnpm db:migrate                 # create tables
pnpm db:build                   # build the shared database client
pnpm bot:register               # register slash commands
pnpm bot:dev                    # run the bot with reload
pnpm web:dev                    # dashboard on http://localhost:3000 (needs apps/web/.env.local)
TEST_DATABASE_URL=postgresql://… pnpm test   # integration tests wipe that database
```
