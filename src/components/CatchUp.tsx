import type { WorkspaceState } from "./useWorkspace";
import type { Message } from "../lib/state";
import { displayName } from "../lib/state.js";
import { dmPeer, isDm } from "../lib/events.js";
import { viaText } from "../lib/cerno.js";
import { RichText } from "../lib/richText.js";
import { ago } from "../lib/time.js";
import { Avatar } from "./Avatar.js";
import { EmptyState } from "./EmptyState.js";

/** Everything you missed in one place, instead of a sidebar full of counts. */
export function CatchUp({ ws, onOpen, greeting }: { ws: WorkspaceState; onOpen(room: string): void; greeting?: boolean }) {
  const { view, me, marks, markAllRead, markRead } = ws;
  const people = [...view.profiles.values()];
  const sections: { room: string; label: string; items: Message[]; forMe: boolean }[] = [];
  for (const [room, list] of view.rooms) {
    const since = marks[room] ?? 0;
    const channel = view.channels.find((c) => c.id === room && !c.archived);
    if (!channel && !(isDm(room) && room.split(":").includes(me))) continue;
    const items: Message[] = [];
    for (const m of list) {
      if (!m.deleted && m.at > since && m.author !== me) items.push(m);
      for (const r of m.replies) if (!r.deleted && r.at > since && r.author !== me) items.push(r);
    }
    if (items.length === 0) continue;
    items.sort((a, b) => a.at - b.at);
    const label = channel ? `# ${channel.name}` : displayName(view, dmPeer(room, me));
    sections.push({ room, label, items, forMe: isDm(room) || items.some((m) => m.mentions.includes(me)) });
  }
  sections.sort((a, b) => Number(b.forMe) - Number(a.forMe) || b.items[b.items.length - 1].at - a.items[a.items.length - 1].at);

  return (
    <section className="room catch-up">
      <header className="room-head">
        <div className="room-title">
          <h1>Catch up</h1>
          <p className="room-purpose">{greeting ? `${dayGreeting()}. Here's what came in since you were last here.` : "What you missed, with direct messages and mentions first."}</p>
        </div>
        {sections.length > 0 && (
          <button className="btn" onClick={markAllRead}>
            Mark all read
          </button>
        )}
      </header>
      <div className="messages">
        {sections.length === 0 && (
          <EmptyState icon="check" title="You're all caught up">
            New messages, replies and mentions gather here, so you can read them in one go.
          </EmptyState>
        )}
        {sections.map((s) => (
          <div className="catch-section" key={s.room}>
            <div className="catch-head">
              <button className="catch-room" onClick={() => onOpen(s.room)}>
                {s.label}
              </button>
              <span className="muted">
                {s.items.length} new · {ago(s.items[s.items.length - 1].at)}
              </span>
              <button className="btn ghost small" onClick={() => markRead(s.room)}>
                Mark read
              </button>
            </div>
            {s.items.slice(-5).map((m) => (
              <div key={m.id} className={`catch-item${m.mentions.includes(me) ? " for-me" : ""}`}>
                <Avatar name={displayName(view, m.author)} pubkey={m.author} small />
                <div>
                  <span className="message-author">{displayName(view, m.author)}</span>
                  {m.replyTo && <span className="muted"> replied in a thread</span>}
                  <div className="message-text">
                    {m.text ? <RichText text={viaText(m.via, m.text)} people={people} me={me} /> : <span className="muted">Posted {m.images.length === 1 ? "an image" : `${m.images.length} images`}</span>}
                  </div>
                </div>
              </div>
            ))}
            {s.items.length > 5 && (
              <button className="thread-toggle" onClick={() => onOpen(s.room)}>
                {s.items.length - 5} more in {s.label}
              </button>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

function dayGreeting(): string {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}
