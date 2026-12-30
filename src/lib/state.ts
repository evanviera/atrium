import type { AtriumEvent, Via } from "./events";
import { isDm, tag, tagsOf, viaOf, WORKSPACE_ROOM } from "./events.js";
import type { ImageRef } from "./images";
import { parseImageTags } from "./images.js";
import type { FileRef } from "./files";
import { parseFileTags } from "./files.js";
import type { Members } from "./members";
import { guessOwner, resolveMembers, stillCounts } from "./members.js";
import type { Markup } from "./markup";
import { parseMarkupTags } from "./markup.js";
import { verifyAttestation } from "./account.js";
import { isEmojiName, isEmojiPic, isReaction, MAX_TEAM_EMOJI } from "./emoji.js";

// Turns the flat list of signed events into what the app shows. Pure, so it
// runs the same on any copy of the history: rebuild it whenever events arrive.

/** Atrium keeps a workspace small on purpose. */
export const MAX_CHANNELS = 12;

const LIMN_ID = /^[A-Za-z0-9_-]{1,80}$/;

/** The quick reactions, offered first. Any emoji (or a team emoji) works too. */
export const REACTIONS = ["👍", "❤️", "😂", "🎉", "👀", "✅"] as const;

export interface TeamEmoji {
  name: string;
  /** A small picture, data: URL. */
  url: string;
  by: string;
  at: number;
}

export interface Channel {
  id: string;
  name: string;
  purpose: string;
  createdAt: number;
  createdBy: string;
  archived: boolean;
}

export interface Profile {
  pubkey: string;
  name: string;
  /** Profile picture: a small square data: URL, from the latest ["pic", url] (["pic", ""] removes it). */
  pic?: string;
  /** A short status note until a time (["status", text, until ms]; "" clears it, until 0 = no end). */
  status?: { text: string; until: number };
  /** Their time zone (IANA name, from ["tz", name]), for "it's 9:40 PM for Ann". */
  tz?: string;
}

/** A status note that hasn't ended yet. */
export function liveStatus(p: Profile | undefined, now = Date.now()): string | null {
  const s = p?.status;
  return s && s.text && (!s.until || s.until > now) ? s.text : null;
}

function validTz(tz: string): boolean {
  if (!/^[A-Za-z_]+(\/[A-Za-z0-9_+-]+){0,2}$/.test(tz) || tz.length > 40) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Small enough to ride inside the signed profile event. */
export const MAX_PIC_CHARS = 40_000;

function isPic(url: string): boolean {
  return url.length <= MAX_PIC_CHARS && /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(url);
}

export interface Reaction {
  emoji: string;
  by: string[];
}

export interface Message {
  id: string;
  room: string;
  author: string;
  at: number;
  text: string;
  edited: boolean;
  deleted: boolean;
  mentions: string[];
  images: ImageRef[];
  /** Other files (documents, zips...). */
  files: FileRef[];
  /** Drawings over images in this message (Snapback-style markup). */
  markup: Markup[];
  reactions: Reaction[];
  /** Replies, oldest first (only on top-level messages). */
  replies: Message[];
  /** The message this one answers, if it's a reply. */
  replyTo?: string;
  /** Posted for you by another Forme app on your computer (["via", "limn"]). */
  via?: Via;
}

export interface NowLine {
  text: string;
  by: string;
  at: number;
}

export interface WorkspaceView {
  /** Device key -> the person it belongs to (their first device's key). */
  personOf: Map<string, string>;
  /** Person -> all their devices (unlinked ones left out). */
  devices: Map<string, string[]>;
  /** Owner, admins, removed people and unlinked computers. */
  members: Members;
  /** Removed people's names, for "Add back". */
  removedProfiles: Profile[];
  /** Person -> the email they signed in with (checked against the relay's key). */
  emails: Map<string, string>;
  /** Person -> their recovery code's public key here, and when they made the code. */
  recovery: Map<string, { pub: string; made: number }>;
  /** Every invite link's and recovery code's public key there has been (locks.ts). */
  lockPubs: Set<string>;
  channels: Channel[];
  profiles: Map<string, Profile>;
  /** Top-level messages per room, oldest first. */
  rooms: Map<string, Message[]>;
  now: Map<string, NowLine>;
  /** Latest activity per room (top-level or reply), for unread dots. */
  latest: Map<string, { at: number; author: string }>;
  /** "<Limn vault id>:<Limn member id>" -> person, from ["limn", vault, member] on profiles. */
  limn: Map<string, string>;
  /** Team emoji by name, oldest first. Only admins add or remove them. */
  emoji: Map<string, TeamEmoji>;
  /** Person -> when anything of theirs last arrived (channels and the workspace room). */
  lastSeen: Map<string, number>;
}

export function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "channel"
  );
}

