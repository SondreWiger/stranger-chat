"use client";
import { signIn } from "next-auth/react";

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
