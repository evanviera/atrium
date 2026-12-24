import type { WorkspaceState } from "./useWorkspace";
import type { Message } from "../lib/state";
import { displayName } from "../lib/state.js";
import { dmPeer } from "../lib/events.js";
import { dayLabel, clock, whenText } from "../lib/time.js";
import { Avatar } from "./Avatar.js";
import { EmptyState } from "./EmptyState.js";

/** Messages you saved for later, newest saved first. Kept on this computer. */
export function SavedView({ ws, onOpen }: { ws: WorkspaceState; onOpen(room: string, messageId: string, threadOf?: string): void }) {
  const { view, me, saved, toggleSaved, later } = ws;
  const reminders = [...later.reminders].sort((a, b) => a.at - b.at);
  const find = (room: string, id: string): Message | undefined => {
    for (const m of view.rooms.get(room) ?? []) {
      if (m.id === id) return m;
      const r = m.replies.find((x) => x.id === id);
      if (r) return r;
    }
    return undefined;
  };
  const where = (room: string) => {
    const ch = view.channels.find((c) => c.id === room);
    return ch ? `# ${ch.name}` : displayName(view, dmPeer(room, me));
  };

  return (
    <section className="room search-view">
      <header className="room-head">
        <div className="room-title">
          <h1>Saved</h1>
          <p className="room-purpose">Messages to come back to, and reminders you've set. Only you see this list.</p>
        </div>
      </header>
      <div className="messages">
        {reminders.length > 0 && <h2 className="list-heading">Reminders</h2>}
        {reminders.map(({ id, room, at }) => {
          const m = find(room, id);
          if (!m || m.deleted) return null;
          return (
            <div key={`r-${id}`} className="saved-row">
              <button className="search-hit" onClick={() => onOpen(room, m.id, m.replyTo)}>
                <Avatar name={displayName(view, m.author)} pubkey={m.author} small />
                <span className="search-body">
                  <span className="search-meta">
                    <span className="message-author">{displayName(view, m.author)}</span>
                    <span className="muted">
                      {where(room)} · reminds you {whenText(at)}
                    </span>
                  </span>
                  <span className="message-text">{m.text || <span className="muted">{m.files.length ? "File" : "Image"}</span>}</span>
                </span>
              </button>
              <button className="btn ghost small" onClick={() => later.unremind(id)}>
                Cancel
              </button>
            </div>
          );
        })}
        {reminders.length > 0 && saved.length > 0 && <h2 className="list-heading">Saved</h2>}
        {saved.length === 0 && reminders.length === 0 && (
          <EmptyState icon="bookmark" title="Nothing saved">
            Point at a message and choose Save to keep it here.
          </EmptyState>
        )}
        {saved.map(({ id, room }) => {
          const m = find(room, id);
          if (!m || m.deleted) return null;
          return (
            <div key={id} className="saved-row">
              <button className="search-hit" onClick={() => onOpen(room, m.id, m.replyTo)}>
                <Avatar name={displayName(view, m.author)} pubkey={m.author} small />
                <span className="search-body">
                  <span className="search-meta">
                    <span className="message-author">{displayName(view, m.author)}</span>
                    <span className="muted">
                      {where(room)}
                      {m.replyTo ? ", in a thread" : ""} · {dayLabel(m.at)} {clock(m.at)}
                    </span>
                  </span>
                  <span className="message-text">{m.text || <span className="muted">{m.files.length ? "File" : "Image"}</span>}</span>
                </span>
              </button>
              <button className="btn ghost small" onClick={() => toggleSaved(room, id)}>
                Remove
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}
