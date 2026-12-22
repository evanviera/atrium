import { ed25519 } from "@noble/curves/ed25519.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, hexToBytes, utf8ToBytes } from "@noble/hashes/utils.js";

// One signed event format for everything people do in Atrium: messages,
// edits, deletes, reactions, channel changes, profiles and "now" lines.
// Borrowed from Nostr: the id is the hash of the event's fields, and the
// author's device key signs that id, so anyone holding a copy (the relay, a
// teammate, the shared folder) can check who wrote it.

export type Kind = "message" | "edit" | "delete" | "react" | "now" | "channel" | "profile" | "link" | "member" | "key" | "join" | "emoji";

export const KINDS: readonly Kind[] = ["message", "edit", "delete", "react", "now", "channel", "profile", "link", "member", "key", "join", "emoji"];

/** Workspace-level events (channels and profiles) live in this room. */
export const WORKSPACE_ROOM = "workspace";

export interface AtriumEvent {
  /** sha256 of the canonical form, hex. */
  id: string;
  /** Author's device public key (Ed25519), hex. */
  pubkey: string;
  /** Milliseconds since the epoch, from the author's clock. */
  at: number;
  kind: Kind;
  /** A channel id, "workspace", or "dm:<pubkey>:<pubkey>" (sorted). */
  room: string;
  tags: string[][];
  content: string;
  /** Ed25519 signature of the id bytes, hex. */
  sig: string;
}

export type Draft = Pick<AtriumEvent, "kind" | "room" | "content"> & { tags?: string[][]; at?: number };

export function canonical(e: Pick<AtriumEvent, "pubkey" | "at" | "kind" | "room" | "tags" | "content">): string {
  return JSON.stringify([0, e.pubkey, e.at, e.kind, e.room, e.tags, e.content]);
}

export function eventId(e: Pick<AtriumEvent, "pubkey" | "at" | "kind" | "room" | "tags" | "content">): string {
  return bytesToHex(sha256(utf8ToBytes(canonical(e))));
}

export function publicKeyOf(secretHex: string): string {
  return bytesToHex(ed25519.getPublicKey(hexToBytes(secretHex)));
}

export function newSecret(): string {
  return bytesToHex(ed25519.utils.randomSecretKey());
}

export function signEvent(draft: Draft, secretHex: string): AtriumEvent {
  const pubkey = publicKeyOf(secretHex);
  const base = { pubkey, at: draft.at ?? Date.now(), kind: draft.kind, room: draft.room, tags: draft.tags ?? [], content: draft.content };
  const id = eventId(base);
  const sig = bytesToHex(ed25519.sign(hexToBytes(id), hexToBytes(secretHex)));
  return { id, ...base, sig };
}

const HEX64 = /^[0-9a-f]{64}$/;
const HEX128 = /^[0-9a-f]{128}$/;

/** Shape check plus id and signature check. Anything that fails is ignored. */
export function verifyEvent(e: unknown): e is AtriumEvent {
  if (!e || typeof e !== "object") return false;
  const v = e as AtriumEvent;
  if (typeof v.id !== "string" || !HEX64.test(v.id)) return false;
  if (typeof v.pubkey !== "string" || !HEX64.test(v.pubkey)) return false;
  if (typeof v.sig !== "string" || !HEX128.test(v.sig)) return false;
  if (typeof v.at !== "number" || !Number.isFinite(v.at)) return false;
  if (!KINDS.includes(v.kind)) return false;
  if (typeof v.room !== "string" || v.room.length === 0 || v.room.length > 200) return false;
  if (typeof v.content !== "string" || v.content.length > 40_000) return false;
  if (JSON.stringify(v.tags ?? []).length > 120_000) return false;
  if (!Array.isArray(v.tags) || !v.tags.every((t) => Array.isArray(t) && t.every((x) => typeof x === "string"))) return false;
  if (eventId(v) !== v.id) return false;
  try {
    return ed25519.verify(hexToBytes(v.sig), hexToBytes(v.id), hexToBytes(v.pubkey));
  } catch {
    return false;
  }
}

export function tag(e: Pick<AtriumEvent, "tags">, name: string): string | undefined {
  return e.tags.find((t) => t[0] === name)?.[1];
}

/** The Forme apps that hand Atrium updates to post as you (["via", "limn"]), and their names. */
export const VIA = { limn: "Limn", cerno: "Cerno" } as const;
export type Via = keyof typeof VIA;

export function viaOf(e: Pick<AtriumEvent, "tags">): Via | undefined {
  const v = tag(e, "via");
  return v === "limn" || v === "cerno" ? v : undefined;
}

export function tagsOf(e: Pick<AtriumEvent, "tags">, name: string): string[] {
  return e.tags.filter((t) => t[0] === name).map((t) => t[1]);
}

export function dmRoom(a: string, b: string): string {
  return a < b ? `dm:${a}:${b}` : `dm:${b}:${a}`;
}

export function isDm(room: string): boolean {
  return room.startsWith("dm:");
}

/** The other person in a DM room (or yourself, in a note-to-self). */
export function dmPeer(room: string, me: string): string {
  const [, a, b] = room.split(":");
  return a === me ? b : a;
}

/** Short device id used in file names: the first 12 hex of the public key. */
export function deviceId(pubkey: string): string {
  return pubkey.slice(0, 12);
}

/** Parse JSON lines, keeping only events whose signature checks out. */
export function parseLines(text: string): AtriumEvent[] {
  const out: AtriumEvent[] = [];
  for (const line of text.split("\n")) {
    const s = line.trim();
    if (!s) continue;
    try {
      const v = JSON.parse(s);
      if (verifyEvent(v)) out.push(v);
    } catch {
      // A half-synced line or someone's hand edit: skip it.
    }
  }
  return out;
}
