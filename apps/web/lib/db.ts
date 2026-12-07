import "server-only";
import { getPrisma } from "@stranger-chat/db";

export const db = () => getPrisma();
