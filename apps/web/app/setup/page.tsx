import { redirect } from "next/navigation";
import { missingEnv, REQUIRED_ENV } from "@/lib/env-check";

export const dynamic = "force-dynamic";

export default function Setup() {
  const missing = missingEnv();
  if (missing.length === 0) redirect("/login");
  return (
    <main className="mx-auto max-w-2xl space-y-4 p-6">
      <h1 className="text-2xl font-semibold">Almost there: the dashboard needs its settings</h1>
      <p className="text-zinc-300">
        Add these in Vercel under <strong>Project → Settings → Environment Variables</strong>, then redeploy
        (Deployments → ⋯ → Redeploy).
      </p>
      <ul className="space-y-2">
        {REQUIRED_ENV.map(([key, help]) => {
          const isMissing = missing.includes(key);
          return (
            <li key={key} className={`rounded-lg border p-3 ${isMissing ? "border-amber-500/50 bg-amber-500/5" : "border-zinc-800"}`}>
              <div className="font-mono text-sm">
                {isMissing ? "✗" : "✓"} {key}
              </div>
              <div className="text-sm text-zinc-400">{help}</div>
            </li>
          );
        })}
      </ul>
      <p className="text-sm text-zinc-400">
        Using Discord login instead of a password? Also add <code>https://&lt;this-site&gt;/api/auth/callback/discord</code> under OAuth2 → Redirects in the Discord Developer Portal. Full steps: <code>docs/setup.md</code>, section 5.
      </p>
    </main>
  );
}
