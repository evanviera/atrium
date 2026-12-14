import { WebSocketServer, type WebSocket } from "ws";
import type { Connection } from "./core";
import { handleMessage, MemoryStore } from "./core.js";

// A local relay for development and the e2e tests: `npm run dev:relay`.
// Same rules as the Cloudflare relay, kept in memory.

const port = Number(process.env.PORT ?? 8787);
const rooms = new Map<string, { store: MemoryStore; conns: Set<Connection> }>();
const wss = new WebSocketServer({ port });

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
  ws.on("close", () => room.conns.delete(conn));
});

console.log(`Atrium dev relay on ws://127.0.0.1:${port}`);
