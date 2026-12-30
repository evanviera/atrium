import { ed25519 } from "@noble/curves/ed25519.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, hexToBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { publicKeyOf } from "./events.js";

// Signing in with an email code. The account service (in the relay) checks
// the code and signs an attestation: "this computer's key belongs to this
// email". Teammates' computers check that signature with the relay's public
// key before treating two computers as one person or letting someone in.
// Shared with the relay (relay/accounts.ts).

export interface Attestation {
  v: 1;
  email: string;
  /** The computer's public key. */
  device: string;
  at: number;
  /** The relay's signature. */
  sig: string;
}

/** A workspace on someone's list: made, joined or invited to. No keys. */
export interface SavedWorkspace {
  id: string;
  name: string;
  relay: string;
  owner?: string;
  /** Who invited you, when it's an invite. */
  invitedBy?: string;
}

/** This computer's sign-in, kept in the device config. */
export interface Account {
  email: string;
  att: Attestation;
  /** The account service's public key, from the relay it signed in with. */
  relayKey: string;
  relay: string;
}

export function normalizeEmail(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const e = v.trim().toLowerCase();
  return e.length <= 200 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : null;
}

export function attestationBytes(a: Pick<Attestation, "email" | "device" | "at">): Uint8Array {
  return sha256(utf8ToBytes(`atrium-acct:${a.email}:${a.device}:${a.at}`));
}

export function requestBytes(path: string, rest: Record<string, unknown>): Uint8Array {
  return utf8ToBytes(`atrium-req:${path}:${JSON.stringify(rest)}`);
}

export function validWorkspace(v: unknown): v is SavedWorkspace {
  const w = v as SavedWorkspace;
  return !!w && typeof w.id === "string" && /^[0-9a-f]{8,64}$/.test(w.id) && typeof w.name === "string" && w.name.length <= 60 && typeof w.relay === "string" && /^wss?:\/\//.test(w.relay) && (w.owner === undefined || /^[0-9a-f]{64}$/.test(w.owner));
}

export function verifyAttestation(a: unknown, relayKey: string | null | undefined, device?: string): a is Attestation {
  if (!relayKey || !a || typeof a !== "object") return false;
  const v = a as Attestation;
  if (v.v !== 1 || typeof v.email !== "string" || typeof v.device !== "string" || typeof v.at !== "number" || typeof v.sig !== "string") return false;
  if (device && v.device !== device) return false;
  try {
    return ed25519.verify(hexToBytes(v.sig), attestationBytes(v), hexToBytes(relayKey));
  } catch {
    return false;
  }
}

/** The relay's web address, from its WebSocket address. */
export function relayHttp(relay: string): string {
  return relay.replace(/^ws/, "http").replace(/\/$/, "");
}

function sign(text: string, at: number, secret: string): string {
  return bytesToHex(ed25519.sign(sha256(utf8ToBytes(`${text}:${at}`)), hexToBytes(secret)));
}

export async function postJson<T>(relay: string, path: string, body: Record<string, unknown>): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${relayHttp(relay)}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw new Error("Couldn't reach Atrium's server. Check your connection and try again.");
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error ?? `Something went wrong (${res.status}).`);
  return data;
}

const keys = new Map<string, Promise<string | null>>();

/** The account service's public key on a relay (cached). */
export function relayKeyOf(relay: string): Promise<string | null> {
  let p = keys.get(relay);
  if (!p) {
    p = fetch(`${relayHttp(relay)}/auth/key`)
      .then((r) => r.json() as Promise<{ key?: string }>)
      .then((d) => (typeof d.key === "string" && /^[0-9a-f]{64}$/.test(d.key) ? d.key : null))
      .catch(() => null);
    keys.set(relay, p);
    void p.then((k) => k || keys.delete(relay));
  }
  return p;
}

export function startSignIn(relay: string, email: string) {
  return postJson<{ ok: true }>(relay, "/auth/start", { email });
}

export async function finishSignIn(relay: string, email: string, code: string, secret: string): Promise<{ account: Account; workspaces: SavedWorkspace[] }> {
  const e = normalizeEmail(email)!;
  const c = code.trim();
  const at = Date.now();
  const device = publicKeyOf(secret);
  const res = await postJson<{ att: Attestation; workspaces: SavedWorkspace[] }>(relay, "/auth/verify", { email: e, code: c, device, at, sig: sign(`atrium-signin:${e}:${c}`, at, secret) });
  const relayKey = await relayKeyOf(relay);
  if (!verifyAttestation(res.att, relayKey, device)) throw new Error("The server's answer didn't check out. Try again.");
  return { account: { email: e, att: res.att, relayKey: relayKey!, relay }, workspaces: res.workspaces ?? [] };
}

/** A request signed by this computer, on behalf of its signed-in email. */
export function signedRequest<T>(account: Account, secret: string, path: string, fields: Record<string, unknown>): Promise<T> {
  const rest = { ...fields, att: account.att };
  const at = Date.now();
  const sig = sign(new TextDecoder().decode(requestBytes(path, rest)), at, secret);
  return postJson<T>(account.relay, path, { ...rest, at, sig });
}

export const listWorkspaces = (a: Account, secret: string) => signedRequest<{ workspaces: SavedWorkspace[] }>(a, secret, "/auth/workspaces", {}).then((r) => r.workspaces);
export const rememberWorkspace = (a: Account, secret: string, workspace: SavedWorkspace) => signedRequest(a, secret, "/auth/remember", { workspace });
export const forgetWorkspace = (a: Account, secret: string, id: string) => signedRequest(a, secret, "/auth/forget", { id });
export const inviteByEmail = (a: Account, secret: string, email: string, workspace: SavedWorkspace, fromName: string, link: boolean) => signedRequest(a, secret, "/auth/invite", { email, workspace, fromName, link });
