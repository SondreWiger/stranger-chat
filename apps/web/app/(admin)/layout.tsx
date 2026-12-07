import Link from "next/link";
import { db } from "@/lib/db";
import { requireStaff } from "@/lib/staff";
import { SignOut } from "./sign-out";

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const staff = await requireStaff();
  const [reports, urgentReports, flags, urgentFlags, appeals, media] = await Promise.all([
    db().report.count({ where: { status: "OPEN" } }),
    db().report.count({ where: { status: "OPEN", priority: 3 } }),
    db().flag.count({ where: { status: "OPEN" } }),
    db().flag.count({ where: { status: "OPEN", severity: 3 } }),
    db().appeal.count({ where: { status: "PENDING" } }),
    db().mediaItem.count({ where: { status: "PENDING" } }),
  ]);
  const nav: [string, string, number?, boolean?][] = [
    ["/", "Overview"],
    ["/reports", "Reports", reports, urgentReports > 0],
    ["/flags", "Flags", flags, urgentFlags > 0],
    ["/media", "Image review", media],
    ["/appeals", "Appeals", appeals],
    ["/bans", "Bans"],
    ["/users", "Users"],
    ...(staff.role === "admin" ? ([["/escalations", "Escalations"]] as [string, string][]) : []),
    ["/audit", "Audit log"],
  ];
  return (
    <div className="flex min-h-screen">
      <aside className="w-56 shrink-0 border-r border-zinc-800 bg-zinc-900/50 p-4">
        <div className="mb-6 font-semibold">Stranger Chat</div>
        <nav className="space-y-1">
          {nav.map(([href, label, count, urgent]) => (
            <Link key={href} href={href} className="flex items-center justify-between rounded-md px-2 py-1.5 text-sm text-zinc-300 hover:bg-zinc-800 hover:text-white">
              {label}
              {!!count && (
                <span className={`rounded-full px-2 text-xs ${urgent ? "bg-red-600 text-white" : "bg-zinc-700 text-zinc-200"}`}>{count}</span>
              )}
            </Link>
          ))}
        </nav>
        <div className="mt-8 border-t border-zinc-800 pt-4 text-xs text-zinc-500">
          <div className="truncate">{staff.name}</div>
          <div className="mb-2">{staff.role}</div>
          <SignOut />
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-6">{children}</main>
    </div>
  );
}
