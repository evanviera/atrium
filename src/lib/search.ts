import type { Message, WorkspaceView } from "./state";
import { isDm } from "./events.js";

export interface Hit {
  message: Message;
  room: string;
}

export interface Query {
  words: string[];
  /** from:Name (prefix of a person's name, spaces as "_" or in quotes). */
  from: string[];
  /** in:#channel, or in:Name for a DM. */
  in: string[];
  has: ("image" | "file" | "link")[];
  /** Local dates, inclusive: after:2026-12-01 before:2026-12-15, or on:2026-12-10. */
  after?: number;
  before?: number;
}

const FILTER = /(?:^|\s)(from|in|has|before|after|on):(?:"([^"]*)"|(\S+))/gi;

function localDay(s: string, end: boolean): number | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return undefined;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (end) d.setDate(d.getDate() + 1);
  return d.getTime() - (end ? 1 : 0);
}

/** Split "from:ann in:#design has:image logo" into filters and words. */
export function parseQuery(q: string): Query {
  const out: Query = { words: [], from: [], in: [], has: [] };
  const rest = q.replace(FILTER, (_all, key: string, quoted: string | undefined, bare: string | undefined) => {
    const v = (quoted ?? bare ?? "").replace(/_/g, " ").trim().toLowerCase();
    const k = key.toLowerCase();
    if (!v) return " ";
    if (k === "from") out.from.push(v.replace(/^@/, ""));
    else if (k === "in") out.in.push(v.replace(/^#/, ""));
    else if (k === "has" && (v === "image" || v === "file" || v === "link")) out.has.push(v);
    else if (k === "after") out.after = localDay(v, false);
    else if (k === "before") out.before = localDay(v, true);
    else if (k === "on") {
      out.after = localDay(v, false);
      out.before = localDay(v, true);
    }
    return " ";
  });
  out.words = rest.toLowerCase().split(/\s+/).filter(Boolean);
  return out;
}

export function isEmpty(q: Query): boolean {
  return !q.words.length && !q.from.length && !q.in.length && !q.has.length && q.after === undefined && q.before === undefined;
}

/** Every word and filter must match. Newest first. Covers every channel and
 *  your DMs, replies included: everything this computer has. */
export function search(view: WorkspaceView, me: string, query: string | Query, limit = 100): Hit[] {
  const q = typeof query === "string" ? parseQuery(query) : query;
  if (isEmpty(q)) return [];
  const names = new Map([...view.profiles.values()].map((p) => [p.pubkey, p.name.toLowerCase()]));
  const live = new Set(view.channels.filter((c) => !c.archived).map((c) => c.id));
  const roomName = (room: string) => (isDm(room) ? names.get(room.split(":").slice(1).find((p) => p !== me) ?? me) ?? "" : view.channels.find((c) => c.id === room)?.name.toLowerCase() ?? room);
  const hits: Hit[] = [];
  const consider = (m: Message, room: string) => {
    if (m.deleted) return;
    if (q.after !== undefined && m.at < q.after) return;
    if (q.before !== undefined && m.at > q.before) return;
    const author = names.get(m.author) ?? "";
    if (q.from.length && !q.from.some((f) => author.startsWith(f) || author.split(" ").some((w) => w.startsWith(f)))) return;
    if (q.in.length && !q.in.some((r) => roomName(room).startsWith(r))) return;
    for (const h of q.has) {
      if (h === "image" && !m.images.length) return;
      if (h === "file" && !m.files.length) return;
      if (h === "link" && !/(https?|limn|locus|cerno|atrium):\/\//.test(m.text)) return;
    }
    const hay = `${m.text.toLowerCase()} ${author} ${m.files.map((f) => f.name.toLowerCase()).join(" ")}`;
    if (q.words.every((w) => hay.includes(w))) hits.push({ message: m, room });
  };
  for (const [room, list] of view.rooms) {
    if (!live.has(room) && !(isDm(room) && room.split(":").includes(me))) continue;
    for (const m of list) {
      consider(m, room);
      for (const r of m.replies) consider(r, room);
    }
  }
  return hits.sort((a, b) => b.message.at - a.message.at).slice(0, limit);
}