/** Linked computers. A new computer claims a person (["as", person]); a
 *  computer already linked to that person confirms it (["add", device]).
 *  Both halves are needed, so nobody can claim to be someone else. */
export function resolveLinks(events: AtriumEvent[]): Map<string, string> {
  const personOf = new Map<string, string>();
  const claims = new Map<string, string>();
  const confirms: { by: string; device: string }[] = [];
  for (const e of events) {
    if (e.kind !== "link" || e.room !== WORKSPACE_ROOM) continue;
    const as = tag(e, "as");
    const add = tag(e, "add");
    if (as && /^[0-9a-f]{64}$/.test(as) && as !== e.pubkey && !claims.has(e.pubkey)) claims.set(e.pubkey, as);
    if (add && /^[0-9a-f]{64}$/.test(add)) confirms.push({ by: e.pubkey, device: add });
  }
  const who = (d: string) => personOf.get(d) ?? d;
  for (let changed = true; changed; ) {
    changed = false;
    for (const c of confirms) {
      const claimed = claims.get(c.device);
      if (claimed && !personOf.has(c.device) && who(c.by) === claimed && who(claimed) === claimed && c.device !== claimed) {
        personOf.set(c.device, claimed);
        changed = true;
      }
    }
  }
  return personOf;
}

/** Signed-in computers. A profile can carry ["acct", attestation]: the relay
 *  vouching that this computer belongs to an email. A later computer with
 *  the same email becomes the same person as the first. */
export function resolveAccounts(sorted: AtriumEvent[], personOf: Map<string, string>, relayKey: string | null): Map<string, string> {
  const emails = new Map<string, string>();
  const byEmail = new Map<string, string>();
  if (!relayKey) return emails;
  for (const e of sorted) {
    if (e.kind !== "profile" || e.room !== WORKSPACE_ROOM) continue;
    const raw = tag(e, "acct");
    if (!raw) continue;
    let att: unknown;
    try {
      att = JSON.parse(raw);
    } catch {
      continue;
    }
    if (!verifyAttestation(att, relayKey, e.pubkey)) continue;
    const email = att.email;
    const first = byEmail.get(email);
    let person = personOf.get(e.pubkey) ?? e.pubkey;
    if (first && first !== person && !personOf.has(e.pubkey)) {
      personOf.set(e.pubkey, first);
      person = first;
    }
    if (!first) byEmail.set(email, person);
    if (!emails.has(person)) emails.set(person, email);
  }
  return emails;
}

/** Recovery codes, from ["rk", public key, made] on profiles; ["rk", ""] takes
 *  it back. A person's newest code counts, whichever of their computers said
 *  it. Unlinking one of their computers ends the code: that computer knew it. */
function resolveRecovery(sorted: AtriumEvent[], members: Members, who: (e: AtriumEvent) => string, personOf: Map<string, string>): { recovery: Map<string, { pub: string; made: number }>; seen: Set<string> } {
  const recovery = new Map<string, { pub: string; made: number }>();
  const seen = new Set<string>();
  const latest = new Map<string, number>();
  for (const e of sorted) {
    if (e.kind !== "profile" || e.room !== WORKSPACE_ROOM) continue;
    const t = e.tags.find((x) => x[0] === "rk");
    if (!t) continue;
    const made = Math.min(Number(t[2]) || 0, e.at);
    const ok = /^[0-9a-f]{64}$/.test(t[1] ?? "");
    if (ok) seen.add(t[1]);
    if (made < (latest.get(who(e)) ?? 0)) continue;
    latest.set(who(e), made);
    if (ok) recovery.set(who(e), { pub: t[1], made });
    else recovery.delete(who(e));
  }
  for (const [device, at] of members.unlinked) {
    const p = personOf.get(device) ?? device;
    if ((recovery.get(p)?.made ?? Infinity) <= at) recovery.delete(p);
  }
  return { recovery, seen };
}

/** `owner`: the workspace's owner when this computer knows it (from the
 *  invite, or pinned earlier); otherwise it's worked out from the history. */
