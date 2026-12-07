import Link from "next/link";

export function PageHeader({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="mb-6 flex items-center justify-between gap-4">
      <h1 className="text-2xl font-semibold">{title}</h1>
      {children}
    </div>
  );
}

export function Card({ title, children, className = "" }: { title?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 ${className}`}>
      {title && <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-zinc-400">{title}</h2>}
      {children}
    </section>
  );
}

const TONES = {
  red: "bg-red-500/15 text-red-300 ring-red-500/30",
  amber: "bg-amber-500/15 text-amber-300 ring-amber-500/30",
  green: "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30",
  zinc: "bg-zinc-500/15 text-zinc-300 ring-zinc-500/30",
  indigo: "bg-indigo-500/15 text-indigo-300 ring-indigo-500/30",
};
export type Tone = keyof typeof TONES;

export function Badge({ tone = "zinc", children }: { tone?: Tone; children: React.ReactNode }) {
  return <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${TONES[tone]}`}>{children}</span>;
}

export function severityTone(n: number): Tone {
  return n >= 3 ? "red" : n === 2 ? "amber" : "zinc";
}

export function Time({ d }: { d: Date | null | undefined }) {
  if (!d) return <span className="text-zinc-500">–</span>;
  return (
    <time dateTime={d.toISOString()} title={d.toISOString()} className="whitespace-nowrap text-zinc-400">
      {d.toLocaleString("en-GB", { timeZone: "Europe/Oslo", dateStyle: "short", timeStyle: "short" })}
    </time>
  );
}

export function UserLink({ id }: { id: string }) {
  return (
    <Link href={`/users/${id}`} className="font-mono text-xs">
      {id}
    </Link>
  );
}

export function Table({ head, children, empty }: { head: string[]; children: React.ReactNode; empty?: boolean }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-zinc-800">
      <table className="w-full text-left text-sm">
        <thead className="bg-zinc-900 text-xs uppercase tracking-wide text-zinc-400">
          <tr>{head.map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-zinc-800">
          {empty ? (
            <tr>
              <td colSpan={head.length} className="px-3 py-8 text-center text-zinc-500">Nothing here.</td>
            </tr>
          ) : (
            children
          )}
        </tbody>
      </table>
    </div>
  );
}

export const Td = ({ children, className = "" }: { children?: React.ReactNode; className?: string }) => (
  <td className={`px-3 py-2 align-top ${className}`}>{children}</td>
);

export const inputCls = "w-full rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-sm text-zinc-100";
export const btn = {
  primary: "rounded-md bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-500",
  danger: "rounded-md bg-red-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-500",
  ghost: "rounded-md border border-zinc-700 px-3 py-1.5 text-sm text-zinc-200 hover:bg-zinc-800",
};
