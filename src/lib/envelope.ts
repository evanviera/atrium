import { ed25519, x25519 } from "@noble/curves/ed25519.js";
import { xchacha20poly1305 } from "@noble/ciphers/chacha.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, hexToBytes, randomBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import type { AtriumEvent } from "./events";
import { verifyEvent } from "./events.js";

// What travels through the relay. The relay sees only who sent it (a public
// key), which relay room it belongs to, who it is for (DMs) and a sealed box.
// It checks the sender's signature and forwards; it can't read the box.
//
// Channel events are sealed with the workspace key (shared by invite link).
// DMs are sealed with a key only the two people can work out (X25519 from
// their device keys), and the relay delivers them only to those two.

export interface Envelope {
  v: 1;
  /** Relay room, derived from the workspace key so the relay never learns the workspace. */
  room: string;
  /** Sender's device public key, hex. */
  from: string;
  /** For DMs: the recipient's public key. Absent for channel events. */
  to?: string;
  at: number;
  /** base64 of nonce (24 bytes) + ciphertext. */
  box: string;
  /** sha256 of the fields above, hex. */
  id: string;
  /** Sender's signature of id, hex. */
  sig: string;
}

export function b64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export function unb64(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

export function b64url(bytes: Uint8Array): string {
  return b64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function unb64url(s: string): Uint8Array {
  const pad = s.length % 4 === 0 ? "" : "=".repeat(4 - (s.length % 4));
  return unb64(s.replace(/-/g, "+").replace(/_/g, "/") + pad);
}

export function newWorkspaceKey(): string {
  return bytesToHex(randomBytes(32));
}

/** The relay room for a workspace: a hash of its key. */
export function relayRoom(workspaceKeyHex: string): string {
  return bytesToHex(sha256(utf8ToBytes(`atrium-room:${workspaceKeyHex}`))).slice(0, 32);
}

/** The key two devices share for DMs, from X25519 on their Ed25519 keys. */
export function dmKey(mySecretHex: string, theirPubHex: string): string {
  const shared = x25519.getSharedSecret(ed25519.utils.toMontgomerySecret(hexToBytes(mySecretHex)), ed25519.utils.toMontgomery(hexToBytes(theirPubHex)));
  return bytesToHex(sha256(new Uint8Array([...utf8ToBytes("atrium-dm:"), ...shared])));
}

function envelopeId(e: Pick<Envelope, "room" | "from" | "to" | "at" | "box">): string {
  return bytesToHex(sha256(utf8ToBytes(JSON.stringify([1, e.room, e.from, e.to ?? "", e.at, e.box]))));
}

export function seal(event: AtriumEvent, keyHex: string, room: string, secretHex: string, to?: string): Envelope {
  const nonce = randomBytes(24);
  const ct = xchacha20poly1305(hexToBytes(keyHex), nonce).encrypt(utf8ToBytes(JSON.stringify(event)));
  const box = new Uint8Array(nonce.length + ct.length);
  box.set(nonce);
  box.set(ct, nonce.length);
  const base = { room, from: bytesToHex(ed25519.getPublicKey(hexToBytes(secretHex))), ...(to ? { to } : {}), at: Date.now(), box: b64(box) };
  const id = envelopeId(base);
  const sig = bytesToHex(ed25519.sign(hexToBytes(id), hexToBytes(secretHex)));
  return { v: 1, ...base, id, sig };
}

/** Used by the relay too: is this a well-formed envelope signed by `from`? */
export function verifyEnvelope(e: unknown): e is Envelope {
  if (!e || typeof e !== "object") return false;
  const v = e as Envelope;
  if (v.v !== 1 || typeof v.room !== "string" || typeof v.from !== "string" || typeof v.box !== "string") return false;
  if (v.to !== undefined && (typeof v.to !== "string" || !/^[0-9a-f]{64}$/.test(v.to))) return false;
  if (typeof v.at !== "number" || !/^[0-9a-f]{64}$/.test(v.from) || v.box.length > 200_000) return false;
  if (envelopeId(v) !== v.id) return false;
  try {
    return ed25519.verify(hexToBytes(v.sig), hexToBytes(v.id), hexToBytes(v.from));
  } catch {
    return false;
  }
}

/** Open a sealed envelope. Null if the key is wrong, the event's signature
 *  fails, or the event's author isn't the envelope's sender. */
export function open(env: Envelope, keyHex: string): AtriumEvent | null {
  try {
    const box = unb64(env.box);
    const plain = xchacha20poly1305(hexToBytes(keyHex), box.subarray(0, 24)).decrypt(box.subarray(24));
    const event = JSON.parse(new TextDecoder().decode(plain));
    if (!verifyEvent(event) || event.pubkey !== env.from) return null;
    return event;
  } catch {
    return null;
  }
}

/** The signed hello a client sends when it connects, proving it holds its key. */
export interface Hello {
  t: "hello";
  room: string;
  pubkey: string;
  at: number;
  /** Relay sequence number of the last envelope this device has seen. */
  after: number;
  sig: string;
}

function helloBytes(h: Pick<Hello, "room" | "pubkey" | "at">): Uint8Array {
  return sha256(utf8ToBytes(`atrium-hello:${h.room}:${h.pubkey}:${h.at}`));
}

export function signHello(room: string, secretHex: string, pubkey: string, after: number): Hello {
  const at = Date.now();
  const sig = bytesToHex(ed25519.sign(helloBytes({ room, pubkey, at }), hexToBytes(secretHex)));
  return { t: "hello", room, pubkey, at, after, sig };
}

/** Hellos older than five minutes are refused, so a captured one can't be replayed later. */
export function verifyHello(h: Hello, now = Date.now()): boolean {
  if (!h || h.t !== "hello" || typeof h.room !== "string" || typeof h.pubkey !== "string" || typeof h.at !== "number") return false;
  if (Math.abs(now - h.at) > 5 * 60_000) return false;
  try {
    return ed25519.verify(hexToBytes(h.sig), helloBytes(h), hexToBytes(h.pubkey));
  } catch {
    return false;
  }
}
