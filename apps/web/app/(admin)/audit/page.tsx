import { db } from "@/lib/db";
import { PageHeader, Table, Td, Time } from "@/components/ui";

export default async function Audit() {
  const rows = await db().auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 300 });
  return (
    <>
      <PageHeader title="Audit log" />
      <Table head={["When", "Staff", "Action", "Target", "Detail"]} empty={rows.length === 0}>
        {rows.map((r) => (
          <tr key={r.id}>
            <Td><Time d={r.createdAt} /></Td>
            <Td className="font-mono text-xs">{r.actorId}</Td>
            <Td>{r.action}</Td>
            <Td className="font-mono text-xs">{r.target}</Td>
            <Td className="max-w-md text-zinc-400">{r.detail}</Td>
          </tr>
        ))}
      </Table>
    </>
  );
}
