import type { Draft } from "./events";
import type { WorkspaceView } from "./state";
import { displayName } from "./state.js";

// Forme pairing: Forme apps on the same computer find each other through a
// small folder in the system's app-data folder (`Forme/`). Nothing in it
// leaves the computer, and it never holds keys or message text.
//
//   apps/<app>.json         each app's "here I am" card
//   notes/<app>/<id>.json   notes another Forme app left for <app>
//
// Limn's card lists the Limn workspaces ("vaults") open on this computer,
// who you are in each, and which vaults an admin linked to an Atrium channel.
// Atrium's card lists its workspaces and their channels, so Limn's Settings
// can offer them. When something happens on a linked vault, Limn leaves a
// note; Atrium checks it against Limn's card and the card file, writes the
// message itself and posts it as you. Format: docs/forme-pairing.md.

export const PAIRING_FORMAT = 1;
/** Notes older than this are dropped unposted: old news isn't worth a ping. */
export const NOTE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

const ID = /^[A-Za-z0-9_-]{1,80}$/;
const CHANNEL = /^[a-z0-9-]{1,40}$/;

const str = (v: unknown, max: number): string => (typeof v === "string" ? v.slice(0, max) : "");

export interface LimnPerson {
  id: string;
  name: string;
  /** The member's email in Limn, if set. Tagging matches it to a signed-in
   *  (verified) Atrium email first. */
  email?: string;
}

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{1,63}$/;
const cleanEmail = (v: unknown): string => {
  const e = str(v, 254).trim().toLowerCase();
  return EMAIL.test(e) ? e : "";
};

export interface LimnVault {
  /** Stable id of the Limn workspace (from its settings). Empty until it's linked. */
  id: string;
  name: string;
  /** Where the vault is on this computer. */
  path: string;
  /** Who you are in this vault, if you've picked yourself in Limn. */
  me: LimnPerson | null;
  /** The Atrium workspace and channel an admin linked this vault to. */
  atrium: { workspace: string; channel: string } | null;
}

function person(v: unknown): LimnPerson | null {
  if (!v || typeof v !== "object") return null;
  const p = v as Record<string, unknown>;
  const id = str(p.id, 80);
  if (!ID.test(id)) return null;
  const email = cleanEmail(p.email);
  return email ? { id, name: str(p.name, 60).trim(), email } : { id, name: str(p.name, 60).trim() };
}

/** Limn's card: the vaults on this computer. Null when Limn hasn't run here. */
export function parseLimnApp(text: string | null): LimnVault[] | null {
  if (!text) return null;
  let v: { app?: unknown; vaults?: unknown };
  try {
    v = JSON.parse(text);
  } catch {
    return null;
  }
  if (!v || v.app !== "limn" || !Array.isArray(v.vaults)) return null;
  const out: LimnVault[] = [];
  for (const raw of v.vaults.slice(0, 50)) {
    if (!raw || typeof raw !== "object") continue;
    const r = raw as Record<string, unknown>;
    const path = str(r.path, 1000);
    if (!path) continue;
    const id = str(r.id, 80);
    const a = r.atrium as Record<string, unknown> | null | undefined;
    const atrium = a && typeof a === "object" && typeof a.workspace === "string" && CHANNEL.test(str(a.channel, 40)) ? { workspace: str(a.workspace, 80), channel: str(a.channel, 40) } : null;
    out.push({ id: ID.test(id) ? id : "", name: str(r.name, 80), path, me: person(r.me), atrium: ID.test(id) ? atrium : null });
  }
  return out;
}

export interface AtriumCardWorkspace {
  id: string;
  name: string;
  channels: { id: string; name: string }[];
  /** The email you signed in with for this workspace, once it's verified.
   *  Limn uses it to pick "who you are" for you. Stays on this computer. */
  email?: string;
}

/** Atrium's card. Channels and your email are known only for workspaces
 *  opened on this computer, so the ones not open now keep what the last card said. */
export function atriumCardText(prev: string | null, workspaces: { id: string; name: string }[], current: AtriumCardWorkspace): string {
  let old: AtriumCardWorkspace[] = [];
  try {
    const p = prev ? JSON.parse(prev) : null;
    if (p && p.app === "atrium" && Array.isArray(p.workspaces)) old = p.workspaces;
  } catch {
    // start over
  }
  const list = workspaces.map((w) => {
    if (w.id === current.id) return current.email ? current : { id: current.id, name: current.name, channels: current.channels };
    const o = old.find((x) => x?.id === w.id);
    const email = cleanEmail(o?.email);
    return { id: w.id, name: w.name, channels: Array.isArray(o?.channels) ? o.channels : [], ...(email ? { email } : {}) };
  });
  return `${JSON.stringify({ app: "atrium", format: PAIRING_FORMAT, workspaces: list }, null, 2)}\n`;
}

export const LIMN_EVENTS = ["assigned", "completed", "step", "moved", "mention"] as const;
export type LimnEvent = (typeof LIMN_EVENTS)[number];

