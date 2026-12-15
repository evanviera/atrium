import { xchacha20poly1305 } from "@noble/ciphers/chacha.js";
import { hexToBytes, bytesToHex, randomBytes } from "@noble/hashes/utils.js";
import type { AtriumEvent, Draft } from "./events";
import { WORKSPACE_ROOM } from "./events.js";
import { b64, dmKey, unb64 } from "./envelope.js";
import type { Members } from "./members";
import { isAdmin, keyTag } from "./members.js";

// A new workspace key, after someone is removed (or an invite link leaked).
// The admin's computer seals the new key once per remaining computer, with
// the key that computer and the admin's computer share (X25519, as for DMs),
// and sends all of it as one "key" event. Nobody else can open a grant, so
// the event can go through the old relay room and into the shared folder.

export interface KeyGrant {
  epoch: number;
  key: string;
  /** The event that carried it. */
  id: string;
}

export function keyDraft(secret: string, newKey: string, epoch: number, devices: Iterable<string>): Draft {
  const grants: Record<string, string> = {};
  for (const device of devices) {
    const nonce = randomBytes(24);
    const ct = xchacha20poly1305(hexToBytes(dmKey(secret, device)), nonce).encrypt(hexToBytes(newKey));
    grants[device] = b64(new Uint8Array([...nonce, ...ct]));
  }
  return { kind: "key", room: WORKSPACE_ROOM, tags: [["epoch", String(epoch)]], content: JSON.stringify(grants) };
}

/** The winning key change: highest epoch, then lowest event id, from someone
 *  who was an admin at the time. Every copy picks the same one. */
export function latestKeyEvent(events: Iterable<AtriumEvent>, members: Members, personOf: Map<string, string>): AtriumEvent | null {
  let best: AtriumEvent | null = null;
  let bestEpoch = 0;
  for (const e of events) {
    if (e.kind !== "key" || e.room !== WORKSPACE_ROOM) continue;
    const epoch = keyTag(e);
    const by = personOf.get(e.pubkey) ?? e.pubkey;
    if (!epoch || !isAdmin(members, by) || members.unlinked.has(e.pubkey)) continue;
    const removedAt = members.removed.get(by);
    if (removedAt !== undefined && e.at > removedAt) continue;
    if (epoch > bestEpoch || (epoch === bestEpoch && best && e.id < best.id)) {
      best = e;
      bestEpoch = epoch;
    }
  }
  return best;
}

/** Open this computer's grant in a key event, if it has one. */
export function openGrant(e: AtriumEvent, secret: string, me: string): KeyGrant | null {
  const epoch = keyTag(e);
  if (!epoch) return null;
  try {
    const grants = JSON.parse(e.content) as Record<string, string>;
    const sealed = grants[me];
    if (typeof sealed !== "string") return null;
    const box = unb64(sealed);
    const key = xchacha20poly1305(hexToBytes(dmKey(secret, e.pubkey)), box.subarray(0, 24)).decrypt(box.subarray(24));
    return key.length === 32 ? { epoch, key: bytesToHex(key), id: e.id } : null;
  } catch {
    return null;
  }
}
