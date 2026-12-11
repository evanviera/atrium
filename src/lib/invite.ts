import { b64url, unb64url } from "./envelope.js";

// An invite link carries what a new member needs to join: the workspace id,
// its name, the relay and the workspace key. Anyone holding it can join, so
// it's shared privately, like a password. Real sign-in replaces this in
// milestone 2.

export interface Invite {
  id: string;
  name: string;
  key: string;
  relay: string;
}

const PREFIX = "atrium:join/";

export function makeInvite(i: Invite): string {
  return PREFIX + b64url(new TextEncoder().encode(JSON.stringify({ w: i.id, n: i.name, k: i.key, r: i.relay })));
}

export function parseInvite(text: string): Invite | null {
  const s = text.trim();
  const at = s.indexOf(PREFIX);
  if (at < 0) return null;
  try {
    const v = JSON.parse(new TextDecoder().decode(unb64url(s.slice(at + PREFIX.length).split(/\s/)[0])));
    if (typeof v.w !== "string" || typeof v.n !== "string" || !/^[0-9a-f]{64}$/.test(v.k) || typeof v.r !== "string") return null;
    return { id: v.w, name: v.n, key: v.k, relay: v.r };
  } catch {
    return null;
  }
}