export interface LimnNote {
  vault: string;
  workspace: string;
  channel: string;
  event: LimnEvent;
  card: string;
  /** Who did it, in Limn. */
  by: LimnPerson | null;
  /** Who to tag: assignees, or the people @mentioned in a comment. */
  people: LimnPerson[];
  /** The step's title, the list moved to, or the comment's text. */
  detail: string;
  /** When it happened (ms). */
  at: number;
}

export function parseNote(text: string): LimnNote | null {
  let v: Record<string, unknown>;
  try {
    v = JSON.parse(text);
  } catch {
    return null;
  }
  if (!v || typeof v !== "object" || v.from !== "limn") return null;
  const event = v.event as LimnEvent;
  const card = str(v.card, 80);
  const vault = str(v.vault, 80);
  const channel = str(v.channel, 40);
  const at = typeof v.at === "number" && Number.isFinite(v.at) ? v.at : NaN;
  if (!LIMN_EVENTS.includes(event) || !ID.test(card) || !ID.test(vault) || !CHANNEL.test(channel) || typeof v.workspace !== "string" || Number.isNaN(at)) return null;
  const people = Array.isArray(v.people) ? v.people.slice(0, 20).map(person).filter((p): p is LimnPerson => !!p) : [];
  return { vault, workspace: str(v.workspace, 80), channel, event, card, by: person(v.by), people, detail: str(v.detail, 200).replace(/\s+/g, " ").trim(), at };
}

/** Limn member -> Atrium person: the member's email matches someone's signed-in
 *  (verified) email; or someone's own computer said "in this vault I'm this
 *  member" (view.limn); otherwise one Atrium name that matches. */
export function personFor(view: WorkspaceView, vault: string, p: LimnPerson): string | null {
  if (p.email) {
    const hits = [...view.emails].filter(([who, e]) => e.toLowerCase() === p.email && view.profiles.has(who));
    if (hits.length === 1) return hits[0][0];
  }
  const linked = view.limn.get(`${vault}:${p.id}`);
  if (linked && view.profiles.has(linked)) return linked;
  const name = p.name.toLowerCase();
  if (!name) return null;
  const all = [...view.profiles.values()];
  const exact = all.filter((x) => x.name.toLowerCase() === name);
  if (exact.length === 1) return exact[0].pubkey;
  const first = all.filter((x) => x.name.toLowerCase().split(/\s+/)[0] === name.split(/\s+/)[0]);
  return exact.length === 0 && first.length === 1 ? first[0].pubkey : null;
}

export function cardOpenUrl(card: string): string {
  return `https://limn.forme.md/open/card/${encodeURIComponent(card)}`;
}

function list(names: string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** The message Atrium posts for a note. Atrium writes the text itself, from
 *  the card title it read in the vault, so a note can't put words in your mouth. */
export function limnNotice(note: LimnNote, title: string, view: WorkspaceView): Draft {
  const tagged: string[] = [];
  const names = note.people.map((p) => {
    const who = personFor(view, note.vault, p);
    if (!who) return p.name || "someone";
    if (!tagged.includes(who)) tagged.push(who);
    return `@${displayName(view, who)}`;
  });
  const t = `**${title.replace(/\*/g, "").replace(/\s+/g, " ").trim() || "Untitled card"}**`;
  const detail = note.detail.replace(/\*/g, "");
  const text = {
    assigned: names.length ? `assigned ${t} to ${list(names)}` : `unassigned ${t}`,
    completed: `completed ${t}`,
    step: `checked off “${detail || "a step"}” on ${t}`,
    moved: `moved ${t} to ${detail || "another list"}`,
    mention: `mentioned ${list(names)} on ${t}${detail ? `: “${detail}”` : ""}`
  }[note.event];
  return { kind: "message", room: note.channel, content: `${text}\n${cardOpenUrl(note.card)}`, tags: [["via", "limn"], ...tagged.map((p) => ["p", p])] };
}

export type NoteDecision = { act: "post"; vault: LimnVault } | { act: "wait" } | { act: "drop"; why: string };

/** Whether this computer's open workspace should post a note now. */
export function decideNote(note: LimnNote, vaults: LimnVault[] | null, workspaceId: string, knownWorkspaces: string[], view: WorkspaceView, now: number): NoteDecision {
  if (now - note.at > NOTE_MAX_AGE_MS) return { act: "drop", why: "too old" };
  if (note.workspace !== workspaceId) return knownWorkspaces.includes(note.workspace) ? { act: "wait" } : { act: "drop", why: "not a workspace here" };
  const vault = vaults?.find((v) => v.id === note.vault);
  if (!vault) return vaults ? { act: "drop", why: "unknown vault" } : { act: "wait" };
  if (!vault.atrium || vault.atrium.workspace !== note.workspace || vault.atrium.channel !== note.channel) return { act: "drop", why: "vault not linked to this channel" };
  if (!view.channels.some((c) => c.id === note.channel && !c.archived)) return { act: "drop", why: "no such channel" };
  return { act: "post", vault };
}

/** The message's text without the card link line: the card preview shows it. */
export function noticeText(text: string): string {
  return text.replace(/\n?https:\/\/limn\.forme\.md\/open\/card\/[A-Za-z0-9_%-]+\s*$/, "");
}
