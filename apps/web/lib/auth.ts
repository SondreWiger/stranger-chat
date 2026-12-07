import type { NextAuthOptions } from "next-auth";
import DiscordProvider from "next-auth/providers/discord";

export type Role = "admin" | "moderator";

// Tolerant of spaces, quotes and newlines pasted into the Vercel field.
const ids = (v?: string) =>
  new Set((v ?? "").split(/[\s,;]+/).map((s) => s.replace(/["'<>@]/g, "")).filter(Boolean));

/** Staff are listed by Discord id in env vars. Admins can also escalate and set legal holds. */
export function roleOf(discordId: string | undefined | null): Role | null {
  if (!discordId) return null;
  if (ids(process.env.ADMIN_DISCORD_IDS).has(discordId)) return "admin";
  if (ids(process.env.MOD_DISCORD_IDS).has(discordId)) return "moderator";
  return null;
}

export const authOptions: NextAuthOptions = {
  providers: [
    DiscordProvider({
      clientId: process.env.DISCORD_CLIENT_ID ?? "",
      clientSecret: process.env.DISCORD_CLIENT_SECRET ?? "",
      authorization: { params: { scope: "identify" } },
    }),
  ],
  session: { strategy: "jwt", maxAge: 12 * 60 * 60 },
  pages: { signIn: "/login", error: "/login" },
  callbacks: {
    // Only listed staff can sign in at all.
    async signIn({ account }) {
      const ok = roleOf(account?.providerAccountId) !== null;
      // Shows up in Vercel's logs, so a wrong ADMIN_DISCORD_IDS is easy to spot.
      if (!ok) console.warn(`Login refused for Discord ID ${account?.providerAccountId ?? "unknown"} (not in ADMIN_DISCORD_IDS / MOD_DISCORD_IDS)`);
      return ok;
    },
    async jwt({ token, account }) {
      if (account?.providerAccountId) token.discordId = account.providerAccountId;
      return token;
    },
    async session({ session, token }) {
      const discordId = token.discordId as string | undefined;
      return { ...session, discordId, role: roleOf(discordId) };
    },
  },
};
