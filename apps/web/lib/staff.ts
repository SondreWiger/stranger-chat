import "server-only";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions, roleOf, type Role } from "./auth";
import { missingEnv } from "./env-check";

export interface Staff {
  id: string;
  name: string;
  role: Role;
}

/** Use at the top of every admin page and server action. Roles are re-checked on every call. */
export async function requireStaff(need: Role = "moderator"): Promise<Staff> {
  if (missingEnv().length > 0) redirect("/setup");
  const session = (await getServerSession(authOptions)) as { discordId?: string; user?: { name?: string | null } } | null;
  const role = roleOf(session?.discordId);
  if (!session?.discordId || !role) redirect("/login");
  if (need === "admin" && role !== "admin") throw new Error("Admins only");
  return { id: session.discordId, name: session.user?.name ?? session.discordId, role };
}
