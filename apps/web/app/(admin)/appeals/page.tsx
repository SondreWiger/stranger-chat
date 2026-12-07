import { decideAppeal } from "../actions";
import { Badge, btn, Card, inputCls, PageHeader, Time, UserLink } from "@/components/ui";
import { db } from "@/lib/db";

export default async function Appeals() {
  const appeals = await db().appeal.findMany({ where: { status: "PENDING" }, orderBy: { createdAt: "asc" } });
  const bans = await db().ban.findMany({ where: { id: { in: appeals.map((a) => a.banId) } } });
  const banById = new Map(bans.map((b) => [b.id, b]));
  return (
    <>
      <PageHeader title={`Appeals (${appeals.length})`} />
      {appeals.length === 0 && <p className="text-zinc-500">No pending appeals.</p>}
      <div className="space-y-4">
        {appeals.map((a) => {
          const ban = banById.get(a.banId);
          return (
            <Card key={a.id}>
              <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
                <UserLink id={a.userId} />
                {ban && <Badge tone="red">{ban.reason}</Badge>}
                {ban?.note && <span className="text-zinc-400">{ban.note}</span>}
                <Time d={a.createdAt} />
              </div>
              <p className="mb-3 whitespace-pre-wrap rounded-md bg-zinc-800/60 p-3 text-sm">{a.text}</p>
              <form action={decideAppeal} className="flex flex-wrap items-end gap-2">
                <input type="hidden" name="id" value={a.id} />
                <input name="response" className={`${inputCls} max-w-md`} placeholder="Message to the user (optional)" />
                <button name="decision" value="accept" className={btn.primary}>Accept and lift ban</button>
                <button name="decision" value="deny" className={btn.ghost}>Deny</button>
              </form>
              {(ban?.reason === "MINOR" || ban?.reason === "CSAM") && (
                <p className="mt-2 text-xs text-zinc-500">Child-safety ban: only an admin can accept this. Accept only with strong evidence that the person is an adult and the ban was a mistake.</p>
              )}
            </Card>
          );
        })}
      </div>
    </>
  );
}
