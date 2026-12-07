import { config } from "dotenv";
import { defineConfig } from "prisma/config";

// Use packages/db/.env if present, otherwise the repo root .env (real env vars always win).
config({ path: [".env", "../../.env"], quiet: true });

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  // `prisma generate` doesn't connect, so builds (e.g. Vercel before env vars are set) work
  // without a real URL. Migrations need the real one and fail clearly without it.
  datasource: { url: process.env.DATABASE_URL ?? "postgresql://missing-DATABASE_URL@localhost:5432/unset" },
});
