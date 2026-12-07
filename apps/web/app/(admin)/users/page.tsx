import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { btn, inputCls, PageHeader, Table, Td, Time, UserLink } from "@/components/ui";

export default async function Users({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  if (q && /^\d{15,21}$/.test(q.trim())) redirect(`/users/${q.trim()}`);
  const recent = await db().user.findMany({ orderBy: { lastSeenAt: "desc" }, take: 50 });
  return (
    <>
      <PageHeader title="Users" />
      <form className="mb-6 flex max-w-md gap-2">
        <input name="q" placeholder="Discord user id" className={inputCls} defaultValue={q} />
        <button className={btn.primary}>Open</button>
      </form>
      <h2 className="mb-2 text-sm font-semibold text-zinc-400">Recently active</h2>
      <Table head={["User", "Adult mode", "Interests", "Last seen"]} empty={recent.length === 0}>
        {recent.map((u) => (
          <tr key={u.id}>
            <Td><UserLink id={u.id} /></Td>
            <Td>{u.nsfwLocked ? "locked" : u.nsfwOptIn ? "on" : "off"}</Td>
            <Td className="text-zinc-400">{u.interests.join(", ")}</Td>
            <Td><Time d={u.lastSeenAt} /></Td>
          </tr>
        ))}
      </Table>
    </>
  );
}
