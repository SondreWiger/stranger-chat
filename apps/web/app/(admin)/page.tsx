import Link from "next/link";
import { db } from "@/lib/db";
import { Card, PageHeader } from "@/components/ui";

const DAY = 86_400_000;

async function chatsPerDay(days: number) {
  const since = new Date(Date.now() - days * DAY);
  const rows = await db().$queryRaw<{ day: Date; n: bigint }[]>`
    SELECT date_trunc('day', "startedAt") AS day, count(*) AS n
    FROM "ChatSession" WHERE "startedAt" >= ${since}
    GROUP BY 1 ORDER BY 1`;
  const map = new Map(rows.map((r) => [r.day.toISOString().slice(0, 10), Number(r.n)]));
  return Array.from({ length: days }, (_, i) => {
    const d = new Date(Date.now() - (days - 1 - i) * DAY).toISOString().slice(0, 10);
    return { day: d, n: map.get(d) ?? 0 };
  });
}

export default async function Overview() {
  const since24 = new Date(Date.now() - DAY);
  const [users, adults, chats24, openReports, urgentReports, openFlags, urgentFlags, activeBans, pendingAppeals, rating, series] =
    await Promise.all([
      db().user.count({ where: { ageConfirmedAt: { not: null } } }),
      db().user.count({ where: { nsfwOptIn: true } }),
      db().chatSession.count({ where: { startedAt: { gte: since24 } } }),
      db().report.count({ where: { status: "OPEN" } }),
      db().report.count({ where: { status: "OPEN", priority: 3 } }),
      db().flag.count({ where: { status: "OPEN" } }),
      db().flag.count({ where: { status: "OPEN", severity: 3 } }),
      db().ban.count({ where: { liftedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] } }),
      db().appeal.count({ where: { status: "PENDING" } }),
      db().rating.aggregate({ _avg: { score: true }, where: { createdAt: { gte: new Date(Date.now() - 7 * DAY) } } }),
      chatsPerDay(14),
    ]);
  const max = Math.max(1, ...series.map((s) => s.n));
  const stat = (label: string, value: React.ReactNode, href?: string, urgent = false) => (
    <Card className={urgent ? "border-red-500/50" : ""}>
      <div className="text-xs uppercase tracking-wide text-zinc-400">{label}</div>
      <div className={`mt-1 text-2xl font-semibold ${urgent ? "text-red-300" : ""}`}>{href ? <Link href={href} className="text-inherit">{value}</Link> : value}</div>
    </Card>
  );
  return (
    <>
      <PageHeader title="Overview" />
      {(urgentReports > 0 || urgentFlags > 0) && (
        <div className="mb-6 rounded-xl border border-red-500/50 bg-red-500/10 p-4 text-sm text-red-200">
          <strong>Child-safety items waiting:</strong> {urgentReports} report(s) and {urgentFlags} flag(s). Handle these first.
        </div>
      )}
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {stat("Open reports", openReports, "/reports", urgentReports > 0)}
        {stat("Open flags", openFlags, "/flags", urgentFlags > 0)}
        {stat("Pending appeals", pendingAppeals, "/appeals")}
        {stat("Active bans", activeBans, "/bans")}
        {stat("Chats, last 24h", chats24)}
        {stat("Onboarded users", users)}
        {stat("Adult mode on", adults)}
        {stat("Avg rating, 7 days", rating._avg.score ? rating._avg.score.toFixed(2) : "–")}
      </div>
      <Card title="Chats per day, last 14 days">
        <div className="flex h-40 items-end gap-1" role="img" aria-label="Chats per day">
          {series.map((s) => (
            <div key={s.day} className="group relative flex-1">
              <div className="rounded-t bg-indigo-500/70 group-hover:bg-indigo-400" style={{ height: `${(s.n / max) * 150}px`, minHeight: s.n ? 2 : 0 }} />
              <div className="pointer-events-none absolute -top-6 left-1/2 hidden -translate-x-1/2 whitespace-nowrap rounded bg-zinc-800 px-1.5 py-0.5 text-xs group-hover:block">
                {s.day.slice(5)}: {s.n}
              </div>
            </div>
          ))}
        </div>
      </Card>
    </>
  );
}
