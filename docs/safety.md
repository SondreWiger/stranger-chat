# Safety design

People will share adult content on an anonymous chat whatever the rules say, so this bot doesn't pretend otherwise. It keeps adult content consensual and between adults, and it treats child safety as the top priority. No single layer is enough on its own, so there are several.

## 1. Who can chat

| Control | Where |
| --- | --- |
| Must confirm 18+ and accept the rules before the first chat. Re-accept when `TOS_VERSION` changes. | `config.ts`, `discord/ui.ts` |
| Choosing "I'm under 18" bans the account permanently. | `discord/interactions.ts` |
| Discord accounts younger than `MIN_ACCOUNT_AGE_DAYS` (default 30) can't queue. This slows down throwaway accounts and ban evasion. | `index.ts` |
| Banned users can't chat, but they can `/appeal`. | `services/users.ts`, `services/appeals.ts` |
| Queue joins are rate limited (15 every 10 minutes). | `index.ts` |

## 2. Adult content

- Adult mode is opt-in through `/nsfw`, which is registered as an **age-restricted command**. Discord only lets adult accounts that allow age-restricted commands in DMs use it, which is a second, Discord-side age check.
- Two people are only matched in Adult mode if **both** turned it on. Normal mode never meets Adult mode.
- **All media from a partner arrives as a spoiler**, in both modes, so nobody sees an image they didn't choose to open. Link previews are turned off, so a link can't show an image either.
- Only images, video and audio are relayed. Files such as executables and archives are refused.
- A moderator can lock Adult mode on an account (`nsfwLocked`). One "might be a minor" report locks it automatically.

## 3. Child safety

**Text detection** (`safety/detectors.ts`, tested in `detectors.test.ts`), in English and Norwegian:

- **Strong signal**, meaning a clear first-person statement of being 11 to 17 ("im 15", "16f", "jeg er 14", "im not 18 yet"). The message is **not delivered**, the author is **banned immediately**, the chat ends and evidence is saved. If the chat was in Adult mode, the partner is also flagged (`MINOR_CONTACT`) for a moderator to look at.
- **Weak signal**, such as school grades, "ungdomsskolen" or "my mom took my phone". The message goes through and is **flagged** for review: severity 2 in normal mode, 3 (urgent) in Adult mode.
- **Grooming patterns**, such as secrecy ("don't tell your parents"), deleting evidence, "are you home alone" and sexualised age terms. These are flagged, as urgent if the chat had a minor signal or is in Adult mode.
- Strong rules exclude common false positives ("I'm 15 minutes away", "I'm 16 km from Oslo", "I'm 15 in this pic"). Quoted text and URLs are ignored.

**Reports:**

- "Might be a minor" from one person locks Adult mode for the reported user. From two different people within 30 days, the user is banned as a minor, pending review.
- A "Sexual content involving a minor" report suspends the reported user for 30 days straight away, pending review. The moderator then either makes it permanent and escalates, or lifts it.

**Image hash matching** (`safety/scanner.ts`):

- Discord already scans uploads against known CSAM with PhotoDNA, so known material is usually stopped before the bot sees it.
- The bot adds a second check on every image it relays. Set `PHOTODNA_KEY` to use Microsoft's **PhotoDNA Cloud Service**, which is free for qualifying organisations; apply through Microsoft. The request format in `PhotoDnaScanner` should be checked against the docs Microsoft sends with the key.
- **Cloudflare's CSAM Scanning Tool** only scans images served through a Cloudflare zone, so it doesn't fit images relayed from Discord's CDN. It would fit if relayed media were later proxied through a Cloudflare-fronted domain.
- On a match, the image isn't delivered, the sender gets a **permanent** ban, the chat ends, evidence is put on legal hold and moderators get an urgent alert.
- If a scanner is configured but fails, images in **Adult mode are blocked** ("fail closed").
- With no scanner configured, the bot logs a warning at startup and relies on Discord's scanning.

**Never** download, save, screenshot or forward suspected CSAM, not even "as evidence". Evidence keeps only the Discord CDN link, file name, size and type, and the authorities and Discord hold the material itself.

## 4. Escalating to the authorities

When a moderator confirms child sexual exploitation (the dashboard has an Escalations page for this):

1. **Report to NCMEC's CyberTipline**: <https://report.cybertip.org/>. NCMEC forwards reports about Norwegian users to Kripos.
2. **Tell Kripos directly** for anything involving Norway (contact: kripos@politiet.no). **If a child is in immediate danger, call 112.**
3. **Report to Discord** (<https://dis.gd/report>) with the message links, so Discord can act on the account and keep the media.
4. In the dashboard, record the agency, the reference number and the date, and put the evidence on **legal hold** so it isn't auto-deleted.
5. Keep the permanent ban in place.

## 5. General safety

| Control | Detail |
| --- | --- |
| Message rate limit | 6 messages per 8 seconds and 60 per 5 minutes. Three warnings in one chat creates a spam flag. |
| Links | Allowed from a person's 3rd message in a chat, which stops drive-by spam bots. Server invites and known IP-logger domains are always blocked, and IP loggers create a flag. Add domains with `BLOCKED_LINK_DOMAINS`. |
| No rematching | You're never matched with your last 5 partners, or with anyone you reported or who reported you. |
| Report thresholds | 3 different reporters in 24 hours gives a 24-hour suspension. 6 in 7 days gives 7 days. Both are pending review. |
| Mod alerts | Urgent events post to `MOD_ALERT_WEBHOOK_URL` (a private channel in the companion server), pinging `MOD_ROLE_ID`. Alerts never include message content or names. |
| Appeals | `/appeal` works while banned. One pending appeal at a time, and a 30-day wait after a denial. |

## 6. Privacy and retention (GDPR)

**Not stored:** message content during normal chats. Messages go from one DM to the other and are not written anywhere.

**Kept in memory only:** the last 100 messages of each live chat, and for 30 minutes after it ends. This is so that a report or flag has context. It is never written to disk unless the chat is reported or flagged.

| Data | Kept for |
| --- | --- |
| Evidence from reported or flagged chats | 90 days. **365 days** for child-safety cases. Longer only with a moderator-set legal hold. |
| Chat metadata (who, when, how long, message count; never content) and ratings | 90 days, unless a report still refers to the chat |
| Closed reports and reviewed flags | 365 days |
| Lifted or expired bans, and their appeals | 365 days after lifting or expiry. Minor and CSAM bans are permanent. |
| Accounts with no activity and no remaining records | Deleted after 365 days |

Retention runs at startup and every 6 hours (`services/retention.ts`).

**`/deletedata`** deletes the user's settings, interests, ratings and chat history. Bans, reports and evidence are kept until they expire, under legitimate interest (GDPR Art. 6(1)(f), and Art. 17(3) for legal claims), because they protect other users.

Things to do before launch:

- Publish a privacy notice. The dashboard's `/rules` and `/privacy` pages come in phase 3.
- Keep the database in the EU (Neon Frankfurt).
- Only give dashboard access to people you trust, and remove it when they leave.

## Limitations

- Text heuristics can be evaded ("fifteen", leetspeak, images of text). They catch the common, honest cases, and reports and moderators catch the rest.
- Discord-side scanning plus optional PhotoDNA only finds **known** material. New material depends on reports.
- Matching state lives in one bot process. Running two copies at once would break matching, so run exactly one.
