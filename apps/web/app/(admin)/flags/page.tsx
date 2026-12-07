import Link from "next/link";
import { FlagStatus } from "@stranger-chat/db";
import { db } from "@/lib/db";
import { Badge, PageHeader, severityTone, Table, Td, Time, UserLink } from "@/components/ui";

export default async function Flags({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status: raw } = await searchParams;
  const status = raw && raw in FlagStatus ? (raw as FlagStatus) : FlagStatus.OPEN;
  const flags = await db().flag.findMany({ where: { status }, orderBy: [{ severity: "desc" }, { createdAt: "asc" }], take: 200 });
  return (
    <>
      <PageHeader title="Flags">
        <div className="flex gap-2 text-sm">
          {Object.values(FlagStatus).map((s) => (
            <Link key={s} href={`/flags?status=${s}`} className={s === status ? "font-semibold text-white" : "text-zinc-400"}>{s.toLowerCase()}</Link>
          ))}
        </div>
      </PageHeader>
      <p className="mb-4 text-sm text-zinc-400">Things the bot noticed automatically. Severity 3 is child safety, so review those first.</p>
      <Table head={["Severity", "Kind", "User", "Detail", "When", ""]} empty={flags.length === 0}>
        {flags.map((f) => (
          <tr key={f.id}>
            <Td><Badge tone={severityTone(f.severity)}>{f.severity}</Badge></Td>
            <Td>{f.kind}</Td>
            <Td><UserLink id={f.userId} /></Td>
            <Td className="max-w-md truncate text-zinc-300">{f.detail}</Td>
            <Td><Time d={f.createdAt} /></Td>
            <Td><Link href={`/flags/${f.id}`}>Review →</Link></Td>
          </tr>
        ))}
      </Table>
    </>
  );
}
