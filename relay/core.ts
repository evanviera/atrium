import type { Envelope, Hello } from "../src/lib/envelope";
import { verifyEnvelope, verifyHello } from "../src/lib/envelope.js";

// The relay's whole job, shared by the Cloudflare Worker (relay/worker.ts)
// and the local dev server (relay/dev-server.ts). It checks signatures,
// forwards sealed envelopes to the other people connected to a room, and
// keeps a short buffer for people who are offline. It never sees message text.

/** How long the relay keeps envelopes for people who are offline. */
export const BUFFER_DAYS = 3;
export const BUFFER_MS = BUFFER_DAYS * 24 * 60 * 60 * 1000;
/** Per room, so one busy or abusive room can't fill the relay. */
export const BUFFER_MAX = 20_000;
/** The relay stamps envelopes with its own clock; at most this far from it is accepted. */
const MAX_SKEW_MS = 10 * 60_000;

export interface Stored {
  seq: number;
  /** Relay time it arrived, for expiry. */
  rt: number;
  env: Envelope;
}

export interface Connection {
  send(data: string): void;
  close(code: number, reason: string): void;
  /** Set once the hello checks out. */
  pubkey: string | null;
  /** When its last ping came (ms), if it has sent any. */
  seen?: number | null;
}

/** Apps ping so a computer that went to sleep doesn't look online forever.
 *  On Cloudflare the runtime answers these without waking the room. */
export const PING = '{"t":"ping"}';
export const PONG = '{"t":"pong"}';
/** No ping for this long: the computer is gone, even if the socket never closed. */
export const GONE_MS = 150_000;

/** Tell everyone in the room which keys are connected. The relay knows this
 *  anyway; it's never stored. */
export function sendPresence(conns: Connection[]): void {
  const who = [...new Set(conns.flatMap((c) => (c.pubkey ? [c.pubkey] : [])))].sort();
  const out = JSON.stringify({ t: "here", who });
  for (const c of conns) {
    if (!c.pubkey) continue;
    try {
      c.send(out);
    } catch {
      // gone; its close follows
    }
  }
}

/** Close connections that stopped pinging. True if any were dropped. */
export function dropGone(conns: Connection[], now: number): boolean {
  let dropped = false;
  for (const c of conns) {
    if (!c.pubkey || !c.seen || now - c.seen < GONE_MS) continue;
    c.pubkey = null;
    dropped = true;
    try {
      c.close(4008, "Gone quiet");
    } catch {
      // already closed
    }
  }
  return dropped;
}

export interface RoomStore {
  append(env: Envelope, rt: number): Promise<number>;
  after(seq: number): Promise<Stored[]>;
  lastSeq(): Promise<number>;
}

/** Who should get an envelope: everyone for channel events; only the two people for a DM. */
export function deliverTo(env: Envelope, pubkey: string | null): boolean {
  if (!pubkey) return false;
  return !env.to || env.to === pubkey || env.from === pubkey;
}

export async function handleMessage(room: string, conn: Connection, data: string, store: RoomStore, everyone: () => Connection[], now = Date.now()): Promise<void> {
  let msg: { t?: string; env?: unknown } & Partial<Omit<Hello, "t">>;
  try {
    msg = JSON.parse(data);
  } catch {
    conn.send(JSON.stringify({ t: "error", msg: "Bad JSON" }));
    return;
  }
  if (msg.t === "ping") {
    conn.seen = now;
    conn.send(PONG);
    return;
  }
  // Someone came back to their window: is everyone who looked online still there?
  if (msg.t === "who") {
    if (conn.pubkey && dropGone(everyone().filter((c) => c !== conn), now)) sendPresence(everyone());
    return;
  }
  if (msg.t === "hello") {
    if (msg.room !== room || !verifyHello(msg as Hello, now)) {
      conn.close(4001, "Bad hello");
      return;
    }
    conn.pubkey = msg.pubkey!;
    const after = typeof msg.after === "number" && msg.after >= 0 ? msg.after : 0;
    for (const s of await store.after(after)) {
      if (deliverTo(s.env, conn.pubkey)) conn.send(JSON.stringify({ t: "env", seq: s.seq, env: s.env }));
    }
    dropGone(everyone().filter((c) => c !== conn), now);
    sendPresence(everyone());
    conn.send(JSON.stringify({ t: "ready", seq: await store.lastSeq() }));
    return;
  }
  if (msg.t === "pub") {
    if (!conn.pubkey) {
      conn.send(JSON.stringify({ t: "error", msg: "Say hello first" }));
      return;
    }
    const env = msg.env;
    if (!verifyEnvelope(env) || env.room !== room || env.from !== conn.pubkey || Math.abs(env.at - now) > MAX_SKEW_MS) {
      conn.send(JSON.stringify({ t: "error", msg: "Bad envelope" }));
      return;
    }
    const seq = await store.append(env, now);
    const out = JSON.stringify({ t: "env", seq, env });
    for (const other of everyone()) {
      if (other !== conn && deliverTo(env, other.pubkey)) {
        try {
          other.send(out);
        } catch {
          // gone; it will catch up from the buffer
        }
      }
    }
    conn.send(JSON.stringify({ t: "ok", id: env.id, seq }));
  }
}

/** A buffer in memory: for the dev server and tests. */
export class MemoryStore implements RoomStore {
  items: Stored[] = [];
  seq = 0;
  async append(env: Envelope, rt: number) {
    this.seq += 1;
    this.items.push({ seq: this.seq, rt, env });
    this.prune(rt);
    return this.seq;
  }
  async after(seq: number) {
    return this.items.filter((s) => s.seq > seq);
  }
  async lastSeq() {
    return this.seq;
  }
  prune(now: number) {
    this.items = this.items.filter((s) => now - s.rt < BUFFER_MS).slice(-BUFFER_MAX);
  }
}
