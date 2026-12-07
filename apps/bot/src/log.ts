type Level = "debug" | "info" | "warn" | "error";

function write(level: Level, msg: string, data?: Record<string, unknown>) {
  const line = JSON.stringify({ t: new Date().toISOString(), level, msg, ...data });
  if (level === "error" || level === "warn") console.error(line);
  else console.log(line);
}

/** Minimal structured logger. Never log message content or usernames. */
export const log = {
  debug: (msg: string, data?: Record<string, unknown>) => {
    if (process.env.LOG_LEVEL === "debug") write("debug", msg, data);
  },
  info: (msg: string, data?: Record<string, unknown>) => write("info", msg, data),
  warn: (msg: string, data?: Record<string, unknown>) => write("warn", msg, data),
  error: (msg: string, data?: Record<string, unknown>) => write("error", msg, data),
};

export function errInfo(err: unknown): Record<string, unknown> {
  if (err instanceof Error) return { err: err.message, code: (err as { code?: unknown }).code };
  return { err: String(err) };
}
