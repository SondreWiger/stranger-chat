import type { NextAuthOptions } from "next-auth";
import { createHash, timingSafeEqual } from "node:crypto";
import CredentialsProvider from "next-auth/providers/credentials";
import DiscordProvider from "next-auth/providers/discord";
import { discordLoginEnabled, passwordLoginEnabled } from "./env-check";

/** Staff id used for whoever logs in with ADMIN_PASSWORD (shows as the actor in the audit log). */
export const PASSWORD_ADMIN_ID = "password-admin";

function passwordMatches(given: unknown): boolean {
  if (!passwordLoginEnabled() || typeof given !== "string") return false;
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(process.env.ADMIN_PASSWORD!).digest();
  return timingSafeEqual(a, b);
}

export type Role = "admin" | "moderator";

// Tolerant of spaces, quotes and newlines pasted into the Vercel field.
const ids = (v?: string) =>
  new Set((v ?? "").split(/[\s,;]+/).map((s) => s.replace(/["'<>@]/g, "")).filter(Boolean));

/** Staff are listed by Discord id in env vars. Admins can also escalate and set legal holds. */
export function roleOf(discordId: string | undefined | null): Role | null {
  if (!discordId) return null;
  if (discordId === PASSWORD_ADMIN_ID) return passwordLoginEnabled() ? "admin" : null;
  if (ids(process.env.ADMIN_DISCORD_IDS).has(discordId)) return "admin";
  if (ids(process.env.MOD_DISCORD_IDS).has(discordId)) return "moderator";
  return null;
}

export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      id: "password",
      name: "Password",
      credentials: { password: { label: "Password", type: "password" } },
      async authorize(credentials) {
        if (!passwordMatches(credentials?.password)) {
          // Slow down guessing.
          await new Promise((r) => setTimeout(r, 1500));
          return null;
        }
        return { id: PASSWORD_ADMIN_ID, name: "Admin" };
      },
    }),
    ...(discordLoginEnabled()
      ? [
          DiscordProvider({
            clientId: process.env.DISCORD_CLIENT_ID ?? "",
            clientSecret: process.env.DISCORD_CLIENT_SECRET ?? "",
            authorization: { params: { scope: "identify" } },
          }),
        ]
      : []),
  ],
  session: { strategy: "jwt", maxAge: 12 * 60 * 60 },
  pages: { signIn: "/login", error: "/login" },
  callbacks: {
    // Only listed staff can sign in at all.
    async signIn({ account, user }) {
      if (account?.provider === "password") return user?.id === PASSWORD_ADMIN_ID;
      const ok = roleOf(account?.providerAccountId) !== null;
      // Shows up in Vercel's logs, so a wrong ADMIN_DISCORD_IDS is easy to spot.
      if (!ok) console.warn(`Login refused for Discord ID ${account?.providerAccountId ?? "unknown"} (not in ADMIN_DISCORD_IDS / MOD_DISCORD_IDS)`);
      return ok;
    },
    async jwt({ token, account }) {
      if (account?.provider === "password") token.discordId = PASSWORD_ADMIN_ID;
      else if (account?.providerAccountId) token.discordId = account.providerAccountId;
      return token;
    },
    async session({ session, token }) {
      const discordId = token.discordId as string | undefined;
      return { ...session, discordId, role: roleOf(discordId) };
    },
  },
};
