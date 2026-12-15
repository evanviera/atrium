// Links to other Forme apps, shown as small previews under a message.
//
// Limn: "Copy card link" gives limn://card/<id>; Slack messages and the web
// use https://limn.forme.md/open/card/<id>. Only the id travels in the link.
// When this computer has the Limn workspace folder, the preview reads the
// card itself (cards/<id>.md) so it stays live.

export interface FormeLink {
  app: "limn";
  kind: "card";
  id: string;
  /** The link as written in the message. */
  url: string;
  /** What opens it in the app. */
  open: string;
}

const LIMN = /(?:limn:\/\/card\/|https:\/\/limn\.forme\.md\/open\/card\/)([A-Za-z0-9_%-]{1,120})/g;

export function findFormeLinks(text: string): FormeLink[] {
  const out: FormeLink[] = [];
  for (const m of text.matchAll(LIMN)) {
    let id: string;
    try {
      id = decodeURIComponent(m[1]);
    } catch {
      continue;
    }
    if (!/^[A-Za-z0-9_-]{1,80}$/.test(id) || out.some((l) => l.id === id)) continue;
    out.push({ app: "limn", kind: "card", id, url: m[0], open: `limn://card/${id}` });
    if (out.length >= 3) break;
  }
  return out;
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
