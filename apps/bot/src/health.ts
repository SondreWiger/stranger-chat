import { createServer, type Server } from "node:http";

/**
 * Tiny HTTP server. Koyeb's free instance needs a web port and sleeps after an hour without
 * inbound traffic, so an uptime monitor pings /health every few minutes.
 */
export function startHealthServer(port: number, status: () => { ready: boolean; [k: string]: unknown }): Server {
  const server = createServer((req, res) => {
    if (req.url === "/health" || req.url === "/") {
      const s = status();
      res.writeHead(s.ready ? 200 : 503, { "content-type": "application/json", "cache-control": "no-store" });
      res.end(JSON.stringify(s));
      return;
    }
    res.writeHead(404).end();
  });
  server.listen(port);
  return server;
}
