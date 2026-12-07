import { db } from "@/lib/db";
import { Badge, PageHeader, Table, Td, Time, UserLink } from "@/components/ui";

export default async function Bans() {
  const bans = await db().ban.findMany({
    where: { liftedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
    orderBy: { createdAt: "desc" },
    take: 300,
  });
  return (
    <>
      <PageHeader title={`Active bans (${bans.length})`} />
      <Table head={["User", "Reason", "Since", "Until", "By", "Note"]} empty={bans.length === 0}>
        {bans.map((b) => (
          <tr key={b.id}>
            <Td><UserLink id={b.userId} /></Td>
            <Td><Badge tone={b.reason === "MINOR" || b.reason === "CSAM" ? "red" : "amber"}>{b.reason}</Badge></Td>
            <Td><Time d={b.createdAt} /></Td>
            <Td>{b.expiresAt ? <Time d={b.expiresAt} /> : "permanent"}</Td>
            <Td className="font-mono text-xs">{b.createdById}</Td>
            <Td className="max-w-sm truncate text-zinc-400">{b.note}</Td>
          </tr>
        ))}
      </Table>
    </>
  );
}
