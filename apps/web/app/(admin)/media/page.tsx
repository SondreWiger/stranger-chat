import Link from "next/link";
import { MediaStatus } from "@stranger-chat/db";
import { actionMedia, markMediaOk, mediaChildSafety } from "../actions";
import { BanFields } from "@/components/ban-fields";
import { Badge, btn, PageHeader, Time, UserLink } from "@/components/ui";
import { db } from "@/lib/db";
import { Reveal } from "./reveal";

export const dynamic = "force-dynamic";

export default async function MediaReview({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status: raw } = await searchParams;
  const status = raw && raw in MediaStatus ? (raw as MediaStatus) : MediaStatus.PENDING;
  // Non-adult chats first: nudity there breaks the rules by itself.
  const items = await db().mediaItem.findMany({
    where: { status },
    orderBy: [{ nsfwChat: "asc" }, { createdAt: "asc" }],
    take: 48,
    select: { id: true, createdAt: true, senderId: true, receiverId: true, nsfwChat: true, name: true, contentType: true, sessionId: true },
  });
  return (
    <>
      <PageHeader title="Image review">
        <div className="flex gap-2 text-sm">
          {Object.values(MediaStatus).map((s) => (
            <Link key={s} href={`/media?status=${s}`} className={s === status ? "font-semibold text-white" : "text-zinc-400"}>{s.toLowerCase()}</Link>
          ))}
        </div>
      </PageHeader>
      <div className="mb-4 space-y-1 text-sm text-zinc-400">
        <p>Every image and video sent through the bot. Users are told about this in the rules. Entries are deleted after 7 days, and Discord&apos;s links stop working after about a day.</p>
        <p>
          <strong className="text-red-300">If you see anything sexual involving a minor:</strong> don&apos;t download or screenshot it. Press <em>Child safety</em>: it bans the sender permanently, removes the link and creates a Kripos report draft under Escalations. Then report the message to Discord at dis.gd/report.
        </p>
      </div>
      {items.length === 0 ? (
        <p className="text-zinc-500">Nothing here.</p>
      ) : (
        <>
          {status === MediaStatus.PENDING && (
            <form action={markMediaOk} className="mb-4">
              {items.map((i) => <input key={i.id} type="hidden" name="id" value={i.id} />)}
              <button className={btn.ghost}>Mark all {items.length} on this page as OK</button>
            </form>
          )}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {items.map((i) => (
              <div key={i.id} className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-900 p-3">
                <div className="flex items-center justify-between text-xs">
                  <Badge tone={i.nsfwChat ? "zinc" : "amber"}>{i.nsfwChat ? "Adult mode" : "Normal chat"}</Badge>
                  <Time d={i.createdAt} />
                </div>
                <Reveal id={i.id} name={i.name} video={!!i.contentType?.startsWith("video/")} />
                <div className="text-xs text-zinc-400">
                  From <UserLink id={i.senderId} /> to <UserLink id={i.receiverId} />
                </div>
                {status === MediaStatus.PENDING && (
                  <div className="space-y-2">
                    <div className="flex flex-wrap gap-2">
                      <form action={markMediaOk}>
                        <input type="hidden" name="id" value={i.id} />
                        <button className={btn.ghost}>OK</button>
                      </form>
                      <form action={mediaChildSafety}>
                        <input type="hidden" name="id" value={i.id} />
                        <button className={btn.danger}>Child safety</button>
                      </form>
                    </div>
                    <details className="text-sm">
                      <summary className="cursor-pointer text-zinc-400">Other rule break…</summary>
                      <form action={actionMedia} className="mt-2 space-y-2">
                        <input type="hidden" name="id" value={i.id} />
                        <BanFields defaultReason="OTHER" />
                        <button className={btn.primary}>Close and apply</button>
                      </form>
                    </details>
                  </div>
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </>
  );
}
