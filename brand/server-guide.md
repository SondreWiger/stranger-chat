# RandomChat server guide

Everything for dressing the Discord server in the RandomChat brand. The server stays **SFW**: it is for help, appeals, news and friendly chat. Adult content only ever happens in the private 1:1 chats, between two adults who both opted in.

## Step by step: brand the server (about 15 minutes)

You only need the Discord app and the files in this folder. Download them from GitHub: open a file, then press the download button (↓) at the top right.

1. **Server icon.** Right-click the server icon → *Server Settings* → *Server Profile*. Under *Icon*, press *Change Icon* and pick `logo/icon-512.png`. Press *Save Changes*.
2. **Banner and invite background** (only if the server has boosts). Same page, *Banner* → `discord/server-banner-960x540.png`, and *Invite Background* → `discord/invite-splash-1920x1080.png`. Save.
3. **Bot avatar.** Go to [discord.com/developers/applications](https://discord.com/developers/applications) → your app → *Bot*. Under *Icon*, upload `logo/avatar-1024.png`. Under *Banner*, upload `discord/bot-profile-banner-680x240.png`. Press *Save Changes*. Also set *General Information* → *Description* to the bot bio below.
4. **Rename the channels.** For each channel in the table below: hover it → gear icon → *Channel Name* → paste the new name → *Save Changes*. Copy the names from this page so the emoji and the dot `・` come along.
5. **Role colours.** *Server Settings* → *Roles* → click a role → *Role Color* → the small paint-drop square → paste the hex code (for example `FF6B57`) → *Save Changes*.
6. **Welcome and rules.** If the bot already posted them, they get the new colour the next time they're posted. Otherwise copy the text below into the channels by hand.

Renaming is safe: the bot finds channels by id, and the setup script now recognises both old and new names, so it won't make duplicates.

## Categories and channels

| Category | Channel | Who can write | Topic |
| --- | --- | --- | --- |
| 📌 START HERE | `👋・welcome` | Staff | What RandomChat is and how to start |
| | `📜・rules` | Staff | The rules. Breaking them gets you banned. |
| | `📣・announcements` | Staff | Updates and downtime |
| 🛟 SUPPORT | `❓・help` | Everyone, text only | Questions about the bot. Never post personal info or anything explicit. |
| | `⚖️・appeals` | Staff | How to appeal a ban |
| | `💡・feedback` | Everyone, text only | Ideas and bug reports |
| 💬 COMMUNITY | `💬・general` | Everyone, text only | SFW chat only. No explicit content, hookup requests or socials. |
| 🔒 STAFF | `🚨・mod-alerts` | Staff only | Safety alerts from the bot. Child-safety alerts first. |
| | `🗨️・mod-chat` | Staff only | Staff discussion |
| | `📋・mod-log` | Staff only | AutoMod and moderation log |

Keep it this small. More channels make an empty server look emptier.

## Roles

| Role | Colour | Show separately | Notes |
| --- | --- | --- | --- |
| 🛡️ Admin | Coral `#FF6B57` | Yes | Owner and co-owners only |
| 🧭 Moderator | Mint `#2EC4A6` | Yes | Handles reports and appeals. Needs 2FA. |
| 🤖 Bot | Sky `#4D9DFF` | Yes | The RandomChat bot's own role |
| 📣 News ping | Sun `#FFC145` | No | Optional: members who want an @ for announcements |
| @everyone | none | | Members |

Keep the role names `Admin` and `Moderator` exactly as they are (the emoji above are only for this guide), because the setup script looks them up by name. Order from top: Admin, Moderator, Bot, News ping.

## Bot bio (Developer Portal → Description)

> Say hi to someone new. 👋
> Anonymous 1:1 chats with random strangers, right in your DMs. 18+ only. Type /start to begin.
> Safety first: /report any chat, and real people review it.

## Welcome message (👋・welcome)

**Welcome to RandomChat** 👋

Chat 1:1 with a random stranger, anonymously, in your DMs with the bot. **18+ only.**

**How to start**
1. Press **Add the bot to your account** (or DM the bot from the member list).
2. In your DMs with the bot, type `/start`.
3. Confirm you're 18+ and accept the rules. Then you're matched.

`/interests` to match on things you like · `/next` to skip · `/stop` to end · `/report` if something's wrong.

This server is for help and friendly SFW chat. **Adult content stays in the 1:1 chats**, between two people who both turned on Adult mode.

## Rules (📜・rules)

**The rules**

**1. 18+ only.** Under 18? You'll be banned. If someone tells you they're under 18, stop and `/report`.
**2. Zero tolerance for anything sexual involving minors**, including drawings and roleplay. We report it to the police (Kripos) and NCMEC.
**3. Consent.** Adult content only in Adult mode, with people who opted in. No means no. Never share intimate images of anyone else.
**4. Be decent.** No threats, harassment, hate, scams, spam, ads or doxxing. No IP-logger links.
**5. Stay safe.** Don't share your real name, address, socials or face unless you're sure. Staff never ask for passwords.
**6. This server is SFW.** No explicit content, hookup requests or socials in server channels.

Breaking these gets you suspended or banned, here and in the bot.

## Announcement template (📣・announcements)

**🛠️ Update: <what changed>**
<One or two sentences on what's new and why it helps.>
<If anything needs the reader to act: the one thing to do.>
— The RandomChat team

## Bot message style (embeds)

Every bot message is a Discord embed: a coloured stripe on the left, a short title, and two to five lines of text. The stripe colour tells people what kind of message it is at a glance:

| Stripe | Colour | Used for | Example title |
| --- | --- | --- | --- |
| Coral | `#FF6B57` | Normal info, the rules, help | Looking for a stranger… |
| Mint | `#2EC4A6` | Good news: connected, saved | Stranger connected |
| Sun | `#FFC145` | Something didn't go through | Not sent |
| Slate | `#6B6680` | Neutral, chat ended | Chat ended |
| Alert red | `#D7263D` | Bans, reports, child safety | Report this stranger |

Writing rules for embeds:
- Title: 1 to 4 words, sentence case, no full stop.
- Body: say what happened, then what the person can do. Commands in `code` style.
- Buttons: verbs ("Find a stranger", "Next", "Report"). Green for the main action, red only for Report and Stop, grey for the rest.
- One emoji at most, and never in safety messages.

These colours are already in the bot's code (`COLORS` in `apps/bot/src/discord/ui.ts`), so after this update is merged and you press **Restart** in Wispbyte, the bot uses them.
