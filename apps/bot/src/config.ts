import { z } from "zod";

const schema = z.object({
  DISCORD_TOKEN: z.string().min(1),
  DISCORD_CLIENT_ID: z.string().min(1),
  DATABASE_URL: z.string().url(),
  /** Port for the health endpoint. Koyeb sets PORT; it pings this to keep the free instance awake. */
  PORT: z.coerce.number().default(8000),
  /** Link shown to users for the full rules (e.g. the dashboard's /rules page). */
  RULES_URL: z.string().url().optional(),
  /** Link to the companion server. */
  SUPPORT_SERVER_URL: z.string().url().optional(),
  /** How long someone with interests waits for a tag match before going random. */
  INTEREST_WAIT_SECONDS: z.coerce.number().default(15),
  /** Remove people from the queue after this long without a match. */
  QUEUE_TIMEOUT_MINUTES: z.coerce.number().default(10),
  /** End a chat after this long with no messages from either side. */
  CHAT_IDLE_MINUTES: z.coerce.number().default(15),

  // --- Safety ---
  /** Discord accounts younger than this can't chat (throwaway and ban-evasion accounts). */
  MIN_ACCOUNT_AGE_DAYS: z.coerce.number().default(30),
  /** Discord webhook in the companion server's private mod channel, for urgent alerts. */
  MOD_ALERT_WEBHOOK_URL: z.string().url().optional(),
  /** Role to ping for child-safety alerts. */
  MOD_ROLE_ID: z.string().optional(),
  /** Dashboard link included in alerts. */
  DASHBOARD_URL: z.string().url().optional(),
  /** Extra link domains to block, comma separated. */
  BLOCKED_LINK_DOMAINS: z
    .string()
    .default("")
    .transform((s) => s.split(",").map((d) => d.trim().toLowerCase()).filter(Boolean)),
  // PHOTODNA_KEY / PHOTODNA_ENDPOINT are read by safety/scanner.ts.
});

export type Config = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Invalid configuration:\n${issues}`);
  }
  return parsed.data;
}

/** Bump when the rules change materially; everyone has to accept again. */
/** Bump when the rules change materially: everyone re-accepts before their next chat. v2: image review. */
export const TOS_VERSION = 2;
