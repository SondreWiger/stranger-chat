"use client";
import { signIn } from "next-auth/react";
import { useState } from "react";

export function SignInButton() {
  return (
    <button
      onClick={() => signIn("discord", { callbackUrl: "/" })}
      className="w-full rounded-md bg-[#5865F2] px-4 py-2 font-medium text-white hover:opacity-90"
    >
      Sign in with Discord
    </button>
  );
}

export function PasswordForm() {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState(false);
  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setWrong(false);
        const res = await signIn("password", { password, redirect: false, callbackUrl: "/" });
        setBusy(false);
        if (res?.ok && !res.error) window.location.href = "/";
        else setWrong(true);
      }}
    >
      <input
        type="password"
        autoComplete="current-password"
        placeholder="Admin password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        className="w-full rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2"
      />
      {wrong && <p className="text-sm text-red-300">Wrong password.</p>}
      <button disabled={busy || !password} className="w-full rounded-md bg-zinc-100 px-4 py-2 font-medium text-zinc-900 disabled:opacity-50">
        {busy ? "Checking…" : "Log in"}
      </button>
    </form>
  );
}
