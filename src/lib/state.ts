import type { AtriumEvent } from "./events";
import { isDm, tag, tagsOf, WORKSPACE_ROOM } from "./events.js";

// Turns the flat list of signed events into what the app shows. Pure, so it
// runs the same on any copy of the history: rebuild it whenever events arrive.

/** Atrium keeps a workspace small on purpose. */
export const MAX_CHANNELS = 12;

/** The fixed reaction set. No custom emoji. */
export const REACTIONS = ["👍", "❤️", "😂", "🎉", "👀", "✅"] as const;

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
  reactions: Reaction[];
  /** Replies, oldest first (only on top-level messages). */
  replies: Message[];
  /** The message this one answers, if it's a reply. */
  replyTo?: string;
}

export interface NowLine {
  text: string;
  by: string;
  at: number;
}

export interface WorkspaceView {
  channels: Channel[];
  profiles: Map<string, Profile>;
  /** Top-level messages per room, oldest first. */
  rooms: Map<string, Message[]>;
  now: Map<string, NowLine>;
  /** Latest activity per room (top-level or reply), for unread dots. */
  latest: Map<string, { at: number; author: string }>;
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

export function buildView(events: Iterable<AtriumEvent>): WorkspaceView {
  const sorted = [...events].sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
  const channels = new Map<string, Channel>();
  const profiles = new Map<string, Profile>();
  const messages = new Map<string, Message>();
  const order: Message[] = [];
  const now = new Map<string, NowLine>();
  // Reactions: latest event per (target, author, emoji) wins, so a reaction can be taken back.
  const reacts = new Map<string, { target: string; author: string; emoji: string; on: boolean }>();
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
          channels.set(id, { id, name, purpose: e.content.slice(0, 200), createdAt: e.at, createdBy: e.pubkey, archived: tag(e, "archived") === "1" });
        } else {
          prev.name = name;
          prev.purpose = e.content.slice(0, 200);
          prev.archived = tag(e, "archived") === "1";
        }
        break;
      }
      case "profile":
        if (e.room === WORKSPACE_ROOM) profiles.set(e.pubkey, { pubkey: e.pubkey, name: e.content.trim().slice(0, 60) || "Someone" });
        break;
      case "now":
        now.set(e.room, { text: e.content.slice(0, 140), by: e.pubkey, at: e.at });
        break;
      case "message": {
        if (e.room === WORKSPACE_ROOM) break;
        const replyTo = tag(e, "reply");
        const m: Message = { id: e.id, room: e.room, author: e.pubkey, at: e.at, text: e.content, edited: false, deleted: false, mentions: tagsOf(e, "p"), reactions: [], replies: [], replyTo };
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
        reacts.set(`${target}|${e.pubkey}|${e.content}`, { target, author: e.pubkey, emoji: e.content, on: tag(e, "off") !== "1" });
        break;
      }
    }
  }

  // Only the author may edit or delete, and only in the same room.
  for (const e of edits) {
    const m = messages.get(tag(e, "e") ?? "");
    if (m && m.author === e.pubkey && m.room === e.room && !m.deleted) {
      m.text = e.content;
      m.mentions = tagsOf(e, "p");
      m.edited = true;
    }
  }
  for (const e of deletes) {
    const m = messages.get(tag(e, "e") ?? "");
    if (m && m.author === e.pubkey && m.room === e.room) {
      m.deleted = true;
      m.text = "";
      m.reactions = [];
    }
  }
  for (const r of reacts.values()) {
    const m = messages.get(r.target);
    if (!m || m.deleted || !r.on || !(REACTIONS as readonly string[]).includes(r.emoji)) continue;
    let group = m.reactions.find((x) => x.emoji === r.emoji);
    if (!group) m.reactions.push((group = { emoji: r.emoji, by: [] }));
    group.by.push(r.author);
  }
  for (const m of order) m.reactions.sort((a, b) => REACTIONS.indexOf(a.emoji as never) - REACTIONS.indexOf(b.emoji as never));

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

  const channelList = [...channels.values()].sort((a, b) => a.createdAt - b.createdAt);
  return { channels: channelList, profiles, rooms, now, latest };
}

export function displayName(view: WorkspaceView, pubkey: string): string {
  return view.profiles.get(pubkey)?.name ?? `Someone (${pubkey.slice(0, 6)})`;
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
