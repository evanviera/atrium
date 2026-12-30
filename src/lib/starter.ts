import { xchacha20poly1305 } from "@noble/ciphers/chacha.js";
import { hexToBytes, randomBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import type { Account } from "./account";
import { postJson, signedRequest } from "./account.js";
import { b64, unb64 } from "./envelope.js";
import type { AtriumEvent } from "./events";
import { parseLines, tag, WORKSPACE_ROOM } from "./events.js";
import { tooOld, writeToken } from "./locks.js";

// What a newcomer needs to see the workspace at all: its channels, people and
// admins. The relay only buffers three days, in a room that changes with the
// key, so someone without the shared folder used to arrive to no channels.
// The account service keeps these signed events for them, sealed with the
// workspace key (it can't read them). No messages: history stays in the folder.

/** Sealed, this stays within what the service takes. */
const MAX_CHARS = 150_000;
/** Bigger ones carry pictures: they go in last, if there's room. */
const SMALL = 4000;

/** The signed events that set the workspace up, without what later ones replaced. */
export function starterEvents(events: Iterable<AtriumEvent>): AtriumEvent[] {
  const sorted = [...events].filter((e) => e.room === WORKSPACE_ROOM).sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
  const keep = new Set<AtriumEvent>();
  const first = new Map<string, AtriumEvent>();
  const last = new Map<string, AtriumEvent>();
  const note = (k: string, e: AtriumEvent) => {
    if (!first.has(k)) first.set(k, e);
    last.set(k, e);
  };
  for (const e of sorted) {
    if (e.kind === "member" || e.kind === "link") keep.add(e);
    else if (e.kind === "channel") note(`channel:${tag(e, "c")}`, e);
    else if (e.kind === "emoji") last.set(`emoji:${tag(e, "name")}`, e);
    else if (e.kind === "profile") {
      last.set(`profile:${e.pubkey}`, e);
      if (tag(e, "acct")) note(`acct:${e.pubkey}`, e);
      for (const t of ["pic", "status", "tz", "rk"]) if (tag(e, t) !== undefined) last.set(`${t}:${e.pubkey}`, e);
    }
  }
  for (const e of [...first.values(), ...last.values()]) keep.add(e);
  const sized = [...keep].map((e) => ({ e, n: JSON.stringify(e).length + 1 }));
  let left = MAX_CHARS;
  const out: AtriumEvent[] = [];
  const take = (list: typeof sized) => {
    for (const { e, n } of list) {
      if (n > left) continue;
      left -= n;
      out.push(e);
    }
  };
  take(sized.filter((x) => x.n <= SMALL));
  take(sized.filter((x) => x.n > SMALL && x.e.kind === "profile"));
  take(sized.filter((x) => x.n > SMALL && x.e.kind !== "profile"));
  return out;
}

function sealStarter(events: AtriumEvent[], key: string): string {
  const nonce = randomBytes(24);
  const ct = xchacha20poly1305(hexToBytes(key), nonce).encrypt(utf8ToBytes(events.map((e) => JSON.stringify(e)).join("\n")));
  const box = new Uint8Array(24 + ct.length);
  box.set(nonce);
  box.set(ct, 24);
  return b64(box);
}

/** The kept events (each one's signature checked), or null if this relay keeps none. */
export async function getStarter(relay: string, key: string): Promise<AtriumEvent[] | null> {
  let box: string | null;
  try {
    box = (await postJson<{ box: string | null }>(relay, "/auth/starter/get", { write: writeToken(key) })).box;
  } catch (e) {
    if (tooOld(e)) return null;
    throw e;
  }
  if (typeof box !== "string") return [];
  try {
    const raw = unb64(box);
    return parseLines(new TextDecoder().decode(xchacha20poly1305(hexToBytes(key), raw.subarray(0, 24)).decrypt(raw.subarray(24)))).filter((e) => e.room === WORKSPACE_ROOM);
  } catch {
    return [];
  }
}

/** Keep these for newcomers, and forget the copies under earlier keys. */
export async function putStarter(a: Account, secret: string, key: string, events: AtriumEvent[], oldKeys: string[]): Promise<void> {
  try {
    await signedRequest(a, secret, "/auth/starter", { write: writeToken(key), box: sealStarter(events, key), old: oldKeys.map(writeToken) });
  } catch (e) {
    if (!tooOld(e)) throw e;
  }
}