export function buildView(events: Iterable<AtriumEvent>, owner: string | null = null, relayKey: string | null = null): WorkspaceView {
  const all = [...events].sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
  const personOf = resolveLinks(all);
  const emails = resolveAccounts(all, personOf, relayKey);
  const members = resolveMembers(all, personOf, owner ?? guessOwner(all, personOf));
  // A removed person's later events, and an unlinked computer's, don't count.
  const sorted = all.filter((e) => stillCounts(members, e, personOf.get(e.pubkey) ?? e.pubkey));
  const who = (e: AtriumEvent) => personOf.get(e.pubkey) ?? e.pubkey;
  const { recovery, seen: lockPubs } = resolveRecovery(sorted, members, who, personOf);
  for (const e of all) if (e.kind === "member") for (const t of e.tags) if (t[0] === "invite" && /^[0-9a-f]{64}$/.test(t[2] ?? "")) lockPubs.add(t[2]);
  const devices = new Map<string, string[]>();
  for (const e of sorted) {
    if (members.unlinked.has(e.pubkey)) continue;
    const p = who(e);
    const list = devices.get(p) ?? [];
    if (!list.includes(e.pubkey)) list.push(e.pubkey);
    devices.set(p, list);
  }
  const channels = new Map<string, Channel>();
  const profiles = new Map<string, Profile>();
  const limn = new Map<string, string>();
  const messages = new Map<string, Message>();
  const order: Message[] = [];
  const now = new Map<string, NowLine>();
  // Reactions: latest event per (target, author, emoji) wins, so a reaction can be taken back.
  const reacts = new Map<string, { target: string; author: string; emoji: string; on: boolean }>();
  const emoji = new Map<string, TeamEmoji>();
  const isAdmin = (p: string) => p === members.owner || members.admins.has(p);
  const edits: AtriumEvent[] = [];
  const deletes: AtriumEvent[] = [];

  for (const e of sorted) {
    switch (e.kind) {
      case "channel": {
        if (e.room !== WORKSPACE_ROOM) break;
        const id = tag(e, "c");
        if (!id || !/^[a-z0-9-]{1,40}$/.test(id)) break;
        const name = (tag(e, "name") ?? id).slice(0, 40);
        const prev = channels.get(id);
        if (!prev) {
          // New channels past the cap are ignored on every copy alike.
          if ([...channels.values()].filter((c) => !c.archived).length >= MAX_CHANNELS) break;
          channels.set(id, { id, name, purpose: e.content.slice(0, 200), createdAt: e.at, createdBy: who(e), archived: tag(e, "archived") === "1" });
        } else {
          prev.name = name;
          prev.purpose = e.content.slice(0, 200);
          prev.archived = tag(e, "archived") === "1";
        }
        break;
      }
      case "profile": {
        if (e.room !== WORKSPACE_ROOM) break;
        // A profile event without a picture keeps the one already set.
        // The same for a status note and a time zone.
        const pic = tag(e, "pic");
        const before = profiles.get(who(e));
        const st = tagsOf(e, "status").length ? e.tags.find((t) => t[0] === "status") : undefined;
        const tz = tag(e, "tz");
        profiles.set(who(e), {
          pubkey: who(e),
          name: e.content.trim().slice(0, 60) || "Someone",
          pic: pic === undefined ? before?.pic : pic && isPic(pic) ? pic : undefined,
          status: st ? (st[1] ? { text: st[1].slice(0, 80), until: Number(st[2]) || 0 } : undefined) : before?.status,
          tz: tz && validTz(tz) ? tz : before?.tz
        });
        // Who this person is in a Limn vault, said by their own computer.
        for (const t of e.tags) if (t[0] === "limn" && LIMN_ID.test(t[1] ?? "") && LIMN_ID.test(t[2] ?? "")) limn.set(`${t[1]}:${t[2]}`, who(e));
        break;
      }
      case "emoji": {
        // ["name", n] + ["pic", data URL] adds (or replaces) one; ["off", "1"] removes it.
        if (e.room !== WORKSPACE_ROOM || !isAdmin(who(e))) break;
        const name = tag(e, "name") ?? "";
        if (!isEmojiName(name)) break;
        if (tag(e, "off") === "1") {
          emoji.delete(name);
          break;
        }
        const url = tag(e, "pic") ?? "";
        if (!isEmojiPic(url) || (!emoji.has(name) && emoji.size >= MAX_TEAM_EMOJI)) break;
        emoji.set(name, { name, url, by: who(e), at: e.at });
        break;
      }
      case "now":
        now.set(e.room, { text: e.content.slice(0, 140), by: who(e), at: e.at });
        break;
      case "message": {
        if (e.room === WORKSPACE_ROOM) break;
        // A DM only counts if its author is one of the room's two people.
        if (isDm(e.room) && !e.room.split(":").slice(1).includes(who(e))) break;
        const replyTo = tag(e, "reply");
        const m: Message = { id: e.id, room: e.room, author: who(e), at: e.at, text: e.content, edited: false, deleted: false, mentions: tagsOf(e, "p"), images: parseImageTags(e.tags), files: parseFileTags(e.tags), markup: parseMarkupTags(e.tags), reactions: [], replies: [], replyTo, via: viaOf(e) };
        messages.set(e.id, m);
        order.push(m);
        break;
      }
      case "edit":
        edits.push(e);
        break;
      case "delete":
        deletes.push(e);
        break;
      case "react": {
        const target = tag(e, "e");
        if (!target) break;
        reacts.set(`${target}|${who(e)}|${e.content}`, { target, author: who(e), emoji: e.content, on: tag(e, "off") !== "1" });
        break;
      }
    }
  }

  // Only the author may edit or delete, and only in the same room.
  for (const e of edits) {
    const m = messages.get(tag(e, "e") ?? "");
    if (m && m.author === who(e) && m.room === e.room && !m.deleted) {
      m.text = e.content;
      m.mentions = tagsOf(e, "p");
      m.edited = true;
    }
  }
  for (const e of deletes) {
    const m = messages.get(tag(e, "e") ?? "");
    if (m && m.author === who(e) && m.room === e.room) {
      m.deleted = true;
      m.text = "";
      m.images = [];
      m.files = [];
      m.markup = [];
      m.reactions = [];
    }
  }
  for (const r of reacts.values()) {
    const m = messages.get(r.target);
    if (!m || m.deleted || !r.on || !isReaction(r.emoji)) continue;
    let group = m.reactions.find((x) => x.emoji === r.emoji);
    if (!group) m.reactions.push((group = { emoji: r.emoji, by: [] }));
    group.by.push(r.author);
  }
  // Quick reactions first, in their order; the rest as they came.
  const rank = (e: string) => {
    const i = REACTIONS.indexOf(e as never);
    return i < 0 ? REACTIONS.length : i;
  };
  for (const m of order) m.reactions.sort((a, b) => rank(a.emoji) - rank(b.emoji));

  const rooms = new Map<string, Message[]>();
  const latest = new Map<string, { at: number; author: string }>();
  for (const m of order) {
    const parent = m.replyTo ? messages.get(m.replyTo) : undefined;
    if (m.replyTo && parent && parent.room === m.room && !parent.replyTo) parent.replies.push(m);
    else if (!m.replyTo) {
      const list = rooms.get(m.room) ?? [];
      list.push(m);
      rooms.set(m.room, list);
    } else continue; // a reply whose parent hasn't arrived yet
    if (!m.deleted) latest.set(m.room, { at: m.at, author: m.author });
  }
  // A deleted message with no replies leaves no trace in the channel.
  for (const [room, list] of rooms) rooms.set(room, list.filter((m) => !m.deleted || m.replies.some((r) => !r.deleted)));

  const lastSeen = new Map<string, number>();
  for (const e of sorted) if (!isDm(e.room)) lastSeen.set(who(e), e.at);
  const channelList = [...channels.values()].sort((a, b) => a.createdAt - b.createdAt);
  const removedProfiles: Profile[] = [];
  for (const p of members.removed.keys()) {
    removedProfiles.push(profiles.get(p) ?? { pubkey: p, name: `Someone (${p.slice(0, 6)})` });
    profiles.delete(p);
  }
  return { personOf, devices, members, removedProfiles, emails, recovery, lockPubs, channels: channelList, profiles, rooms, now, latest, limn, emoji, lastSeen };
}

