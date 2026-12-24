import { createServer } from "node:http";
import { WebSocketServer, type WebSocket } from "ws";
import { bytesToHex, randomBytes } from "@noble/hashes/utils.js";
import type { Connection } from "./core";
import { handleMessage, MemoryStore, sendPresence } from "./core.js";
import { Accounts, accountsResponse } from "./accounts.js";

// A local relay for development and the e2e tests: `npm run dev:relay`.
// Same rules as the Cloudflare relay, kept in memory. Sign-in codes are
// printed here instead of emailed, and the tests read them from /dev/mail.

const port = Number(process.env.PORT ?? 8787);
const rooms = new Map<string, { store: MemoryStore; conns: Set<Connection> }>();
const kv = new Map<string, unknown>();
const mail: { to: string; subject: string; text: string }[] = [];
const accounts = new Accounts(
  { get: async <T>(k: string) => kv.get(k) as T | undefined, put: async (k, v) => void kv.set(k, structuredClone(v)), delete: async (k) => void kv.delete(k) },
  {
    async send(to, subject, text) {
      mail.push({ to, subject, text });
      console.log(`Mail to ${to}: ${subject}`);
    }
  },
  bytesToHex(randomBytes(32))
);

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://127.0.0.1:${port}`);
  if (url.pathname === "/dev/mail") {
    res.writeHead(200, { "content-type": "application/json", "access-control-allow-origin": "*" });
    res.end(JSON.stringify(mail.filter((m) => m.to === url.searchParams.get("to"))));
    return;
  }
  if (!url.pathname.startsWith("/auth/")) {
    res.writeHead(404).end();
    return;
  }
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const body = req.method === "POST" ? Buffer.concat(chunks).toString() : undefined;
  const out = await accountsResponse(accounts, new Request(url, { method: req.method, body, headers: { "content-type": "application/json" } }));
  res.writeHead(out.status, Object.fromEntries(out.headers));
  res.end(await out.text());
});

const wss = new WebSocketServer({ server });

wss.on("connection", (ws: WebSocket, req) => {
  const m = /^\/room\/([0-9a-f]{32})$/.exec(req.url ?? "");
  if (!m) {
    ws.close(4004, "No such room");
    return;
  }
  const name = m[1];
  const room = rooms.get(name) ?? { store: new MemoryStore(), conns: new Set<Connection>() };
  rooms.set(name, room);
  const conn: Connection = { send: (d) => ws.send(d), close: (c, r) => ws.close(c, r), pubkey: null };
  room.conns.add(conn);
  // One message at a time per socket, in order.
  let chain = Promise.resolve();
  ws.on("message", (data) => {
    chain = chain.then(() => handleMessage(name, conn, String(data), room.store, () => [...room.conns]));
  });
  ws.on("close", () => {
    room.conns.delete(conn);
    sendPresence([...room.conns]);
  });
});

server.listen(port, () => console.log(`Atrium dev relay on ws://127.0.0.1:${port}`));
