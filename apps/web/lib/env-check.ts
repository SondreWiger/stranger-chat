/** Env vars the dashboard can't work without. Shown on /setup so a fresh deploy explains itself. */
export const REQUIRED_ENV = [
  ["DATABASE_URL", "The same Neon pooled connection string the bot uses"],
  ["NEXTAUTH_SECRET", "Any long random string, e.g. from `openssl rand -base64 32`"],
  ["DISCORD_CLIENT_ID", "Discord Developer Portal → your app → OAuth2 → Client ID"],
  ["DISCORD_CLIENT_SECRET", "Discord Developer Portal → your app → OAuth2 → Client Secret"],
  ["ADMIN_DISCORD_IDS", "Your Discord user id (Developer Mode → right-click yourself → Copy User ID)"],
] as const;

export function missingEnv(): string[] {
  return REQUIRED_ENV.filter(([k]) => !process.env[k]).map(([k]) => k);
}
