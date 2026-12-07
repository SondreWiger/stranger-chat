import { notFound } from "next/navigation";
import { resolveReport } from "../../actions";
import { BanFields } from "@/components/ban-fields";
import { EvidenceView } from "@/components/evidence";
import { Badge, btn, Card, PageHeader, severityTone, Time, UserLink } from "@/components/ui";
import { db } from "@/lib/db";
import { requireStaff } from "@/lib/staff";

const BAN_FOR: Record<string, string> = {
  MINOR: "MINOR", CSAM: "CSAM", NON_CONSENSUAL: "NON_CONSENSUAL", HARASSMENT: "HARASSMENT",
  HATE: "HATE", SPAM_SCAM: "SPAM_SCAM", UNWANTED_NSFW: "HARASSMENT", OTHER: "OTHER",
};

export default async function ReportPage({ params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaff();
  const { id } = await params;
  const r = await db().report.findUnique({ where: { id }, include: { session: true } });
  if (!r) notFound();
  const [evidence, priorReports, reported] = await Promise.all([
    r.sessionId ? db().evidence.findMany({ where: { sessionId: r.sessionId }, orderBy: { createdAt: "asc" } }) : [],
    db().report.count({ where: { reportedId: r.reportedId, id: { not: r.id } } }),
    db().user.findUnique({ where: { id: r.reportedId } }),
  ]);
  const childSafety = r.reason === "MINOR" || r.reason === "CSAM";
  return (
    <>
      <PageHeader title={`Report · ${r.reason}`}>
        <Badge tone={severityTone(r.priority)}>{r.status}</Badge>
      </PageHeader>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card title="Details">
            <dl className="grid grid-cols-[8rem_1fr] gap-y-1 text-sm">
              <dt className="text-zinc-400">Reported</dt><dd><UserLink id={r.reportedId} /> ({priorReports} other report{priorReports === 1 ? "" : "s"})</dd>
              <dt className="text-zinc-400">Reporter</dt><dd><UserLink id={r.reporterId} /></dd>
              <dt className="text-zinc-400">Filed</dt><dd><Time d={r.createdAt} /></dd>
              <dt className="text-zinc-400">Chat</dt><dd>{r.session ? <>{r.session.nsfw ? "Adult mode" : "Normal"}, <Time d={r.session.startedAt} /> → <Time d={r.session.endedAt} />, {r.session.messageCount} messages</> : "–"}</dd>
              <dt className="text-zinc-400">Adult mode</dt><dd>{reported?.nsfwLocked ? <Badge tone="amber">locked</Badge> : reported?.nsfwOptIn ? "on" : "off"}</dd>
              <dt className="text-zinc-400">Their words</dt><dd className="whitespace-pre-wrap">{r.details || <span className="text-zinc-500">none</span>}</dd>
            </dl>
          </Card>
          <EvidenceView evidence={evidence} reportedId={r.reportedId} childSafety={childSafety} isAdmin={staff.role === "admin"} />
        </div>
        <div className="space-y-4">
          {r.status === "OPEN" ? (
            <Card title="Decision">
              <form action={resolveReport} className="space-y-3">
                <input type="hidden" name="id" value={r.id} />
                <BanFields defaultReason={BAN_FOR[r.reason]} />
                {reported?.nsfwLocked && (
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="unlockNsfw" /> Unlock Adult mode</label>
                )}
                <div className="flex gap-2">
                  <button name="outcome" value="action" className={btn.danger}>Take action</button>
                  <button name="outcome" value="dismiss" className={btn.ghost}>Dismiss</button>
                </div>
              </form>
            </Card>
          ) : (
            <Card title="Decision">
              <p className="text-sm">{r.status} by <span className="font-mono">{r.resolvedById}</span> <Time d={r.resolvedAt} /></p>
              {r.resolutionNote && <p className="mt-2 text-sm text-zinc-400">{r.resolutionNote}</p>}
            </Card>
          )}
          {childSafety && (
            <Card title="Child safety">
              <ol className="list-decimal space-y-1 pl-4 text-sm text-zinc-300">
                <li>If it's confirmed, ban permanently (MINOR or CSAM).</li>
                <li>For possible abuse material or grooming, an admin opens an escalation from the user's page.</li>
                <li>If a child is in immediate danger, call 112.</li>
              </ol>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
