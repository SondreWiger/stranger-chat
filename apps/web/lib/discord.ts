import "server-only";

/** DMs a user through the bot (used to tell people the outcome of their appeal). Best effort. */
export async function dmUser(userId: string, content: string): Promise<boolean> {
  const token = process.env.DISCORD_BOT_TOKEN;
  if (!token) return false;
  const headers = { Authorization: `Bot ${token}`, "Content-Type": "application/json" };
  const ch = await fetch("https://discord.com/api/v10/users/@me/channels", {
    method: "POST",
    headers,
    body: JSON.stringify({ recipient_id: userId }),
  });
  if (!ch.ok) return false;
  const { id } = (await ch.json()) as { id: string };
  const msg = await fetch(`https://discord.com/api/v10/channels/${id}/messages`, {
    method: "POST",
    headers,
    body: JSON.stringify({ content, allowed_mentions: { parse: [] } }),
  });
  return msg.ok;
}
