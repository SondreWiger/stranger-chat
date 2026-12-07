import { describe, expect, it } from "vitest";
import { findMatches, parseInterests, type QueueEntry } from "./matcher.js";

const now = 100_000;
const base = { now, interestWaitMs: 15_000, isBlockedPair: () => false, random: () => 0 };
const e = (userId: string, opts: Partial<QueueEntry> = {}): QueueEntry => ({
  userId,
  interests: [],
  nsfw: false,
  joinedAt: now - 1_000,
  ...opts,
});

describe("findMatches", () => {
  it("pairs two random users", () => {
    const m = findMatches([e("a"), e("b")], base);
    expect(m).toHaveLength(1);
    expect(m[0]!.shared).toEqual([]);
  });

  it("never pairs adult mode with normal mode", () => {
    expect(findMatches([e("a", { nsfw: true }), e("b")], base)).toHaveLength(0);
    expect(findMatches([e("a", { nsfw: true }), e("b", { nsfw: true })], base)).toHaveLength(1);
  });

  it("prefers shared interests over waiting time", () => {
    const q = [
      e("a", { interests: ["anime"], joinedAt: now - 20_000 }),
      e("b", { joinedAt: now - 19_000 }),
      e("c", { interests: ["anime", "music"], joinedAt: now - 1_000 }),
    ];
    const m = findMatches(q, base);
    expect(m.map((x) => [x.a.userId, x.b.userId])).toEqual([["a", "c"]]);
    expect(m[0]!.shared).toEqual(["anime"]);
  });

  it("holds out for a tag match, then falls back to random", () => {
    const tagged = e("a", { interests: ["chess"], joinedAt: now - 5_000 });
    expect(findMatches([tagged, e("b")], base)).toHaveLength(0);
    const waited = { ...tagged, joinedAt: now - 16_000 };
    expect(findMatches([waited, e("b")], base)).toHaveLength(1);
  });

  it("respects blocked pairs", () => {
    const blocked = { ...base, isBlockedPair: (x: string, y: string) => [x, y].sort().join() === "a,b" };
    const m = findMatches([e("a"), e("b"), e("c")], blocked);
    expect(m).toHaveLength(1);
    expect(m[0]!.a.userId).toBe("a");
    expect(m[0]!.b.userId).toBe("c");
  });

  it("matches everyone it can in one pass", () => {
    const m = findMatches([e("a"), e("b"), e("c"), e("d"), e("e")], base);
    expect(m).toHaveLength(2);
    const ids = m.flatMap((x) => [x.a.userId, x.b.userId]);
    expect(new Set(ids).size).toBe(4);
  });
});

describe("parseInterests", () => {
  it("normalises, dedupes and caps", () => {
    expect(parseInterests("Gaming, Anime ,  K-POP, gaming, <b>x</b>, a")).toEqual(["gaming", "anime", "k-pop", "bxb"]);
    expect(parseInterests(Array.from({ length: 20 }, (_, i) => `tag${i}`).join(","))).toHaveLength(10);
  });
});
