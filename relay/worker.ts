import type { Envelope } from "../src/lib/envelope";
import type { Connection, RoomStore, Stored } from "./core";
import { BUFFER_MAX, BUFFER_MS, handleMessage, PING, PONG, sendPresence } from "./core.js";
import { Accounts, accountsResponse, type Mailer } from "./accounts.js";

// Atrium's relay on Cloudflare: one Durable Object per workspace room. It
// uses the WebSocket hibernation API, so an idle room costs nothing.
// Deploy: `cd relay && npx wrangler deploy` (see relay/README.md).

interface Env {
  ROOMS: DurableObjectNamespace;
  ACCOUNTS: DurableObjectNamespace;
  /** Secrets (wrangler secret put): the account service's Ed25519 key (64 hex), and Resend's API key for code emails. */
  ACCOUNT_SIGNING_KEY?: string;
  RESEND_API_KEY?: string;
  /** Who code emails come from, e.g. "Atrium <sign-in@forme.md>" (wrangler.toml [vars]). */
  MAIL_FROM?: string;
}

const ROOM_PATH = /^\/room\/([0-9a-f]{32})$/;

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    // Sign-in: one Durable Object holds every account.
    if (url.pathname.startsWith("/auth/")) return env.ACCOUNTS.get(env.ACCOUNTS.idFromName("accounts")).fetch(request);
    const m = ROOM_PATH.exec(url.pathname);
    if (!m) return new Response("Atrium relay. It forwards sealed messages and keeps nothing for long.\n", { headers: { "content-type": "text/plain" } });
    if (request.headers.get("upgrade") !== "websocket") return new Response("Expected a WebSocket", { status: 426 });
    return env.ROOMS.get(env.ROOMS.idFromName(m[1])).fetch(request);
  }
};

const key = (seq: number) => `e:${String(seq).padStart(12, "0")}`;

export class Room implements DurableObject {
  private room = "";

  constructor(private state: DurableObjectState, _env: Env) {
    // Pings are answered without waking the room.
    state.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG));
  }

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
    const { state } = this;
    return {
      send: (d) => ws.send(d),
      close: (code, reason) => ws.close(code, reason),
      get pubkey() {
        return (ws.deserializeAttachment() as { pubkey?: string } | null)?.pubkey ?? null;
      },
      set pubkey(v) {
        ws.serializeAttachment({ pubkey: v });
      },
      get seen() {
        return state.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? null;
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
    this.left(ws);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    this.left(ws);
  }

  /** Someone disconnected: tell the others. */
  private left(ws: WebSocket) {
    sendPresence(this.state.getWebSockets().filter((w) => w !== ws).map((w) => this.conn(w)));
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

/** The account service (relay/accounts.ts) on Durable Object storage, sending codes with Resend. */
export class AccountService implements DurableObject {
  constructor(
    private state: DurableObjectState,
    private env: Env
  ) {}

  async fetch(request: Request): Promise<Response> {
    const { ACCOUNT_SIGNING_KEY: key, RESEND_API_KEY: resend, MAIL_FROM: from } = this.env;
    if (!key || !/^[0-9a-f]{64}$/.test(key) || !resend) return Response.json({ error: "Email sign-in isn't set up on this relay yet." }, { status: 503, headers: { "access-control-allow-origin": "*" } });
    const mailer: Mailer = {
      async send(to, subject, text) {
        const res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          // Resend rejects requests with no User-Agent (403 error 1010), and Workers send none.
          headers: { authorization: `Bearer ${resend}`, "content-type": "application/json", "user-agent": "atrium-relay/1.0" },
          body: JSON.stringify({ from: from ?? "Atrium <sign-in@forme.md>", to: [to], subject, text })
        });
        if (!res.ok) {
          console.error("Resend refused the email", res.status, (await res.text()).slice(0, 300));
          throw new Error("Couldn't send the email. Try again in a minute.");
        }
      }
    };
    const storage = this.state.storage;
    const accounts = new Accounts({ get: (k) => storage.get(k), put: (k, v) => storage.put(k, v), delete: async (k) => void (await storage.delete(k)) }, mailer, key);
    return accountsResponse(accounts, request);
  }
}
