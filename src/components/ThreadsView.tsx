import type { WorkspaceState } from "./useWorkspace";
import { displayName, last } from "../lib/state.js";
import { myThreads } from "../lib/threads.js";
import { threadsSince } from "../lib/personal.js";
import { dmPeer } from "../lib/events.js";
import { ago } from "../lib/time.js";
import { Avatar } from "./Avatar.js";
import { EmptyState } from "./EmptyState.js";

/** Every thread you're in, with a dot where there are replies you haven't seen. */
export function ThreadsView({ ws, onOpen }: { ws: WorkspaceState; onOpen(room: string, id: string): void }) {
  const { view, me } = ws;
  const rows = myThreads(view, me, ws.threadMarks, threadsSince(ws.id));
  const where = (room: string) => view.channels.find((c) => c.id === room)?.name ?? displayName(view, dmPeer(room, me));
  return (
    <section className="room search-view">
      <header className="room-head">
        <div className="room-title">
          <h1>Threads</h1>
          <p className="room-purpose">Threads you started, replied to or were mentioned in.</p>
        </div>
      </header>
      <div className="messages">
        {rows.length === 0 && (
          <EmptyState icon="chat" title="No threads yet">
            When you reply to a message, its thread shows up here.
          </EmptyState>
        )}
        {rows.map(({ room, m, lastAt, isNew }) => {
          const live = m.replies.filter((r) => !r.deleted);
          const lastR = last(live)!;
          return (
            <button key={m.id} className={`search-hit thread-row${isNew ? " new" : ""}`} onClick={() => onOpen(room, m.id)}>
              <Avatar name={displayName(view, m.author)} pubkey={m.author} small />
              <span className="search-body">
                <span className="search-meta">
                  <span className="message-author">{displayName(view, m.author)}</span>
                  <span className="muted">
                    {view.channels.some((c) => c.id === room) ? "#" : ""}
                    {where(room)} · {live.length} {live.length === 1 ? "reply" : "replies"} · last {ago(lastAt)}
                  </span>
                  {isNew && <span className="unread-dot" aria-label="New replies" />}
                </span>
                <span className="message-text">{m.text || <span className="muted">Pictures or files</span>}</span>
                <span className="thread-row-last muted">
                  {displayName(view, lastR.author)}: {lastR.text || "pictures or files"}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
