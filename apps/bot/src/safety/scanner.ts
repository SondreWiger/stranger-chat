import { errInfo, log } from "../log.js";

/**
 * Hash-matching of images against known child sexual abuse material (CSAM).
 *
 * Discord already scans uploads with PhotoDNA, so known CSAM is usually caught before it
 * reaches the bot. This is a second layer on the copy the bot relays.
 *
 * Options (see docs/safety.md):
 *  - Microsoft PhotoDNA Cloud Service: free for qualifying organisations, by application.
 *    Set PHOTODNA_KEY (and PHOTODNA_ENDPOINT if Microsoft gives you a different one).
 *  - Cloudflare's CSAM Scanning Tool only scans images served through a Cloudflare zone, so it
 *    doesn't fit images relayed from Discord's CDN. It would fit if relayed images are later
 *    proxied through a Cloudflare-fronted domain.
 *  - Thorn Safer: commercial, for platforms.
 */
export interface ScanResult {
  match: boolean;
  /** Provider-specific id of the matched hash or tracking id, for the report to NCMEC. */
  reference?: string;
  provider: string;
}

export interface ImageScanner {
  name: string;
  scan(url: string, contentType: string | null): Promise<ScanResult>;
}

/** Used when no provider is configured: everything passes, and startup logs a warning. */
export class NoopScanner implements ImageScanner {
  name = "none";
  async scan(): Promise<ScanResult> {
    return { match: false, provider: this.name };
  }
}

/**
 * PhotoDNA Cloud Service "Match" call. Request and response shapes follow Microsoft's
 * documentation as provided with an approved key; verify against the docs you receive.
 */
export class PhotoDnaScanner implements ImageScanner {
  name = "photodna";
  constructor(
    private readonly key: string,
    private readonly endpoint = "https://api.microsoftmoderator.com/photodna/v1.0/Match",
  ) {}

  async scan(url: string, contentType: string | null): Promise<ScanResult> {
    if (!contentType?.startsWith("image/")) return { match: false, provider: this.name };
    const res = await fetch(`${this.endpoint}?enhance=false`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Ocp-Apim-Subscription-Key": this.key },
      body: JSON.stringify({ DataRepresentation: "URL", Value: url }),
    });
    if (!res.ok) throw new Error(`PhotoDNA HTTP ${res.status}`);
    const body = (await res.json()) as { IsMatch?: boolean; TrackingId?: string; MatchDetails?: unknown };
    return { match: body.IsMatch === true, reference: body.TrackingId, provider: this.name };
  }
}

export function createScanner(env: NodeJS.ProcessEnv = process.env): ImageScanner {
  if (env.PHOTODNA_KEY) return new PhotoDnaScanner(env.PHOTODNA_KEY, env.PHOTODNA_ENDPOINT || undefined);
  log.warn("no CSAM hash scanner configured; relying on Discord's own scanning (see docs/safety.md)");
  return new NoopScanner();
}

/** Scan with a timeout. On error the caller decides (fail closed in Adult mode). */
export async function scanSafely(scanner: ImageScanner, url: string, contentType: string | null, timeoutMs = 8000) {
  try {
    return await Promise.race([
      scanner.scan(url, contentType),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("scan timeout")), timeoutMs)),
    ]);
  } catch (err) {
    log.error("image scan failed", { provider: scanner.name, ...errInfo(err) });
    return null;
  }
}
