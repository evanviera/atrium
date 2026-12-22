import type { Draft, Via } from "./events";
import type { WorkspaceView } from "./state";
import { NOTE_MAX_AGE_MS, noticeText } from "./pairing.js";

// Cerno, Forme's review app, on this computer (docs/forme-pairing.md): "Post to
// Atrium" there leaves a note naming a version and a frame, and Atrium posts it
// as you. The words are Atrium's own, from the kind of update and the version's
// name in the review folder, so a note can't put words in your mouth.

const PROJECT = /^project_[0-9a-f]{16}$/;
const MEDIA = /^[0-9a-f]{16}$/;
const CHANNEL = /^[a-z0-9-]{1,40}$/;
/** A client link: the link's id, and its key after the "#". */
const SHARE_URL = /^https:\/\/review\.forme\.md\/s\/[A-Za-z0-9_-]{16}#[0-9a-f]{64}$/;

export const CERNO_EVENTS = ["link", "approved", "share", "client-note"] as const;
export type CernoEvent = (typeof CERNO_EVENTS)[number];

export interface CernoNote {
  project: string;
  workspace: string;
  channel: string;
  event: CernoEvent;
  /** The version it's about; a client link may not name one. */
  media: string | null;
  /** 0-based, as in the link; null when it's about the whole version. */
  frame: number | null;
  /** How many more versions a client link holds. */
  more: number;
  /** The client link, for "share". */
  url: string;
  at: number;
}

/** A version in a review folder on this computer (src-tauri/src/cerno.rs). */
export interface ReviewItem {
  project: string;
  /** The file's name without its extension. */
  name: string;
  /** 1 for a still. */
  frames: number;
  /** Its poster frame, as a data URL. */
  poster: string | null;
}

export function parseCernoNote(text: string): CernoNote | null {
  let v: Record<string, unknown>;
  try {
    v = JSON.parse(text);
  } catch {
    return null;
  }
  if (!v || typeof v !== "object" || v.from !== "cerno") return null;
  const event = v.event as CernoEvent;
  const whole = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= 0;
  const url = event === "share" && typeof v.url === "string" && SHARE_URL.test(v.url) ? v.url : "";
  const media = typeof v.media === "string" && MEDIA.test(v.media) ? v.media : null;
  if (!CERNO_EVENTS.includes(event) || typeof v.project !== "string" || !PROJECT.test(v.project) || typeof v.workspace !== "string" || typeof v.channel !== "string" || !CHANNEL.test(v.channel)) return null;
  if (typeof v.at !== "number" || !Number.isFinite(v.at) || (event === "share" ? !url : !media)) return null;
  return { project: v.project, workspace: v.workspace.slice(0, 80), channel: v.channel, event, media, frame: whole(v.frame) ? v.frame : null, more: whole(v.more) ? Math.min(v.more, 999) : 0, url, at: v.at };
}

/** The review folders on Cerno's card. Null when Cerno hasn't run here. */
export function parseCernoApp(text: string | null): string[] | null {
  try {
    const v = JSON.parse(text ?? "null") as { app?: unknown; projects?: { id?: unknown }[] } | null;
    if (v?.app !== "cerno" || !Array.isArray(v.projects)) return null;
    return v.projects.map((p) => p?.id).filter((id): id is string => typeof id === "string" && PROJECT.test(id));
  } catch {
    return null;
  }
}

/** Whether this computer's open workspace should post a note now. */
export function decideCernoNote(note: CernoNote, projects: string[] | null, workspaceId: string, knownWorkspaces: string[], view: WorkspaceView, now: number): { act: "post" } | { act: "wait" } | { act: "drop"; why: string } {
  if (now - note.at > NOTE_MAX_AGE_MS) return { act: "drop", why: "too old" };
  if (note.workspace !== workspaceId) return knownWorkspaces.includes(note.workspace) ? { act: "wait" } : { act: "drop", why: "not a workspace here" };
  if (!projects) return { act: "wait" };
  if (!projects.includes(note.project)) return { act: "drop", why: "unknown review folder" };
  if (!view.channels.some((c) => c.id === note.channel && !c.archived)) return { act: "drop", why: "no such channel" };
  return { act: "post" };
}

/** A link anyone can click: it opens Cerno, or says what it is without it. */
export function reviewUrl(project: string, media: string, frame: number | null): string {
  return `https://forme.md/open/cerno/${project}/${media}${frame ? `?frame=${frame}` : ""}`;
}

/** The message Atrium posts for a note. `item` is null only for a client link whose version isn't here. */
export function cernoNotice(note: CernoNote, item: ReviewItem | null): Draft {
  const name = item ? `**${item.name.replace(/\*/g, "").replace(/\s+/g, " ").trim() || "Untitled"}**` : "";
  const frame = item && item.frames > 1 && note.frame !== null ? `frame ${note.frame + 1} of ` : "";
  const others = note.more ? ` and ${note.more} more` : "";
  const text = {
    link: `shared ${frame}${name}`,
    approved: `approved ${name}`,
    share: name ? `made a client link for ${name}${others}` : "made a client link",
    "client-note": `got client notes on ${name}`
  }[note.event];
  const link = note.event === "share" ? note.url : reviewUrl(note.project, note.media!, item && item.frames > 1 ? note.frame : null);
  return { kind: "message", room: note.channel, content: `${text}\n${link}`, tags: [["via", "cerno"]] };
}

/** An update's text without its link line: the preview under it shows that. */
export function viaText(via: Via | undefined, text: string): string {
  if (via === "limn") return noticeText(text);
  if (via !== "cerno") return text;
  return text.replace(/\n?https:\/\/forme\.md\/open\/cerno\/[a-z0-9_]+\/[0-9a-f]+(\?frame=\d+)?\s*$/, "");
}
