import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Backend } from "../../src/lib/backend";
import { newWorkspaceKey, relayRoom } from "../../src/lib/envelope";
import { newSecret, publicKeyOf } from "../../src/lib/events";
import { Session } from "../../src/lib/session";
import { handleMessage, MemoryStore, type Connection } from "../../relay/core";

/** A relay in memory, and a WebSocket that talks to it and can be cut. */
const store = new MemoryStore();
let room = "";
let up = true;
let answering = true;
const conns = new Map<FakeSocket, Connection>();

class FakeSocket {
  static OPEN = 1;
  readyState = 0;
  onopen: (() => void) | null = null;
  onmessage: ((m: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor() {
    queueMicrotask(() => {
      if (!up) return this.close();
      this.readyState = 1;
      conns.set(this, { pubkey: null, send: (data) => answering && this.onmessage?.({ data }), close: () => this.close() });
      this.onopen?.();
    });
  }
  send(data: string) {
    const conn = conns.get(this);
    if (answering && conn) void handleMessage(room, conn, data, store, () => [...conns.values()], Date.now());
  }
  close() {
    if (this.readyState === 3) return;
    this.readyState = 3;
    conns.delete(this);
    this.onclose?.();
  }
}

const backend = { readCache: async () => "", appendCache: async () => {} } as unknown as Backend;

function start() {
  const secret = newSecret();
  const key = newWorkspaceKey();
  room = relayRoom(key);
  const session = new Session(backend, { id: "w", name: "Studio", key, relay: "ws://relay", folder: null, relaySeq: 0 } as never, secret, () => {});
  return { session, me: publicKeyOf(secret) };
}

describe("staying connected", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("WebSocket", FakeSocket);
    vi.stubGlobal("fetch", async () => Promise.reject(new Error("offline")));
    store.items = [];
    conns.clear();
    up = answering = true;
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("sends what you wrote offline, even an hour later", async () => {
    const { session, me } = start();
    await session.start();
    await vi.advanceTimersByTimeAsync(10);
    expect(session.status).toBe("live");
    expect([...session.here]).toEqual([me]);

    up = false;
    for (const s of [...conns.keys()]) s.close();
    expect(session.status).toBe("offline");
    expect(session.here.size).toBe(0);
    await session.publish({ kind: "message", room: "general", content: "written on the train" });
    expect(session.pending.size).toBe(1);

    await vi.advanceTimersByTimeAsync(60 * 60_000);
    up = true;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(session.status).toBe("live");
    expect(store.items).toHaveLength(1);
    expect(session.pending.size).toBe(0);
    session.stop();
  });

  it("notices a connection that died without closing", async () => {
    const { session } = start();
    await session.start();
    await vi.advanceTimersByTimeAsync(10);
    answering = false;
    await session.publish({ kind: "message", room: "general", content: "into the void" });
    await vi.advanceTimersByTimeAsync(56_000);
    expect(session.status).not.toBe("live");
    answering = true;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(session.status).toBe("live");
    expect(store.items).toHaveLength(1);
    expect(session.pending.size).toBe(0);
    session.stop();
  });
});
