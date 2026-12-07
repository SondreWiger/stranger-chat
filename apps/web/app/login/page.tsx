import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions, roleOf } from "@/lib/auth";
import { discordLoginEnabled, missingEnv, passwordLoginEnabled } from "@/lib/env-check";
import { PasswordForm, SignInButton } from "./sign-in";

export const dynamic = "force-dynamic";

export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (missingEnv().length > 0) redirect("/setup");
  const session = (await getServerSession(authOptions)) as { discordId?: string } | null;
  if (roleOf(session?.discordId)) redirect("/");
  const { error } = await searchParams;
  return (
    <main className="grid min-h-screen place-items-center p-6">
      <div className="w-full max-w-sm rounded-2xl border border-zinc-800 bg-zinc-900 p-8 text-center">
        <h1 className="mb-1 text-xl font-semibold">Stranger Chat · Staff</h1>
        <p className="mb-6 text-sm text-zinc-400">Moderators and admins only.</p>
        {error && <p className="mb-4 rounded-md bg-red-500/10 p-2 text-sm text-red-300">{errorText(error)}</p>}
        <div className="space-y-4">
          {passwordLoginEnabled() && <PasswordForm />}
          {discordLoginEnabled() && <SignInButton />}
        </div>
      </div>
    </main>
  );
}

function errorText(code: string): string {
  switch (code) {
    case "AccessDenied":
      return "That Discord account isn't on the staff list. Put your Discord user ID in ADMIN_DISCORD_IDS and redeploy.";
    case "OAuthCallback":
    case "OAuthSignin":
      return `Discord login failed (${code}). Check DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET and NEXTAUTH_URL in Vercel, then redeploy.`;
    case "Configuration":
      return "The server is missing a setting (Configuration). Check NEXTAUTH_SECRET and NEXTAUTH_URL in Vercel.";
    default:
      return `Login failed (${code}). Try again.`;
  }
}
