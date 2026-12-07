import { inputCls } from "./ui";

const REASONS = ["MINOR", "CSAM", "NON_CONSENSUAL", "HARASSMENT", "HATE", "SPAM_SCAM", "REPORT_THRESHOLD", "OTHER"];

/** Ban reason + duration fields, shared by report, flag and user forms. "none" = no ban. */
export function BanFields({ defaultReason = "OTHER", allowNone = true }: { defaultReason?: string; allowNone?: boolean }) {
  return (
    <div className="grid gap-2 sm:grid-cols-3">
      <label className="text-xs text-zinc-400">
        Ban
        <select name="duration" defaultValue={allowNone ? "none" : "24h"} className={inputCls}>
          {allowNone && <option value="none">No ban</option>}
          <option value="24h">24 hours</option>
          <option value="7d">7 days</option>
          <option value="30d">30 days</option>
          <option value="perm">Permanent</option>
        </select>
      </label>
      <label className="text-xs text-zinc-400">
        Reason
        <select name="reason" defaultValue={defaultReason} className={inputCls}>
          {REASONS.map((r) => <option key={r}>{r}</option>)}
        </select>
      </label>
      <label className="text-xs text-zinc-400">
        Note
        <input name="note" className={inputCls} placeholder="Why (kept in the log)" />
      </label>
      <p className="text-xs text-zinc-500 sm:col-span-3">MINOR and CSAM bans are always permanent.</p>
    </div>
  );
}
