import type { NextAuthOptions } from "next-auth";
import DiscordProvider from "next-auth/providers/discord";

export type Role = "admin" | "moderator";

const ids = (v?: string) => new Set((v ?? "").split(",").map((s) => s.trim()).filter(Boolean));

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
      return roleOf(account?.providerAccountId) !== null;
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
