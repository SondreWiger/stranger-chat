import Link from "next/link";
import { banUser, createEscalation, liftBan, setNsfwLock } from "../../actions";
import { BanFields } from "@/components/ban-fields";
import { Badge, btn, Card, inputCls, PageHeader, severityTone, Table, Td, Time } from "@/components/ui";
import { db } from "@/lib/db";
import { requireStaff } from "@/lib/staff";

function accountCreated(id: string) {
  try {
    return new Date(Number((BigInt(id) >> 22n) + 1420070400000n));
  } catch {
    return null;
  }
}

export default async function UserPage({ params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaff();
  const { id } = await params;
  const [u, bans, against, filed, flags, rating, sessions, escalations] = await Promise.all([
    db().user.findUnique({ where: { id } }),
    db().ban.findMany({ where: { userId: id }, orderBy: { createdAt: "desc" } }),
    db().report.findMany({ where: { reportedId: id }, orderBy: { createdAt: "desc" }, take: 50 }),
    db().report.count({ where: { reporterId: id } }),
    db().flag.findMany({ where: { userId: id }, orderBy: { createdAt: "desc" }, take: 50 }),
    db().rating.aggregate({ where: { rateeId: id }, _avg: { score: true }, _count: true }),
    db().chatSession.count({ where: { OR: [{ userAId: id }, { userBId: id }] } }),
    db().escalation.findMany({ where: { userId: id } }),
  ]);
  const now = new Date();
  const active = bans.find((b) => !b.liftedAt && (!b.expiresAt || b.expiresAt > now));
  const latestSessionWithEvidence = await db().evidence.findFirst({
    where: { sessionId: { in: [...against.map((r) => r.sessionId), ...flags.map((f) => f.sessionId)].filter((s): s is string => !!s) } },
    orderBy: { createdAt: "desc" },
  });

  return (
    <>
      <PageHeader title="User">
        <span className="font-mono text-sm text-zinc-400">{id}</span>
      </PageHeader>
      {!u && <p className="mb-4 text-sm text-zinc-400">This user has no data stored (never used the bot, or it was deleted).</p>}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card title="Profile">
            <dl className="grid grid-cols-[10rem_1fr] gap-y-1 text-sm">
              <dt className="text-zinc-400">Status</dt><dd>{active ? <Badge tone="red">banned · {active.reason}</Badge> : <Badge tone="green">active</Badge>}</dd>
              <dt className="text-zinc-400">Discord account made</dt><dd><Time d={accountCreated(id)} /></dd>
              <dt className="text-zinc-400">First seen / last seen</dt><dd><Time d={u?.createdAt} /> / <Time d={u?.lastSeenAt} /></dd>
              <dt className="text-zinc-400">Rules accepted</dt><dd><Time d={u?.tosAcceptedAt} /> {u?.tosVersion ? `(v${u.tosVersion})` : ""}</dd>
              <dt className="text-zinc-400">Adult mode</dt><dd>{u?.nsfwLocked ? <Badge tone="amber">locked</Badge> : u?.nsfwOptIn ? "on" : "off"}</dd>
              <dt className="text-zinc-400">Interests</dt><dd>{u?.interests.join(", ") || "–"}</dd>
              <dt className="text-zinc-400">Chats (90 days)</dt><dd>{sessions}</dd>
              <dt className="text-zinc-400">Rating</dt><dd>{rating._count ? `${rating._avg.score?.toFixed(2)} from ${rating._count}` : "–"}</dd>
              <dt className="text-zinc-400">Reports filed</dt><dd>{filed}</dd>
            </dl>
          </Card>
          <Card title={`Reports against (${against.length})`}>
            <ul className="space-y-1 text-sm">
              {against.map((r) => (
                <li key={r.id}><Link href={`/reports/${r.id}`}>{r.reason}</Link> · <Badge tone={r.status === "OPEN" ? "amber" : "zinc"}>{r.status}</Badge> <Time d={r.createdAt} /></li>
              ))}
              {against.length === 0 && <li className="text-zinc-500">None</li>}
            </ul>
          </Card>
          <Card title={`Flags (${flags.length})`}>
            <ul className="space-y-1 text-sm">
              {flags.map((f) => (
                <li key={f.id}><Badge tone={severityTone(f.severity)}>{f.severity}</Badge> <Link href={`/flags/${f.id}`}>{f.kind}</Link> · {f.status} <Time d={f.createdAt} /></li>
              ))}
              {flags.length === 0 && <li className="text-zinc-500">None</li>}
            </ul>
          </Card>
          <Table head={["Ban", "Until", "By", "Note", ""]} empty={bans.length === 0}>
            {bans.map((b) => {
              const live = !b.liftedAt && (!b.expiresAt || b.expiresAt > now);
              return (
                <tr key={b.id}>
                  <Td><Badge tone={live ? "red" : "zinc"}>{b.reason}</Badge></Td>
                  <Td>{b.liftedAt ? <>lifted <Time d={b.liftedAt} /></> : b.expiresAt ? <Time d={b.expiresAt} /> : "permanent"}</Td>
                  <Td className="font-mono text-xs">{b.createdById}</Td>
                  <Td className="max-w-xs text-zinc-400">{b.note}</Td>
                  <Td>
                    {live && (
                      <form action={liftBan}>
                        <input type="hidden" name="banId" value={b.id} />
                        <button className={btn.ghost}>Lift</button>
                      </form>
                    )}
                  </Td>
                </tr>
              );
            })}
          </Table>
        </div>
        <div className="space-y-4">
          <Card title="Ban">
            <form action={banUser} className="space-y-3">
              <input type="hidden" name="userId" value={id} />
              <BanFields allowNone={false} />
              <button className={btn.danger}>Ban</button>
            </form>
          </Card>
          <Card title="Adult mode">
            <form action={setNsfwLock}>
              <input type="hidden" name="userId" value={id} />
              <input type="hidden" name="locked" value={u?.nsfwLocked ? "false" : "true"} />
              <button className={btn.ghost}>{u?.nsfwLocked ? "Unlock Adult mode" : "Lock Adult mode"}</button>
            </form>
          </Card>
          {staff.role === "admin" && (
            <Card title="Escalate to authorities">
              {escalations.map((e) => (
                <p key={e.id} className="mb-2 text-sm"><Badge tone="red">{e.agency}</Badge> {e.status} <Time d={e.createdAt} /></p>
              ))}
              <form action={createEscalation} className="space-y-2">
                <input type="hidden" name="userId" value={id} />
                <input type="hidden" name="sessionId" value={latestSessionWithEvidence?.sessionId ?? ""} />
                <select name="agency" className={inputCls} defaultValue="NCMEC">
                  <option value="NCMEC">NCMEC CyberTipline</option>
                  <option value="KRIPOS">Kripos (Norway)</option>
                  <option value="OTHER">Other police</option>
                </select>
                <textarea name="notes" className={inputCls} rows={3} placeholder="What happened (no images)" />
                <button className={btn.danger}>Open escalation</button>
                <p className="text-xs text-zinc-500">This puts the user's latest evidence on legal hold. Then file the report itself and record the reference on the Escalations page.</p>
              </form>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
