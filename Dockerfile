# Bot image. Built and run on the Oracle VM by deploy/docker-compose.yml.
FROM node:22-slim
RUN corepack enable
WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/db/package.json packages/db/
COPY apps/bot/package.json apps/bot/
RUN pnpm install --frozen-lockfile --filter "@stranger-chat/bot..."

COPY packages/db packages/db
COPY apps/bot apps/bot
# prisma.config.ts needs a DATABASE_URL to exist at generate time; the real one comes at runtime.
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build pnpm --filter @stranger-chat/db build \
 && pnpm --filter @stranger-chat/bot build

ENV NODE_ENV=production
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s \
  CMD node -e "fetch('http://localhost:'+(process.env.PORT||8000)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# Apply pending database migrations, then start the bot.
CMD ["sh", "-c", "pnpm --filter @stranger-chat/db migrate:deploy && exec node apps/bot/dist/index.js"]
