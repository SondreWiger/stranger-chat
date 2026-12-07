import { setLegalHold } from "@/app/(admin)/actions";
import { Badge, btn, Card, Time } from "./ui";

interface Msg {
  at: string;
  from: string;
  content: string;
  blocked?: boolean;
  attachments: { name: string; contentType: string | null; size: number; url: string }[];
}

/**
 * Shows saved messages. Media is never embedded. In child-safety cases links are hidden
 * entirely: moderators must not open suspected CSAM; it is escalated instead.
 */
export function EvidenceView({
  evidence,
  reportedId,
  childSafety,
  isAdmin,
}: {
  evidence: { id: string; trigger: string; messages: unknown; expiresAt: Date; legalHold: boolean }[];
  reportedId?: string;
  childSafety: boolean;
  isAdmin: boolean;
}) {
  if (evidence.length === 0) {
    return (
      <Card title="Evidence">
        <p className="text-sm text-zinc-500">No messages were saved (the report came in after the chat's buffer expired, or the bot restarted).</p>
      </Card>
    );
  }
  return (
    <>
      {evidence.map((ev) => {
        const msgs = (ev.messages as Msg[]) ?? [];
        return (
          <Card key={ev.id} title={`Evidence · ${ev.trigger}`}>
            <div className="mb-3 flex flex-wrap items-center gap-2 text-xs text-zinc-400">
              {ev.legalHold ? <Badge tone="red">Legal hold</Badge> : <span>Deleted automatically <Time d={ev.expiresAt} /></span>}
              {isAdmin && (
                <form action={setLegalHold}>
                  <input type="hidden" name="evidenceId" value={ev.id} />
                  <input type="hidden" name="hold" value={ev.legalHold ? "false" : "true"} />
                  <button className={btn.ghost}>{ev.legalHold ? "Release hold" : "Put on legal hold"}</button>
                </form>
              )}
            </div>
            {childSafety && (
              <p className="mb-3 rounded-md bg-red-500/10 p-2 text-xs text-red-300">
                Child-safety case: media links are hidden. Do not try to view, download or forward any media. Escalate instead.
              </p>
            )}
            <ol className="space-y-2">
              {msgs.map((m, i) => {
                const isReported = m.from === reportedId;
                return (
                  <li key={i} className={`rounded-lg p-2 text-sm ${isReported ? "bg-red-500/5 ring-1 ring-red-500/20" : "bg-zinc-800/50"}`}>
                    <div className="mb-1 flex items-center gap-2 text-xs text-zinc-500">
                      <span className="font-mono">{m.from}</span>
                      {isReported && <Badge tone="red">reported</Badge>}
                      {m.blocked && <Badge tone="amber">not delivered</Badge>}
                      <Time d={new Date(m.at)} />
                    </div>
                    {m.content && <p className="whitespace-pre-wrap break-words">{m.content}</p>}
                    {m.attachments.map((a, j) => (
                      <p key={j} className="text-xs text-zinc-400">
                        📎 {a.contentType ?? "file"} · {Math.round(a.size / 1024)} KB
                        {!childSafety && (
                          <>
                            {" · "}
                            <a href={a.url} target="_blank" rel="noreferrer noopener">open (may be explicit; link expires)</a>
                          </>
                        )}
                      </p>
                    ))}
                  </li>
                );
              })}
            </ol>
          </Card>
        );
      })}
    </>
  );
}
