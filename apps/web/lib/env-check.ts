/** Env vars the dashboard can't work without. Shown on /setup so a fresh deploy explains itself. */
export const REQUIRED_ENV = [
  ["DATABASE_URL", "The same Neon pooled connection string the bot uses"],
  ["NEXTAUTH_SECRET", "Any long random string, e.g. from `openssl rand -base64 32`"],
  ["ADMIN_PASSWORD", "A password of at least 12 characters for logging in. (Or skip it and set up Discord login: DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET and ADMIN_DISCORD_IDS.)"],
] as const;

export const discordLoginEnabled = () =>
  Boolean(process.env.DISCORD_CLIENT_ID && process.env.DISCORD_CLIENT_SECRET && process.env.ADMIN_DISCORD_IDS);
export const passwordLoginEnabled = () => (process.env.ADMIN_PASSWORD ?? "").length >= 12;

export function missingEnv(): string[] {
  const missing: string[] = REQUIRED_ENV.filter(([k]) => k !== "ADMIN_PASSWORD" && !process.env[k]).map(([k]) => k);
  if (!passwordLoginEnabled() && !discordLoginEnabled()) missing.push("ADMIN_PASSWORD");
  return missing;
}
