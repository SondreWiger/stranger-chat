# Running the bot on Wispbyte (free, no card)

Wispbyte's free plan runs a Node.js server around the clock. The catch: **log in to
Wispbyte at least every 14 days** or the server is stopped. Put a reminder in your calendar.

`start.mjs` in the repo root does everything on the server: installs only the bot's
packages, builds, applies database migrations, registers the slash commands, runs the bot,
restarts it if it crashes, and checks GitHub every 2 minutes so a merge to `main` redeploys
it by itself.

## 1. Create the server
New server → **Node.js** → any name. Don't add a database there; ours is on Neon.
In **Startup**, set the Docker image / Node version to **22**. The default may be older, and the bot needs 22 or newer.
In **Startup**, set the Docker image / Node version to **22** (the default may be older, and the bot needs 22+).

## 2. Get the code onto it
The repo is private, so the server needs a read-only GitHub token:

1. GitHub → Settings → Developer settings → **Fine-grained tokens** → Generate new token.
2. Repository access: **Only select repositories** → `stranger-chat`.
3. Permissions: **Contents: Read-only**. Nothing else. Copy the token.
4. In the Wispbyte server's settings (Startup / Git), set:
   - Git repo address: `https://github.com/SondreWiger/stranger-chat.git`
   - Branch: `main`
   - Username: your GitHub username, access token: the token from step 3
   - Startup / main file: `start.mjs`

   Then reinstall the server so it clones the repo.

If the panel has no git fields, open its console/terminal and run:
`git clone https://<username>:<token>@github.com/SondreWiger/stranger-chat.git .`

## 3. Add the settings
In the file manager, create a file called `.env` in the top folder (next to `start.mjs`).
Copy `.env.example` and fill it in. At minimum:

```
DISCORD_TOKEN=...
DISCORD_CLIENT_ID=...
DATABASE_URL=...        # the same Neon address you put in Vercel
```

Optional: `AUTO_UPDATE_MINUTES` (default 2, `0` turns auto-updates off).

## 4. Start it
Press **Start**. The first start takes a few minutes (installing and building). The console
shows `[start] starting the bot` and then the bot's own log. If a setting is missing it says
which one.
