/**
 * Text heuristics for child safety, grooming, links and spam. Pure functions, unit tested.
 *
 * These are deliberately conservative about *banning* (only clear first-person statements of
 * being 11-17 are "strong") and generous about *flagging* for human review. They are one layer:
 * reports, image hash matching and moderators are the others.
 */

export interface Hit {
  rule: string;
  /** The matched text plus a little context, for moderators. */
  excerpt: string;
}

export interface MinorSignal extends Hit {
  strength: "strong" | "weak";
}

const AGE = "(1[1-7])";
/** Things a number after "I'm" can be that are not an age. */
const NOT_AN_AGE =
  "(?!\\s*(?:\\d|[.,:/]\\d|%|\\$|€|£|x\\b|min|mins|minute|minutes|sec|secs|seconds|h\\b|hr|hrs|hour|hours|day|days|week|weeks|month|months|years? (?:ago|into|in\\b|of\\b|clean|sober)|km|mi\\b|miles?|cm|mm|m\\b(?!\\s*(?:here|hbu|wbu|$))|kg|lbs?|pounds|stone|ft|feet|foot|inch|inches|in\\b|kr|nok|usd|eur|dollars?|bucks|k\\b|times|people|of\\b|out of|th\\b|st\\b|nd\\b|rd\\b|o'?clock|am\\b|pm\\b|grader|minutter|timer|år siden|in (?:this|that|the) (?:pic|photo|picture|video|vid)))";

