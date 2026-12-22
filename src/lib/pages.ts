import type { AtriumEvent } from "./events";
import { isDm, VIA, WORKSPACE_ROOM } from "./events.js";
import type { Message, WorkspaceView } from "./state";
import { displayName, personOf } from "./state.js";
import { localDay } from "./layout.js";

// Readable pages in the shared folder: one Markdown page per channel per day
// (Chat/<channel>/<YYYY>/<YYYY-MM-DD>.md) and a README.md. They're a copy of
// the signed record for people to read in Finder, Drive or Dropbox; Atrium
// never reads them back.
//
// One computer writes them, so two never fight over the same file: the
// owner's most recently active computer, or, when the owner hasn't been
// around for a day, the most recently active admin's. Every computer works
// this out from the same history and gets the same answer.

const DAY = 86_400_000;

/** The computer that writes the pages, or null if nobody can yet. */
export function pageWriter(view: WorkspaceView, events: Iterable<AtriumEvent>, now = Date.now()): string | null {
  const lastByDevice = new Map<string, number>();
  for (const e of events) {
    if (isDm(e.room) || view.members.unlinked.has(e.pubkey)) continue;
    if ((lastByDevice.get(e.pubkey) ?? 0) < e.at) lastByDevice.set(e.pubkey, e.at);
  }
  const latestOf = (person: string): [string, number] | null => {
    let best: [string, number] | null = null;
    for (const [dev, at] of lastByDevice) {
      if (personOf(view, dev) === person && (!best || at > best[1] || (at === best[1] && dev < best[0]))) best = [dev, at];
    }
    return best;
  };
  const owner = view.members.owner;
  const ownerBest = owner && !view.members.removed.has(owner) ? latestOf(owner) : null;
  if (ownerBest && now - ownerBest[1] < DAY) return ownerBest[0];
  let pick: [string, number] | null = null;
  for (const admin of view.members.admins) {
    if (view.members.removed.has(admin)) continue;
    const b = latestOf(admin);
    if (b && (!pick || b[1] > pick[1] || (b[1] === pick[1] && b[0] < pick[0]))) pick = b;
  }
  if (pick && (!ownerBest || pick[1] > ownerBest[1])) return pick[0];
  return ownerBest?.[0] ?? pick?.[0] ?? null;
}

function time(at: number): string {
  return new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function longDate(at: number): string {
  return new Date(at).toLocaleDateString([], { weekday: "long", year: "numeric", month: "long", day: "numeric" });
}

/** Message text as Markdown that can't break the page (no raw HTML, no stray headings). */
function body(text: string): string {
  return text
    .replace(/</g, "&lt;")
    .split("\n")
    .map((l) => (/^\s*#/.test(l) ? `\\${l.trimStart()}` : l))
    .join("\n");
}

function entry(view: WorkspaceView, m: Message, quote: boolean, day: string): string[] {
  const when = localDay(m.at) === day ? time(m.at) : `${localDay(m.at)} ${time(m.at)}`;
  const head = `**${displayName(view, m.author)}** · ${when}${m.edited ? " (edited)" : ""}${m.via ? ` · from ${VIA[m.via]}` : ""}`;
  const lines = [head];
  if (m.text.trim()) lines.push(...body(m.text).split("\n"));
  for (const img of m.images) lines.push(`*Picture: …${img.hash.slice(0, 12)}.${img.ext} (in Images)*`);
  for (const f of m.files) lines.push(`*File: ${f.name} (…${f.hash.slice(0, 12)}.${f.ext}, in Files)*`);
  if (m.reactions.length) lines.push(m.reactions.map((r) => `${r.emoji} ${r.by.length}`).join("  "));
  const out = quote ? lines.map((l) => (l ? `> ${l}` : ">")) : lines;
  // Two spaces end a Markdown line without starting a paragraph.
  return out.map((l, i) => (i < out.length - 1 ? `${l}  ` : l));
}

export interface Page {
  path: string;
  text: string;
}

/** Every channel's day pages, plus README.md. */
export function buildPages(view: WorkspaceView, workspaceName: string): Page[] {
  const pages: Page[] = [];
  for (const ch of view.channels) {
    const byDay = new Map<string, Message[]>();
    for (const m of view.rooms.get(ch.id) ?? []) {
      if (m.deleted && m.replies.every((r) => r.deleted)) continue;
      const d = localDay(m.at);
      byDay.set(d, [...(byDay.get(d) ?? []), m]);
    }
    for (const [d, msgs] of byDay) {
      const lines = [`# #${ch.name} · ${longDate(msgs[0].at)}`, "", "<!-- Written by Atrium from the signed record in atrium-data/. Changes here are overwritten. -->", ""];
      for (const m of msgs) {
        lines.push(...(m.deleted ? ["*(message removed)*"] : entry(view, m, false, d)), "");
        for (const r of m.replies.filter((x) => !x.deleted)) lines.push(...entry(view, r, true, d), "");
      }
      pages.push({ path: `Chat/${ch.id}/${d.slice(0, 4)}/${d}.md`, text: `${lines.join("\n").trimEnd()}\n` });
    }
  }
  pages.push({ path: "README.md", text: readme(view, workspaceName) });
  return pages;
}

function readme(view: WorkspaceView, name: string): string {
  const channels = view.channels.filter((c) => !c.archived && c.id !== WORKSPACE_ROOM);
  return `# ${name}

This is the shared folder of the Atrium workspace **${name}**: the team's
chat history, kept in your own Drive or Dropbox.

- **Chat/**: one page per channel per day, easy to read and search.
  Atrium writes these; changes you make here are overwritten.
- **Images/** and **Files/**: everything posted in channels, by month. Each
  name starts with the day it was posted and ends with a short code Atrium
  uses to find it, so you may rename the middle part, but keep the code.
- **atrium-data/**: the signed record Atrium reads. Leave it alone.
- **AGENTS.md**: the format, for AI agents and scripts.

Direct messages are never stored here.

## Channels

${channels.map((c) => `- #${c.name}${c.purpose ? `: ${c.purpose.replace(/\n/g, " ")}` : ""}`).join("\n") || "- (none yet)"}
`;
}
