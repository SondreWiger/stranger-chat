"use client";
import { useState, useTransition } from "react";
import { revealMedia } from "../actions";

/** Blurred placeholder until a moderator clicks. The link is fetched (and logged) only then. */
export function Reveal({ id, name, video }: { id: string; name: string; video: boolean }) {
  const [media, setMedia] = useState<{ url: string; contentType: string | null } | null | "gone">(null);
  const [pending, start] = useTransition();
  if (media === "gone") return <div className="grid h-48 place-items-center text-xs text-zinc-500">Link no longer available</div>;
  if (!media)
    return (
      <button
        onClick={() => start(async () => setMedia((await revealMedia(id)) ?? "gone"))}
        className="grid h-48 w-full place-items-center rounded-md bg-zinc-800 text-sm text-zinc-300 hover:bg-zinc-700"
      >
        {pending ? "Loading…" : `Click to view ${video ? "video" : "image"}`}
        <span className="block max-w-full truncate px-2 text-xs text-zinc-500">{name}</span>
      </button>
    );
  return video ? (
    <video src={media.url} controls className="max-h-64 w-full rounded-md bg-black" onError={() => setMedia("gone")} />
  ) : (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={media.url} alt="" referrerPolicy="no-referrer" className="max-h-64 w-full rounded-md object-contain bg-black" onError={() => setMedia("gone")} onContextMenu={(e) => e.preventDefault()} />
  );
}
