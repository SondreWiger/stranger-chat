import { markEscalationSubmitted } from "../actions";
import { Badge, btn, Card, inputCls, PageHeader, Table, Td, Time, UserLink } from "@/components/ui";
import { db } from "@/lib/db";
import { requireStaff } from "@/lib/staff";

export default async function Escalations() {
  await requireStaff("admin");
  const list = await db().escalation.findMany({ orderBy: { createdAt: "desc" }, take: 200 });
  return (
    <>
      <PageHeader title="Escalations" />
      <Card title="How to escalate" className="mb-6">
        <ol className="list-decimal space-y-1 pl-5 text-sm text-zinc-300">
          <li>Open an escalation from the user's page. This puts their evidence on legal hold.</li>
          <li>Report to <a href="https://report.cybertip.org/" target="_blank" rel="noreferrer">NCMEC's CyberTipline</a>. NCMEC forwards Norwegian cases to Kripos.</li>
          <li>For anything involving Norway, also tell Kripos (kripos@politiet.no). <strong>If a child is in immediate danger, call 112.</strong></li>
          <li>Report the account to Discord at <a href="https://dis.gd/report" target="_blank" rel="noreferrer">dis.gd/report</a>. Discord holds the media.</li>
          <li>Record the reference number below. Never download or forward the material yourself.</li>
        </ol>
      </Card>
      <Table head={["User", "Agency", "Status", "Opened", "Notes", "Reference"]} empty={list.length === 0}>
        {list.map((e) => (
          <tr key={e.id}>
            <Td><UserLink id={e.userId} /></Td>
            <Td><Badge tone="red">{e.agency}</Badge></Td>
            <Td>{e.status === "SUBMITTED" ? <>submitted <Time d={e.submittedAt} /></> : <Badge tone="amber">to do</Badge>}</Td>
            <Td><Time d={e.createdAt} /></Td>
            <Td className="max-w-xs whitespace-pre-wrap text-zinc-400">{e.notes}</Td>
            <Td>
              {e.status === "SUBMITTED" ? (
                <span className="font-mono text-xs">{e.reference}</span>
              ) : (
                <form action={markEscalationSubmitted} className="flex gap-2">
                  <input type="hidden" name="id" value={e.id} />
                  <input name="reference" required className={inputCls} placeholder="Report / case number" />
                  <button className={btn.primary}>Submitted</button>
                </form>
              )}
            </Td>
          </tr>
        ))}
      </Table>
    </>
  );
}
