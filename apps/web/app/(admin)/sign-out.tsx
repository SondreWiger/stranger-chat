"use client";
import { signOut } from "next-auth/react";

export function SignOut() {
  return (
    <button onClick={() => signOut({ callbackUrl: "/login" })} className="text-zinc-400 hover:text-white">
      Sign out
    </button>
  );
}
