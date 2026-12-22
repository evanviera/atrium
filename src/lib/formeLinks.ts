// Links to other Forme apps, shown as small previews under a message.
//
// Limn: "Copy card link" gives limn://card/<id>; Slack messages and the web
// use https://limn.forme.md/open/card/<id>. Only the id travels in the link.
// When this computer has the Limn workspace folder, the preview reads the
// card itself (cards/<id>.md) so it stays live.
//
// Locus: "Copy link" on a folder or the board gives
// https://forme.md/open/locus/board/<id>?folder=<path inside the board>
// (locus://board/<id>?folder=… also works). The preview comes from Locus's
// pairing card and the board's own shared previews (src-tauri/src/locus.rs).
//
// Cerno: "Copy link to this frame" gives cerno://open/<project>/<version>?frame=<n>
// (0-based, shown +1); Atrium's own posts use https://forme.md/open/cerno/....
// The preview is the version's name and poster frame from the review folder
// (src-tauri/src/cerno.rs).

export interface FormeLink {
  app: "limn" | "locus" | "cerno";
  kind: "card" | "board" | "review";
  /** The card, the board, or (Cerno) the version. */
  id: string;
  /** Locus: the folder inside the board ("" for the whole board). */
  folder: string;
  /** Cerno: the review project, and the frame if the link names one (0-based). */
  project?: string;
  frame?: number;
  /** The link as written in the message. */
  url: string;
  /** What opens it in the app. */
  open: string;
}

const LINKS =
  /(?:limn:\/\/card\/|https:\/\/limn\.forme\.md\/open\/card\/)([A-Za-z0-9_%-]{1,120})|(?:locus:\/\/board\/|https:\/\/forme\.md\/open\/locus\/board\/)([A-Za-z0-9_-]{8,80})(?:\?folder=([^\s<>()&#]*[^\s<>()&#.,!?;:'"]))?|(?:cerno:\/\/open\/|https:\/\/forme\.md\/open\/cerno\/)(project_[0-9a-f]{16})\/([0-9a-f]{16})(?![0-9A-Za-z_-])(?:\?frame=(\d{1,9}))?/g;

function decode(s: string): string | null {
  try {
    return decodeURIComponent(s);
  } catch {
    return null;
  }
}

/** A folder path inside a board: plain segments only. */
function cleanFolder(raw: string | undefined): string | null {
  if (!raw) return "";
  const folder = decode(raw)?.replace(/^\/+|\/+$/g, "");
  if (folder == null || folder.length > 500 || /[\\\0]/.test(folder)) return null;
  if (folder === "") return "";
  return folder.split("/").some((p) => p === "" || p === "." || p === ".." || p === ".locus") ? null : folder;
}

/** Locus's own link form, each folder segment encoded. */
export function locusOpen(id: string, folder: string): string {
  return `locus://board/${id}${folder ? `?folder=${folder.split("/").map(encodeURIComponent).join("/")}` : ""}`;
}

export function findFormeLinks(text: string): FormeLink[] {
  const out: FormeLink[] = [];
  for (const m of text.matchAll(LINKS)) {
    let link: FormeLink;
    if (m[1] !== undefined) {
      const id = decode(m[1]);
      if (!id || !/^[A-Za-z0-9_-]{1,80}$/.test(id)) continue;
      link = { app: "limn", kind: "card", id, folder: "", url: m[0], open: `limn://card/${id}` };
    } else if (m[4] !== undefined) {
      const frame = m[6] === undefined ? undefined : Number(m[6]);
      link = { app: "cerno", kind: "review", id: m[5], folder: "", project: m[4], frame, url: m[0], open: `cerno://open/${m[4]}/${m[5]}${frame === undefined ? "" : `?frame=${frame}`}` };
    } else {
      const folder = cleanFolder(m[3]);
      if (folder === null) continue;
      link = { app: "locus", kind: "board", id: m[2], folder, url: m[0], open: locusOpen(m[2], folder) };
    }
    if (out.some((l) => l.app === link.app && l.id === link.id && l.folder === link.folder && l.frame === link.frame)) continue;
    out.push(link);
    if (out.length >= 3) break;
  }
  return out;
}

/** What Atrium knows about a Locus board on this computer (src-tauri/src/locus.rs). */
export interface LocusBoard {
  board: string;
  folder: string | null;
  images: number;
  /** Counting stopped early: "N+ images". */
  more: boolean;
  /** Small shared previews, as data URLs. */
  thumbs: string[];
}

export interface LimnCard {
  title: string;
  boardId: string;
  listId: string;
  due: string;
  completed: boolean;
  archived: boolean;
  steps: { done: number; total: number };
  /** Filled in from boards/<boardId>.json when it's there. */
  board?: string;
  list?: string;
}

/** Read a Limn card file's frontmatter (one `key: <JSON>` per line). */
export function parseLimnCard(text: string): LimnCard | null {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  if (!m) return null;
  const fields: Record<string, unknown> = {};
  for (const line of m[1].split(/\r?\n/)) {
    const at = line.indexOf(": ");
    if (at < 1) continue;
    try {
      fields[line.slice(0, at)] = JSON.parse(line.slice(at + 2));
    } catch {
      // a value we don't need
    }
  }
  if (typeof fields.title !== "string") return null;
  const subtasks = Array.isArray(fields.subtasks) ? (fields.subtasks as { completed?: unknown }[]) : [];
  return {
    title: fields.title.slice(0, 200),
    boardId: typeof fields.boardId === "string" ? fields.boardId : "",
    listId: typeof fields.listId === "string" ? fields.listId : "",
    due: typeof fields.due === "string" ? fields.due : "",
    completed: fields.completed === true,
    archived: fields.archived === true,
    steps: { done: subtasks.filter((s) => s?.completed === true).length, total: subtasks.length }
  };
}

/** Board and list names from a Limn board file. */
export function limnNames(boardJson: string | null, listId: string): { board?: string; list?: string } {
  if (!boardJson) return {};
  try {
    const b = JSON.parse(boardJson) as { name?: unknown; lists?: { id?: unknown; name?: unknown }[] };
    const list = Array.isArray(b.lists) ? b.lists.find((l) => l?.id === listId) : undefined;
    return { board: typeof b.name === "string" ? b.name : undefined, list: typeof list?.name === "string" ? list.name : undefined };
  } catch {
    return {};
  }
}
