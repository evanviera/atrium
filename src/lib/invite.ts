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
  /** The workspace's owner (0.2 and later). */
  owner?: string;
  /** Which workspace key this is (0.2 and later). */
  epoch?: number;
  /** Link codes only: join as this person (another of their computers). */
  link?: { person: string; personName: string; token: string };
}

const PREFIX = "atrium:join/";

const LINK_PREFIX = "atrium:link/";

export function makeInvite(i: Invite): string {
  const body: Record<string, string | number> = { w: i.id, n: i.name, k: i.key, r: i.relay };
  if (i.owner) body.o = i.owner;
  if (i.epoch) body.e = i.epoch;
  if (i.link) Object.assign(body, { p: i.link.person, pn: i.link.personName, t: i.link.token });
  return (i.link ? LINK_PREFIX : PREFIX) + b64url(new TextEncoder().encode(JSON.stringify(body)));
}

export function parseInvite(text: string): Invite | null {
  const s = text.trim();
  const isLink = s.includes(LINK_PREFIX);
  const prefix = isLink ? LINK_PREFIX : PREFIX;
  const at = s.indexOf(prefix);
  if (at < 0) return null;
  try {
    const v = JSON.parse(new TextDecoder().decode(unb64url(s.slice(at + prefix.length).split(/\s/)[0])));
    if (typeof v.w !== "string" || typeof v.n !== "string" || !/^[0-9a-f]{64}$/.test(v.k) || typeof v.r !== "string") return null;
    const invite: Invite = { id: v.w, name: v.n, key: v.k, relay: v.r };
    if (typeof v.o === "string" && /^[0-9a-f]{64}$/.test(v.o)) invite.owner = v.o;
    if (Number.isInteger(v.e) && v.e > 0) invite.epoch = v.e;
    if (isLink) {
      if (!/^[0-9a-f]{64}$/.test(v.p) || typeof v.t !== "string" || typeof v.pn !== "string") return null;
      invite.link = { person: v.p, personName: v.pn, token: v.t };
    }
    return invite;
  } catch {
    return null;
  }
}
