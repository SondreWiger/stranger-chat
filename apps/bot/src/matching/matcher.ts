/**
 * Pure matching logic, free of Discord and the database so it can be unit tested.
 *
 * Matching is a mix of random and interest-based:
 *  - Two people are only ever paired if they are in the same mode (adult or not).
 *  - People who share interest tags are preferred; more shared tags wins.
 *  - Someone who set interests waits up to `interestWaitMs` for a tag match.
 *    After that (or straight away, if they set none) they can be paired with anyone.
 *  - Among equal candidates, the one waiting longest goes first, with a random tie-break.
 *  - Recent partners and people who reported or were reported by each other are never paired.
 */

export interface QueueEntry {
  userId: string;
  interests: readonly string[];
  nsfw: boolean;
  joinedAt: number;
}

export interface MatchOptions {
  now: number;
  /** How long someone with interests holds out for a shared tag before going random. */
  interestWaitMs: number;
  /** Returns true if a and b must never be paired (recent partners, blocks, reports). */
  isBlockedPair: (a: string, b: string) => boolean;
  random?: () => number;
}

export interface Match {
  a: QueueEntry;
  b: QueueEntry;
  shared: string[];
}

export function sharedInterests(a: readonly string[], b: readonly string[]): string[] {
  const set = new Set(a);
  return [...new Set(b)].filter((t) => set.has(t));
}

function readyForRandom(e: QueueEntry, now: number, waitMs: number): boolean {
  return e.interests.length === 0 || now - e.joinedAt >= waitMs;
}

export function canPair(a: QueueEntry, b: QueueEntry, opts: MatchOptions): { ok: boolean; shared: string[] } {
  if (a.userId === b.userId) return { ok: false, shared: [] };
  if (a.nsfw !== b.nsfw) return { ok: false, shared: [] };
  if (opts.isBlockedPair(a.userId, b.userId)) return { ok: false, shared: [] };
  const shared = sharedInterests(a.interests, b.interests);
  if (shared.length > 0) return { ok: true, shared };
  const ok =
    readyForRandom(a, opts.now, opts.interestWaitMs) && readyForRandom(b, opts.now, opts.interestWaitMs);
  return { ok, shared };
}

/**
 * Greedily pairs up the queue. Returns the matches; callers remove matched entries.
 * Longest-waiting people pick first, so nobody starves.
 */
export function findMatches(queue: readonly QueueEntry[], opts: MatchOptions): Match[] {
  const random = opts.random ?? Math.random;
  const pending = [...queue].sort((x, y) => x.joinedAt - y.joinedAt);
  const taken = new Set<string>();
  const matches: Match[] = [];

  for (const a of pending) {
    if (taken.has(a.userId)) continue;
    let best: { b: QueueEntry; shared: string[]; key: number } | undefined;
    for (const b of pending) {
      if (taken.has(b.userId) || b.userId === a.userId) continue;
      const { ok, shared } = canPair(a, b, opts);
      if (!ok) continue;
      // Score: shared tags dominate; waiting time breaks ties; small random jitter avoids patterns.
      const key = shared.length * 1e12 + (opts.now - b.joinedAt) + random();
      if (!best || key > best.key) best = { b, shared, key };
    }
    if (best) {
      taken.add(a.userId);
      taken.add(best.b.userId);
      matches.push({ a, b: best.b, shared: best.shared });
    }
  }
  return matches;
}

const TAG_RE = /[^a-z0-9+#\- ]/g;

/** Normalises user-typed interests: "Gaming, Anime ,  K-POP" -> ["gaming", "anime", "k-pop"]. */
export function parseInterests(input: string, max = 10, maxLen = 24): string[] {
  const tags = input
    .toLowerCase()
    .split(/[,\n]/)
    .map((t) => t.replace(TAG_RE, "").replace(/\s+/g, " ").trim().slice(0, maxLen))
    .filter((t) => t.length >= 2);
  return [...new Set(tags)].slice(0, max);
}
