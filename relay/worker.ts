import type { Envelope } from "../src/lib/envelope";
import type { Connection, RoomStore, Stored } from "./core";
import { BUFFER_MAX, BUFFER_MS, handleMessage } from "./core.js";

// Atrium's relay on Cloudflare: one Durable Object per workspace room. It
// uses the WebSocket hibernation API, so an idle room costs nothing.
// Deploy: `cd relay && npx wrangler deploy` (see relay/README.md).

interface Env {
  ROOMS: DurableObjectNamespace;
}

const ROOM_PATH = /^\/room\/([0-9a-f]{32})$/;

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const m = ROOM_PATH.exec(url.pathname);
    if (!m) return new Response("Atrium relay. It forwards sealed messages and keeps nothing for long.\n", { headers: { "content-type": "text/plain" } });
    if (request.headers.get("upgrade") !== "websocket") return new Response("Expected a WebSocket", { status: 426 });
    return env.ROOMS.get(env.ROOMS.idFromName(m[1])).fetch(request);
  }
};

const key = (seq: number) => `e:${String(seq).padStart(12, "0")}`;

export class Room implements DurableObject {
  private room = "";

  constructor(private state: DurableObjectState, _env: Env) {}

  private store(): RoomStore {
    const storage = this.state.storage;
    return {
      async append(env: Envelope, rt: number) {
        const seq = ((await storage.get<number>("seq")) ?? 0) + 1;
        await storage.put({ seq, [key(seq)]: { seq, rt, env } satisfies Stored });
        return seq;
      },
      async after(seq: number) {
        const list = await storage.list<Stored>({ prefix: "e:", start: key(seq + 1) });
        return [...list.values()];
      },
      async lastSeq() {
        return (await storage.get<number>("seq")) ?? 0;
      }
    };
  }

  private conn(ws: WebSocket): Connection {
    return {
      send: (d) => ws.send(d),
      close: (code, reason) => ws.close(code, reason),
      get pubkey() {
        return (ws.deserializeAttachment() as { pubkey?: string } | null)?.pubkey ?? null;
      },
      set pubkey(v) {
        ws.serializeAttachment({ pubkey: v });
      }
    };
  }

  async fetch(request: Request): Promise<Response> {
    this.room = ROOM_PATH.exec(new URL(request.url).pathname)![1];
    await this.state.storage.put("room", this.room);
    const pair = new WebSocketPair();
    this.state.acceptWebSocket(pair[1]);
    if ((await this.state.storage.getAlarm()) == null) await this.state.storage.setAlarm(Date.now() + 6 * 3600_000);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer): Promise<void> {
    if (typeof data !== "string") return;
    this.room ||= (await this.state.storage.get<string>("room")) ?? "";
    await handleMessage(this.room, this.conn(ws), data, this.store(), () => this.state.getWebSockets().map((w) => this.conn(w)));
  }

  async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    try {
      ws.close(code, "bye");
    } catch {
      // already closed
    }
  }

  /** Drop envelopes past the buffer window (or past the size cap). */
  async alarm(): Promise<void> {
    const storage = this.state.storage;
    const all = await storage.list<Stored>({ prefix: "e:" });
    const now = Date.now();
    const old: string[] = [];
    let keep = all.size;
    for (const [k, v] of all) {
      if (now - v.rt >= BUFFER_MS || keep > BUFFER_MAX) {
        old.push(k);
        keep -= 1;
      }
    }
    for (let i = 0; i < old.length; i += 128) await storage.delete(old.slice(i, i + 128));
    await storage.setAlarm(now + 6 * 3600_000);
  }
}
