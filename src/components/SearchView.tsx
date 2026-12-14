import { useMemo, useState } from "react";
import type { WorkspaceState } from "./useWorkspace";
import { search } from "../lib/search.js";
import { displayName } from "../lib/state.js";
import { dmPeer } from "../lib/events.js";
import { dayLabel, clock } from "../lib/time.js";
import { Avatar } from "./Avatar.js";

function highlight(text: string, words: string[]) {
  if (!words.length) return text;
  const re = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "gi");
  return text.split(re).map((part, i) => (i % 2 === 1 ? <mark key={i}>{part}</mark> : part));
}

/** Search everything this computer has: every channel and your DMs. */
export function SearchView({ ws, onOpen }: { ws: WorkspaceState; onOpen(room: string, messageId: string, threadOf?: string): void }) {
  const { view, me } = ws;
  const [q, setQ] = useState("");
  const hits = useMemo(() => search(view, me, q), [view, me, q]);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const where = (room: string) => view.channels.find((c) => c.id === room)?.name ?? null;

  return (
    <section className="room search-view">
      <header className="room-head">
        <input className="search-input" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search messages and names" aria-label="Search" />
      </header>
      <div className="messages">
        {q && hits.length === 0 && <p className="empty">Nothing matches “{q}”.</p>}
        {!q && <p className="empty">Search every channel and your direct messages, threads included.</p>}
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
                <span className="message-text">{m.text ? highlight(m.text, words) : <span className="muted">Image</span>}</span>
              </span>
            </button>
          );
        })}
        {hits.length === 100 && <p className="empty">Showing the 100 newest matches. Add a word to narrow it down.</p>}
      </div>
    </section>
  );
}
