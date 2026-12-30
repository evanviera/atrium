import { xchacha20poly1305 } from "@noble/ciphers/chacha.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, hexToBytes, randomBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import type { Account } from "./account";
import { postJson, signedRequest } from "./account.js";
import { b64, b64url, dmKey, unb64 } from "./envelope.js";
import { newSecret, publicKeyOf } from "./events.js";
import type { WorkspaceView } from "./state";

// Getting in when nobody else is online. The account service keeps the
// workspace key in a locked box; only a secret it never sees opens it:
//
// - an invited person's secret is in the invite link the admin sends them;
// - your own is your recovery code.
//
// A secret works out to a key pair (one per workspace). The public half is in
// the signed record, so when the workspace key changes, any teammate's
// computer can lock the new key for everyone who still needs it. The service
// hands a box only to the email it's for, and takes a replacement only from
// someone who holds the workspace key that's in it.

/** How long an invite link gets someone straight in. */
export const INVITE_DAYS = 14;

const HEX64 = /^[0-9a-f]{64}$/;

export interface Unlocked {
  key: string;
  epoch: number;
  /** A recovery code's box: when the code was made. */
  made?: number;
}

/** What an invite link's secret or a recovery code is in one workspace: a key pair. */
export function lockSecret(kind: "invite" | "recovery", workspace: string, secret: string): string {
  return bytesToHex(sha256(utf8ToBytes(`atrium-lock:${kind}:${workspace}:${secret}`)));
}

export function lockPub(kind: "invite" | "recovery", workspace: string, secret: string): string {
  return publicKeyOf(lockSecret(kind, workspace, secret));
}

export function newInviteSecret(): string {
  return b64url(randomBytes(16));
}

/** Lock the workspace key for whoever holds `pub`'s secret. */
export function lockBox(pub: string, k: Unlocked): string {
  const once = newSecret();
  const nonce = randomBytes(24);
  const ct = xchacha20poly1305(hexToBytes(dmKey(once, pub)), nonce).encrypt(utf8ToBytes(JSON.stringify({ k: k.key, e: k.epoch, m: k.made })));
  return b64(new Uint8Array([...hexToBytes(publicKeyOf(once)), ...nonce, ...ct]));
}

export function openBox(box: string, secret: string): Unlocked | null {
  try {
    const raw = unb64(box);
    const key = hexToBytes(dmKey(secret, bytesToHex(raw.subarray(0, 32))));
    const v = JSON.parse(new TextDecoder().decode(xchacha20poly1305(key, raw.subarray(32, 56)).decrypt(raw.subarray(56))));
    if (!HEX64.test(v.k) || !Number.isInteger(v.e) || v.e < 0) return null;
    return { key: v.k, epoch: v.e, ...(typeof v.m === "number" ? { made: v.m } : {}) };
  } catch {
    return null;
  }
}

/** Shows the service you hold a workspace key, without showing it the key. */
export function writeToken(workspaceKey: string): string {
  return bytesToHex(sha256(utf8ToBytes(`atrium-lock-write:${workspaceKey}`)));
}

// Recovery codes: 20 letters and digits (100 random bits, more than anyone
// could guess even with the box in hand), without the ones that look alike.

const LETTERS = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

export interface Recovery {
  code: string;
  made: number;
}

export function newRecoveryCode(): string {
  return formatRecovery([...randomBytes(20)].map((b) => LETTERS[b % 32]).join(""));
}

function formatRecovery(code: string): string {
  return code.replace(/(.{4})(?=.)/g, "$1-");
}

/** A typed code, tidied: spaces, dashes and case don't matter. Null if it isn't one. */
export function parseRecovery(text: string): string | null {
  const s = text.toUpperCase().replace(/[\s-]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
  return s.length === 20 && [...s].every((c) => LETTERS.includes(c)) ? formatRecovery(s) : null;
}

/** The boxes a workspace should have right now (public key -> when the code
 *  was made, for recovery codes) and those it shouldn't have any more. */
export function wantedLocks(view: WorkspaceView): { keep: Map<string, number | undefined>; drop: Set<string> } {
  const keep = new Map<string, number | undefined>();
  const here = new Set(view.emails.values());
  for (const [email, pub] of view.members.inviteLocks) if (view.members.invited.has(email) && !here.has(email)) keep.set(pub, undefined);
  for (const [person, r] of view.recovery) if (!view.members.removed.has(person)) keep.set(r.pub, r.made);
  return { keep, drop: new Set([...view.lockPubs].filter((p) => !keep.has(p))) };
}

/** The relay answered, but it's an older one that has no locked boxes. */
export function tooOld(e: unknown): boolean {
  return e instanceof Error && e.message === "Not found";
}

/** Leave a locked box for an email (yours, when `email` is left out).
 *  False if this relay is too old to keep one. */
export async function putLock(a: Account, secret: string, lock: { pub: string; key: string; epoch: number; email?: string; made?: number }): Promise<boolean> {
  const { pub, key, epoch, email, made } = lock;
  try {
    await signedRequest(a, secret, "/auth/lock", { pub, epoch, box: lockBox(pub, { key, epoch, made }), write: writeToken(key), ...(email ? { email } : {}) });
    return true;
  } catch (e) {
    if (tooOld(e)) return false;
    throw e;
  }
}

/** Take the box for this email and open it. Null if there's none (any more)
 *  or the secret doesn't open it; throws if the service can't be reached. */
export async function takeLock(a: Account, secret: string, kind: "invite" | "recovery", workspace: string, lockedWith: string): Promise<Unlocked | null> {
  const mine = lockSecret(kind, workspace, lockedWith);
  try {
    const { box } = await signedRequest<{ box: string | null }>(a, secret, "/auth/unlock", { pub: publicKeyOf(mine) });
    return typeof box === "string" ? openBox(box, mine) : null;
  } catch (e) {
    if (tooOld(e)) return null;
    throw e;
  }
}

/** Fits in one request to the service (20,000 characters). */
const PER_REQUEST = 40;

/** Put the current key in every box still wanted, and drop the rest.
 *  `oldKeys`: keys this computer held before, one of which is in the boxes. */
export async function renewLocks(relay: string, view: WorkspaceView, key: string, epoch: number, oldKeys: string[]): Promise<void> {
  const { keep, drop } = wantedLocks(view);
  const writes = [...new Set([key, ...oldKeys])].map(writeToken);
  const items = [...keep].map(([pub, made]) => ({ pub, box: lockBox(pub, { key, epoch, made }) }));
  const gone = [...drop];
  try {
    for (let i = 0; i === 0 || i < Math.max(items.length, gone.length); i += PER_REQUEST) {
      const part = { items: items.slice(i, i + PER_REQUEST), drop: gone.slice(i, i + PER_REQUEST) };
      if (part.items.length || part.drop.length) await postJson(relay, "/auth/relock", { writes, write: writeToken(key), epoch, ...part });
    }
  } catch (e) {
    if (!tooOld(e)) throw e;
  }
}

/** Remove boxes nobody needs (a used or cancelled invite, an old code). */
export async function dropLocks(relay: string, key: string, pubs: string[]): Promise<void> {
  if (!pubs.length) return;
  const write = writeToken(key);
  try {
    await postJson(relay, "/auth/relock", { writes: [write], write, epoch: 0, items: [], drop: pubs.slice(0, PER_REQUEST) });
  } catch (e) {
    if (!tooOld(e)) throw e;
  }
}
