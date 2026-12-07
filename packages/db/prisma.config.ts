import { config } from "dotenv";
import { defineConfig, env } from "prisma/config";

// Use packages/db/.env if present, otherwise the repo root .env (real env vars always win).
config({ path: [".env", "../../.env"], quiet: true });

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: { url: env("DATABASE_URL") },
});
