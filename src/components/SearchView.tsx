import { useMemo, useState } from "react";
import type { WorkspaceState } from "./useWorkspace";
import { isEmpty, parseQuery, search } from "../lib/search.js";
import { displayName } from "../lib/state.js";
import { dmPeer } from "../lib/events.js";
import { dayLabel, clock } from "../lib/time.js";
import { Avatar } from "./Avatar.js";
import { EmptyState } from "./EmptyState.js";
import { Icon } from "./Icon.js";

function highlight(text: string, words: string[]) {
  if (!words.length) return text;
  const re = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "gi");
  return text.split(re).map((part, i) => (i % 2 === 1 ? <mark key={i}>{part}</mark> : part));
}

/** Search everything this computer has: every channel and your DMs. */
export function SearchView({ ws, onOpen }: { ws: WorkspaceState; onOpen(room: string, messageId: string, threadOf?: string): void }) {
  const { view, me } = ws;
  const [q, setQ] = useState("");
  const parsed = useMemo(() => parseQuery(q), [q]);
  const hits = useMemo(() => search(view, me, parsed), [view, me, parsed]);
  const words = parsed.words;
  const add = (f: string) => setQ((cur) => `${cur.trim()} ${f}`.trimStart());
  const where = (room: string) => view.channels.find((c) => c.id === room)?.name ?? null;

  return (
    <section className="room search-view">
      <header className="room-head">
        <div className="search-box">
          <Icon name="search" />
          <input className="search-input" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search messages, names and files" aria-label="Search" />
          <div className="search-filters" aria-label="Filters">
            {["from:", "in:#", "has:image", "has:file", "has:link", "after:", "before:"].map((f) => (
              <button key={f} className="btn ghost small" onClick={() => add(f.endsWith(":") || f.endsWith("#") ? f : `${f} `)}>
                {f}
              </button>
            ))}
          </div>
        </div>
      </header>
      <div className="messages">
        {!isEmpty(parsed) && hits.length === 0 && (
          <EmptyState icon="search" title={`Nothing matches “${q.trim()}”`}>
            Try fewer words, or take a filter off.
          </EmptyState>
        )}
        {isEmpty(parsed) && (
          <EmptyState icon="search" title="Search everything">
            Every channel and your direct messages, threads included. The filters above narrow it down, like from:Ann or after:2026-12-01.
          </EmptyState>
        )}
        {hits.map(({ message: m, room }) => {
          const ch = where(room);
          return (
            <button key={m.id} className="search-hit" onClick={() => onOpen(room, m.id, m.replyTo)}>
              <Avatar name={displayName(view, m.author)} pubkey={m.author} small />
              <span className="search-body">
                <span className="search-meta">
                  <span className="message-author">{displayName(view, m.author)}</span>
                  <span className="muted">
                    {ch ? `# ${ch}` : displayName(view, dmPeer(room, me))}
                    {m.replyTo ? ", in a thread" : ""} · {dayLabel(m.at)} {clock(m.at)}
                  </span>
                </span>
                <span className="message-text">{m.text ? highlight(m.text, words) : <span className="muted">{m.files.length ? m.files.map((f) => f.name).join(", ") : "Image"}</span>}</span>
              </span>
            </button>
          );
        })}
        {hits.length === 100 && <p className="empty">Showing the 100 newest matches. Add a word to narrow it down.</p>}
      </div>
    </section>
  );
}
