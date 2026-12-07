# stranger-chat

An 18+ anonymous stranger-chat Discord bot. Users DM the bot, get matched with a random stranger (optionally by shared interests), and chat 1:1 through the bot's DMs without seeing each other's Discord identity.

Monorepo layout:

| Path | What |
| --- | --- |
| `apps/bot` | The Discord bot (discord.js). Runs as an always-on Docker container. |
| `apps/web` | Admin dashboard (Next.js) deployed on Vercel. |
| `packages/db` | Prisma schema and client shared by the bot and the dashboard (Postgres). |

Everything is designed to run on free tiers. See `docs/` for setup and the safety design.
