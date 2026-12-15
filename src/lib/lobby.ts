import { xchacha20poly1305 } from "@noble/ciphers/chacha.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, hexToBytes, randomBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import type { AtriumEvent } from "./events";
import { publicKeyOf, signEvent, tag } from "./events.js";
import type { Envelope } from "./envelope";
import { b64, dmKey, open, seal, signHello, unb64 } from "./envelope.js";
import type { Attestation } from "./account";
import { verifyAttestation } from "./account.js";
import type { WorkspaceView } from "./state";

// Joining by signing in. A computer that signed in, and was invited by
// email (or belongs to someone already here), asks to join in the
// workspace's lobby: a relay room named from the workspace id. Any
// teammate's computer that's online checks the request and answers with the
// workspace key, sealed for that one computer.

export const LOBBY = "lobby";
/** Requests older than this are left alone (the relay keeps 3 days). */
export const REQUEST_MS = 15 * 60_000;

export function lobbyRoom(workspaceId: string): string {
  return bytesToHex(sha256(utf8ToBytes(`atrium-lobby:${workspaceId}`))).slice(0, 32);
}

function lobbyKey(workspaceId: string): string {
  return bytesToHex(sha256(utf8ToBytes(`atrium-lobby-key:${workspaceId}`)));
}

export function joinRequest(secret: string, att: Attestation, name: string): AtriumEvent {
  return signEvent({ kind: "join", room: LOBBY, content: name.slice(0, 60), tags: [["acct", JSON.stringify(att)]] }, secret);
}

export function joinAnswer(secret: string, device: string, key: string, epoch: number): AtriumEvent {
  const nonce = randomBytes(24);
  const ct = xchacha20poly1305(hexToBytes(dmKey(secret, device)), nonce).encrypt(hexToBytes(key));
  return signEvent({ kind: "join", room: LOBBY, content: b64(new Uint8Array([...nonce, ...ct])), tags: [["for", device], ["epoch", String(epoch)]] }, secret);
}

export function openAnswer(e: AtriumEvent, secret: string): { key: string; epoch: number } | null {
  if (e.kind !== "join" || tag(e, "for") !== publicKeyOf(secret)) return null;
  try {
    const box = unb64(e.content);
    const key = xchacha20poly1305(hexToBytes(dmKey(secret, e.pubkey)), box.subarray(0, 24)).decrypt(box.subarray(24));
    const epoch = Number(tag(e, "epoch")) || 0;
    return key.length === 32 ? { key: bytesToHex(key), epoch } : null;
  } catch {
    return null;
  }
}

/** Should this computer let the request in? Its email must be invited by an
 *  admin, or belong to someone already here who hasn't been removed. */
export function mayJoin(e: AtriumEvent, view: WorkspaceView, relayKey: string | null, now = Date.now()): boolean {
  if (e.kind !== "join" || tag(e, "for") || Math.abs(now - e.at) > REQUEST_MS) return false;
  let att: unknown;
  try {
    att = JSON.parse(tag(e, "acct") ?? "");
  } catch {
    return false;
  }
  if (!verifyAttestation(att, relayKey, e.pubkey)) return false;
  if (view.members.unlinked.has(e.pubkey)) return false;
  const email = att.email;
  for (const [person, mail] of view.emails) if (mail === email) return !view.members.removed.has(person);
  return view.members.invited.has(email);
}

/** A small connection to a workspace's lobby. */
export class LobbyClient {
  private ws: WebSocket | null = null;
  private stopped = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private ready = false;
  private queue: AtriumEvent[] = [];
  private room: string;
  private key: string;
  private me: string;

  constructor(
    private relay: string,
    workspaceId: string,
    private secret: string,
    private onEvent: (e: AtriumEvent) => void
  ) {
    this.room = lobbyRoom(workspaceId);
    this.key = lobbyKey(workspaceId);
    this.me = publicKeyOf(secret);
    this.connect();
  }

  private connect() {
    if (this.stopped) return;
    let ws: WebSocket;
    try {
      ws = new WebSocket(`${this.relay.replace(/\/$/, "")}/room/${this.room}`);
    } catch {
      this.retry();
      return;
    }
    this.ws = ws;
    this.ready = false;
    ws.onopen = () => ws.send(JSON.stringify(signHello(this.room, this.secret, this.me, 0)));
    ws.onmessage = (m) => {
      let msg: { t: string; env?: Envelope };
      try {
        msg = JSON.parse(String(m.data));
      } catch {
        return;
      }
      if (msg.t === "ready") {
        this.ready = true;
        for (const e of this.queue.splice(0)) this.send(e);
      } else if (msg.t === "env" && msg.env && msg.env.from !== this.me) {
        const e = open(msg.env, this.key);
        if (e && e.room === LOBBY && e.kind === "join") this.onEvent(e);
      }
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.retry();
    };
    ws.onerror = () => ws.close();
  }

  private retry() {
    if (this.stopped || this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.connect();
    }, 4000);
  }

  send(e: AtriumEvent) {
    if (this.ws && this.ready && this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ t: "pub", env: seal(e, this.key, this.room, this.secret) }));
    else this.queue.push(e);
  }

  stop() {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.ws?.close();
  }
}
