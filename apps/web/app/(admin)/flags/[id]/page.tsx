import { notFound } from "next/navigation";
import { resolveFlag } from "../../actions";
import { BanFields } from "@/components/ban-fields";
import { EvidenceView } from "@/components/evidence";
import { Badge, btn, Card, PageHeader, severityTone, Time, UserLink } from "@/components/ui";
import { db } from "@/lib/db";
import { requireStaff } from "@/lib/staff";

const CHILD = new Set(["MINOR_SIGNAL", "MINOR_CONTACT", "CSAM_MATCH", "GROOMING_SIGNAL", "MEDIA_CHILD_SAFETY"]);
const BAN_FOR: Record<string, string> = {
  MINOR_SIGNAL: "MINOR", CSAM_MATCH: "CSAM", MINOR_CONTACT: "OTHER", GROOMING_SIGNAL: "OTHER",
  BAD_LINK: "SPAM_SCAM", SPAM: "SPAM_SCAM", REPORT_THRESHOLD: "REPORT_THRESHOLD", MEDIA_CHILD_SAFETY: "CSAM",
};

export default async function FlagPage({ params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaff();
  const { id } = await params;
  const f = await db().flag.findUnique({ where: { id } });
  if (!f) notFound();
  const evidence = f.sessionId ? await db().evidence.findMany({ where: { sessionId: f.sessionId }, orderBy: { createdAt: "asc" } }) : [];
  const ban = await db().ban.findFirst({ where: { userId: f.userId, liftedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] } });
  return (
    <>
      <PageHeader title={`Flag · ${f.kind}`}>
        <Badge tone={severityTone(f.severity)}>severity {f.severity} · {f.status}</Badge>
      </PageHeader>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card title="Details">
            <dl className="grid grid-cols-[8rem_1fr] gap-y-1 text-sm">
              <dt className="text-zinc-400">User</dt><dd><UserLink id={f.userId} /> {ban && <Badge tone="red">banned: {ban.reason}</Badge>}</dd>
              <dt className="text-zinc-400">When</dt><dd><Time d={f.createdAt} /></dd>
              <dt className="text-zinc-400">What matched</dt><dd className="whitespace-pre-wrap">{f.detail}</dd>
            </dl>
          </Card>
          <EvidenceView evidence={evidence} reportedId={f.userId} childSafety={CHILD.has(f.kind)} isAdmin={staff.role === "admin"} />
        </div>
        <Card title="Decision">
          {f.status === "OPEN" ? (
            <form action={resolveFlag} className="space-y-3">
              <input type="hidden" name="id" value={f.id} />
              <BanFields defaultReason={BAN_FOR[f.kind]} />
              <div className="flex gap-2">
                <button name="outcome" value="action" className={btn.danger}>Take action</button>
                <button name="outcome" value="dismiss" className={btn.ghost}>Dismiss (false alarm)</button>
              </div>
              {ban && <p className="text-xs text-zinc-500">An automatic ban is already in place. Choosing a ban here replaces it. To lift it, go to the user's page.</p>}
            </form>
          ) : (
            <p className="text-sm">{f.status} by <span className="font-mono">{f.reviewedById}</span> <Time d={f.reviewedAt} /></p>
          )}
        </Card>
      </div>
    </>
  );
}
