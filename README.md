# stranger-chat

An 18+ anonymous stranger-chat Discord bot. Users DM the bot, get matched with a random stranger (optionally by shared interests), and chat 1:1 through the bot's DMs without seeing each other's Discord identity.

Monorepo layout:

| Path | What |
| --- | --- |
| `apps/bot` | The Discord bot (discord.js). Runs as an always-on Docker container. |
| `apps/web` | Admin dashboard (Next.js) deployed on Vercel. |
| `packages/db` | Prisma schema and client shared by the bot and the dashboard (Postgres). |

Everything runs on free tiers. See [docs/setup.md](docs/setup.md) to get it running [docs/safety.md](docs/safety.md) for the safety and privacy design, and [docs/server.md](docs/server.md) for the companion Discord server.

## How a chat works

1. A user DMs the bot and runs `/start`. The first time, they must confirm they are 18+ and accept the rules. Saying they're under 18 bans them.
2. They join the queue. Matching mixes random and interests: people who share `/interests` tags are paired first; after 15 seconds anyone is fair game. Adult mode (`/nsfw`, an age-restricted Discord command) users are only paired with other Adult mode users.
3. Messages, links, images, video and audio are relayed between the two DMs. Typing shows on the other side. Partner media always arrives as a spoiler, and link previews are switched off, so nobody sees an image they didn't choose to open.
4. `/next` skips, `/stop` ends. Both people get a 1–5 rating card and a Report button. Reported pairs, and your last 5 partners, are never matched again.
5. `/stats` shows chats, time, messages and average rating.

No message content is stored during normal chats.

## Going live, in order

1. Merge the PRs in order (phase 1 → 4).
2. [docs/setup.md](docs/setup.md): Discord app, Neon database, Oracle server, auto-deploy, Vercel dashboard.
   - No card for Oracle? Run the bot on Wispbyte instead: [docs/wispbyte.md](docs/wispbyte.md).
3. [docs/server.md](docs/server.md): companion server, mod alerts, AutoMod.
   - Day-to-day changes and settings: [docs/how-to-change.md](docs/how-to-change.md).
4. Test with two accounts of your own: onboarding, matching, a spoilered image, `/report`, and check that the report shows up in the dashboard.
5. Optional but recommended: apply for Microsoft PhotoDNA and set `PHOTODNA_KEY` (see [docs/safety.md](docs/safety.md)).
