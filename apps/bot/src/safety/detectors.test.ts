import { describe, expect, it } from "vitest";
import { accountCreatedAt, checkLinks, detectGrooming, detectMinor, RateLimiter } from "./detectors.js";

const strong = (t: string) => detectMinor(t)?.strength === "strong";
const any = (t: string) => detectMinor(t) !== null;

describe("detectMinor", () => {
  it.each([
    "im 15",
    "I'm 16 lol",
    "i am only 14",
    "I'm 17 years old",
    "hey! im 13, wbu?",
    "15f",
    "asl? 16 m norway",
    "16 f here",
    "i'm underage",
    "im a minor",
    "im not 18 yet",
    "my age is 15",
    "jeg er 15",
    "æ e 16 år",
    "eg er bare 14",
    "jeg er mindreårig",
  ])("strong: %s", (t) => expect(strong(t)).toBe(true));

  it.each([
    "i'm 15 minutes away",
    "im 16 km from oslo",
    "I'm 17% sure",
    "im 25",
    "i'm 19 lol",
    "I'm 18",
    "I'm 15 in this pic, now 30",
    "im 12 years into my career",
    "I'm 16 hours into this game",
    "my sister is 15",
    "it costs 15 kr",
    "i was 15 when that happened",
    "I'm 5'11",
    "jeg er 16 minutter unna",
    "I'm 14k in debt",
  ])("not strong: %s", (t) => expect(strong(t)).toBe(false));

  it.each(["my 9th grade teacher was weird", "I go to ungdomsskolen", "she's 15 years old"])("weak: %s", (t) => {
    expect(any(t)).toBe(true);
    expect(strong(t)).toBe(false);
  });

  it("ignores quoted text and urls", () => {
    expect(any("> im 15\nlol no")).toBe(false);
    expect(any("https://example.com/im-15")).toBe(false);
  });

  it("gives an excerpt for moderators", () => {
    expect(detectMinor("hello there im 15 haha")?.excerpt).toContain("im 15");
  });
});

describe("detectGrooming", () => {
  it.each(["don't tell your parents", "this is our little secret", "delete our chat after", "are u home alone", "er du alene?"])(
    "flags: %s",
    (t) => expect(detectGrooming(t)).not.toBeNull(),
  );
  it.each(["tell me about your day", "I keep secrets well about birthday gifts? no", "deleted my account"])("passes: %s", (t) =>
    expect(detectGrooming(t)).toBeNull(),
  );
});

describe("checkLinks", () => {
  it("blocks IP loggers and invites", () => {
    expect(checkLinks("look https://grabify.link/ABC")?.kind).toBe("ip-logger");
    expect(checkLinks("www.iplogger.org/x")?.kind).toBe("ip-logger");
    expect(checkLinks("https://sub.yip.su/x")?.kind).toBe("ip-logger");
    expect(checkLinks("join discord.gg/abc")?.kind).toBe("invite");
  });
  it("allows normal links", () => {
    expect(checkLinks("https://youtube.com/watch?v=x and https://grabify.link.example.com")).toBeNull();
  });
});

describe("RateLimiter", () => {
  it("limits within a window", () => {
    const r = new RateLimiter(2, 1000);
    expect(r.take("a", 0)).toBe(true);
    expect(r.take("a", 10)).toBe(true);
    expect(r.take("a", 20)).toBe(false);
    expect(r.take("a", 1500)).toBe(true);
  });
});

describe("accountCreatedAt", () => {
  it("decodes snowflakes", () => {
    expect(accountCreatedAt("175928847299117063").toISOString()).toBe("2016-04-30T11:18:25.796Z");
  });
});