/** A message or reply in a room, by id. */
export function findMessage(view: WorkspaceView, room: string, id: string): Message | undefined {
  for (const m of view.rooms.get(room) ?? []) {
    if (m.id === id) return m;
    const r = m.replies.find((x) => x.id === id);
    if (r) return r;
  }
  return undefined;
}

/** The person a device belongs to. */
export function personOf(view: WorkspaceView, device: string): string {
  return view.personOf.get(device) ?? device;
}

export function displayName(view: WorkspaceView, pubkey: string): string {
  return (view.profiles.get(pubkey) ?? view.removedProfiles.find((p) => p.pubkey === pubkey))?.name ?? `Someone (${pubkey.slice(0, 6)})`;
}

/** DM rooms you're in, most recent first. */
export function dmRooms(view: WorkspaceView, me: string): string[] {
  return [...view.rooms.keys()].filter((r) => isDm(r) && r.split(":").includes(me)).sort((a, b) => (view.latest.get(b)?.at ?? 0) - (view.latest.get(a)?.at ?? 0));
}

/** Find @Name mentions in text: the public keys of people whose name follows an @. */
export function findMentions(text: string, profiles: Iterable<Profile>): string[] {
  const out = new Set<string>();
  const lower = text.toLowerCase();
  const taken: boolean[] = [];
  // Longest names first, so "@Ann Lee" wins over "@Ann".
  const list = [...profiles].sort((a, b) => b.name.length - a.name.length);
  for (const p of list) {
    const needle = `@${p.name.toLowerCase()}`;
    for (let i = lower.indexOf(needle); i >= 0; i = lower.indexOf(needle, i + 1)) {
      const after = lower[i + needle.length];
      if (taken[i] || (after !== undefined && /[\p{L}\p{N}]/u.test(after))) continue;
      out.add(p.pubkey);
      for (let k = i; k < i + needle.length; k += 1) taken[k] = true;
    }
  }
  return [...out];
}

/** The last item of a list (Array.prototype.at isn't in this build's target). */
export function last<T>(list: T[]): T | undefined {
  return list[list.length - 1];
}