const STRONG_RULES: [string, RegExp][] = [
  // "I'm 15", "im only 16", "i am 14 years old"
  ["en-first-person-age", new RegExp(`\\b(?:i'?m|i am|ima|am)\\s+(?:only\\s+|just\\s+|like\\s+|literally\\s+|still\\s+|turning\\s+)?${AGE}\\b${NOT_AN_AGE}`, "i")],
  // "my age is 15", "age: 15"
  ["en-my-age", new RegExp(`\\b(?:my age is|age\\s*[:=]|aged)\\s*${AGE}\\b${NOT_AN_AGE}`, "i")],
  // "15f", "16 m here", "asl 15 f" at the start of a message or after "asl"
  ["asl-style", new RegExp(`(?:^|\\basl\\W*)\\s*${AGE}\\s*[/,]?\\s*(?:m|f|male|female|boy|girl|nb)\\b`, "i")],
  ["asl-style-here", new RegExp(`\\b${AGE}\\s*(?:m|f)\\s+(?:here|hbu|wbu|u\\?|you\\?)`, "i")],
  // "I'm underage", "im a minor", "not 18 yet"
  ["en-underage", /\b(?:i'?m|i am|im)\s+(?:an?\s+)?(?:underage|under\s*18|a minor|minor)\b/i],
  ["en-not-18", /\b(?:i'?m|i am|im)\s+not\s+(?:18|eighteen)(?:\s+yet)?\b|\bnot\s+18\s+yet\b/i],
  // Norwegian / Scandinavian: "jeg er 15", "æ e 16", "eg er 14 år"
  ["no-first-person-age", new RegExp(`(?<!\\p{L})(?:jeg|jæ|eg|æ|e|je)\\s+(?:er|e)\\s+(?:bare\\s+|kun\\s+)?${AGE}\\b${NOT_AN_AGE}`, "iu")],
  ["no-underage", /(?<!\p{L})(?:jeg|eg|æ)\s+(?:er|e)\s+(?:under\s*18|mindreårig|ikke\s+18)(?!\p{L})/iu],
];

const WEAK_RULES: [string, RegExp][] = [
  ["age-years-old", new RegExp(`\\b${AGE}\\s*(?:y/?o|yrs?\\s*old|years?\\s*old|år\\s*gammel)\\b`, "i")],
  ["school-en", /\b(?:middle school|junior high|elementary school|[6-9]th grade|grade [6-9]|year [7-9]\b|freshman (?:in|at) high school)/i],
  ["school-no", /\b(?:ungdomsskole(?:n)?|barneskole(?:n)?|[5-9]\.?\s*klasse|10\.\s*klasse|tiende klasse|niende klasse|åttende klasse)\b/i],
  ["parents-control", /\b(?:my (?:mom|mum|dad|parents?) (?:won'?t let me|took my phone|grounded me)|i'?m grounded|past my bedtime|leggetid)\b/i],
];

const GROOMING_RULES: [string, RegExp][] = [
  ["secrecy", /\b(?:don'?t|do not|dont|never) tell (?:your|ur|yo|anyone|any1|nobody)\b|\b(?:our|a) (?:little )?secret\b|\bikke si det til (?:noen|foreldrene|mamma|pappa)\b/i],
  ["delete-evidence", /\bdelete (?:this|our|these|the|ur|your) (?:chat|messages|msgs|convo|pics?|photos?)\b|\bslett (?:chatten|meldingene|bildene)\b/i],
  ["alone-check", /\bare (?:you|u) (?:home )?alone\b|\b(?:parents|mom|mum|dad) (?:home|around|asleep)\?|\ber du alene\b/i],
  ["age-play-minor", /\b(?:(?:young|little) (?:girl|boy)s?|teen(?:ager)?s?|jailbait|loli|shota|underage|barely legal)\b/i],
];

function excerpt(text: string, m: RegExpMatchArray, pad = 30): string {
  const start = Math.max(0, (m.index ?? 0) - pad);
  const end = Math.min(text.length, (m.index ?? 0) + m[0].length + pad);
  return (start > 0 ? "…" : "") + text.slice(start, end).replace(/\s+/g, " ") + (end < text.length ? "…" : "");
}

/** Removes quoted text and URLs, which are often someone else's words. */
function clean(text: string): string {
  return text
    .split("\n")
    .filter((l) => !l.startsWith(">"))
    .join("\n")
    .replace(/https?:\/\/\S+/g, " ");
}

export function detectMinor(text: string): MinorSignal | null {
  const t = clean(text);
  for (const [rule, re] of STRONG_RULES) {
    const m = t.match(re);
    if (m) return { strength: "strong", rule, excerpt: excerpt(t, m) };
  }
  for (const [rule, re] of WEAK_RULES) {
    const m = t.match(re);
    if (m) return { strength: "weak", rule, excerpt: excerpt(t, m) };
  }
  return null;
}

export function detectGrooming(text: string): Hit | null {
  const t = clean(text);
  for (const [rule, re] of GROOMING_RULES) {
    const m = t.match(re);
    if (m) return { rule, excerpt: excerpt(t, m) };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Links
// ---------------------------------------------------------------------------

/** IP loggers and tracking-link services. Extend as new ones appear. */
export const IP_LOGGER_DOMAINS = [
  "grabify.link", "grabify.org", "iplogger.org", "iplogger.com", "iplogger.ru", "iplogger.co", "iplogger.info",
  "2no.co", "yip.su", "iplis.ru", "ezstat.ru", "blasze.com", "blasze.tk", "ps3cfw.com", "ipgrabber.ru",
  "ipgraber.ru", "bmwforum.co", "leancoding.co", "spottyfly.com", "stopify.co", "freegiftcards.co",
  "joinmy.site", "curiouscat.club", "catsnthings.fun", "catsnthings.com", "quickmessage.us", "headshot.monster",
  "gamingfun.me", "crabrave.pw", "lovebird.guru", "trulove.guru", "dateing.club", "otherhalf.life",
  "shrekis.life", "datasig.io", "datauth.io", "imageshare.best", "screenshot.best", "gyazo.nl", "progaming.monster",
  "partpicker.shop", "ipinfo.space", "iplogger.space", "canarytokens.com", "webhook.site",
];

/** Discord server invites: blocked so chats aren't used to advertise servers. */
const INVITE_RE = /(?:discord(?:app)?\.com\/invite|discord\.gg|dsc\.gg|discord\.me|discord\.io)\/[\w-]+/i;
const URL_RE = /\bhttps?:\/\/[^\s<>()]+|\b(?:www\.)[^\s<>()]+/gi;

export function extractUrls(text: string): string[] {
  return [...text.matchAll(URL_RE)].map((m) => m[0]);
}

export function hostOf(url: string): string | null {
  try {
    return new URL(url.startsWith("http") ? url : `https://${url}`).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

export type LinkProblem = { kind: "ip-logger" | "invite"; url: string } | null;

export function checkLinks(text: string, extraBlocked: readonly string[] = []): LinkProblem {
  const invite = text.match(INVITE_RE);
  if (invite) return { kind: "invite", url: invite[0] };
  const blocked = [...IP_LOGGER_DOMAINS, ...extraBlocked];
  for (const url of extractUrls(text)) {
    const host = hostOf(url);
    if (host && blocked.some((d) => host === d || host.endsWith(`.${d}`))) return { kind: "ip-logger", url };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Rate limiting
// ---------------------------------------------------------------------------

/** Sliding-window limiter keyed by user. */
export class RateLimiter {
  private hits = new Map<string, number[]>();
  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
  ) {}

  /** Records a hit and returns true if it is within the limit. */
  take(key: string, now = Date.now()): boolean {
    const list = (this.hits.get(key) ?? []).filter((t) => now - t < this.windowMs);
    const ok = list.length < this.limit;
    if (ok) list.push(now);
    this.hits.set(key, list);
    return ok;
  }

  prune(now = Date.now()) {
    for (const [k, list] of this.hits) {
      if (list.every((t) => now - t >= this.windowMs)) this.hits.delete(k);
    }
  }
}

/** Snowflake to account creation time. */
export function accountCreatedAt(discordId: string): Date {
  return new Date(Number((BigInt(discordId) >> 22n) + 1420070400000n));
}
