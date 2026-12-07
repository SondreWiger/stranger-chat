import "server-only";
import { db } from "./db";
import type { Staff } from "./staff";

export async function audit(staff: Staff, action: string, target: string, detail?: string) {
  await db().auditLog.create({ data: { actorId: staff.id, action, target, detail: detail?.slice(0, 1000) } });
}
