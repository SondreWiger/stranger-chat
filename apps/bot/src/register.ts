import { REST, Routes } from "discord.js";
import { commandJson } from "./discord/commands.js";

const token = process.env.DISCORD_TOKEN;
const clientId = process.env.DISCORD_CLIENT_ID;
if (!token || !clientId) throw new Error("DISCORD_TOKEN and DISCORD_CLIENT_ID must be set");

const rest = new REST().setToken(token);
const result = (await rest.put(Routes.applicationCommands(clientId), { body: commandJson })) as unknown[];
console.log(`Registered ${result.length} global commands.`);
