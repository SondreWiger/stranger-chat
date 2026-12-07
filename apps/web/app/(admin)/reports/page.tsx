import Link from "next/link";
import { ReportStatus } from "@stranger-chat/db";
import { db } from "@/lib/db";
import { Badge, PageHeader, severityTone, Table, Td, Time, UserLink } from "@/components/ui";

export default async function Reports({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status: raw } = await searchParams;
  const status = raw && raw in ReportStatus ? (raw as ReportStatus) : ReportStatus.OPEN;
  const reports = await db().report.findMany({
    where: { status },
    orderBy: [{ priority: "desc" }, { createdAt: "asc" }],
    take: 200,
  });
  return (
    <>
      <PageHeader title="Reports">
        <div className="flex gap-2 text-sm">
          {Object.values(ReportStatus).map((s) => (
            <Link key={s} href={`/reports?status=${s}`} className={s === status ? "font-semibold text-white" : "text-zinc-400"}>
              {s.toLowerCase()}
            </Link>
          ))}
        </div>
      </PageHeader>
      <Table head={["Priority", "Reason", "Reported user", "Reporter", "When", ""]} empty={reports.length === 0}>
        {reports.map((r) => (
          <tr key={r.id}>
            <Td><Badge tone={severityTone(r.priority)}>{r.priority === 3 ? "child safety" : r.priority === 2 ? "high" : "normal"}</Badge></Td>
            <Td>{r.reason}</Td>
            <Td><UserLink id={r.reportedId} /></Td>
            <Td><UserLink id={r.reporterId} /></Td>
            <Td><Time d={r.createdAt} /></Td>
            <Td><Link href={`/reports/${r.id}`}>Review →</Link></Td>
          </tr>
        ))}
      </Table>
    </>
  );
}
