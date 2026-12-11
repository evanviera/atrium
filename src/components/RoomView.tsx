import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { WorkspaceState } from "./useWorkspace";
import type { Channel, Message, Profile } from "../lib/state";
import { findMentions } from "../lib/state.js";
import { dayLabel, sameDay } from "../lib/time.js";
import { loadOpenThreads, saveOpenThreads } from "../lib/prefs.js";
import { MessageItem } from "./MessageItem.js";
import { Composer } from "./Composer.js";
import { NowLine } from "./NowLine.js";

interface Props {
  ws: WorkspaceState;
  room: string;
  channel: Channel | undefined;
  people: Profile[];
  title: string;
}

/** A channel or DM: header, the "now" line, messages with their threads inline, and the composer. */
export function RoomView({ ws, room, channel, people, title }: Props) {
  const { view, me, publish } = ws;
  const messages = view.rooms.get(room) ?? [];
  const listRef = useRef<HTMLDivElement>(null);
  const stuck = useRef(true);
  const [openThreads, setOpenThreads] = useState(loadOpenThreads);
  const [editing, setEditing] = useState<string | null>(null);
  const firstUnread = useRef(ws.marks[room] ?? 0);

  const toggleThread = (id: string, open?: boolean) => {
    setOpenThreads((s) => {
      const next = new Set(s);
      if (open ?? !next.has(id)) next.add(id);
      else next.delete(id);
      saveOpenThreads(next);
      return next;
    });
  };

  // Stay at the bottom while you're at the bottom.
  useLayoutEffect(() => {
    const el = listRef.current;
    if (el && stuck.current) el.scrollTop = el.scrollHeight;
  });
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const onScroll = () => (stuck.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40);
    el.addEventListener("scroll", onScroll);
    return () => el.removeEventListener("scroll", onScroll);
  }, []);

  const send = async (text: string, replyTo?: string) => {
    const tags: string[][] = [];
    if (replyTo) tags.push(["reply", replyTo]);
    for (const p of findMentions(text, people)) tags.push(["p", p]);
    stuck.current = true;
    await publish({ kind: "message", room, content: text, tags });
    if (replyTo) toggleThread(replyTo, true);
  };

  const edit = async (m: Message, text: string) => {
    setEditing(null);
    if (text.trim() === m.text.trim()) return;
    const tags: string[][] = [["e", m.id]];
    for (const p of findMentions(text, people)) tags.push(["p", p]);
    await publish({ kind: "edit", room, content: text, tags });
  };

  const remove = (m: Message) => void publish({ kind: "delete", room, content: "", tags: [["e", m.id]] });
  const react = (m: Message, emoji: string) => {
    const mine = m.reactions.find((r) => r.emoji === emoji)?.by.includes(me);
    void publish({ kind: "react", room, content: emoji, tags: mine ? [["e", m.id], ["off", "1"]] : [["e", m.id]] });
  };

  const placeholder = channel ? `Message #${channel.name}` : `Message ${title}`;
  let shownDivider = false;

  return (
    <section className="room">
      <header className="room-head">
        <div className="room-title">
          <h1>{title}</h1>
          {channel?.purpose && <p className="room-purpose">{channel.purpose}</p>}
        </div>
      </header>
      {channel && <NowLine now={view.now.get(room)} view={view} onSet={(text) => void publish({ kind: "now", room, content: text })} />}
      <div className="messages" ref={listRef} role="log" aria-live="polite" aria-label={`Messages in ${title}`}>
        {messages.length === 0 && <p className="empty">{channel ? `This is the start of #${channel.name}.` : "This is the start of your conversation."}</p>}
        {messages.map((m, i) => {
          const prev = messages[i - 1];
          const newDay = !prev || !sameDay(prev.at, m.at);
          const unreadHere = !shownDivider && firstUnread.current > 0 && m.at > firstUnread.current && m.author !== me;
          if (unreadHere) shownDivider = true;
          const grouped = !newDay && !unreadHere && prev && prev.author === m.author && m.at - prev.at < 5 * 60_000 && prev.replies.length === 0 && !prev.deleted;
          return (
            <div key={m.id}>
              {newDay && (
                <div className="day-divider">
                  <span>{dayLabel(m.at)}</span>
                </div>
              )}
              {unreadHere && <div className="new-divider">New</div>}
              <MessageItem
                m={m}
                view={view}
                me={me}
                people={people}
                grouped={!!grouped}
                editing={editing}
                threadOpen={openThreads.has(m.id)}
                onToggleThread={() => toggleThread(m.id)}
                onReply={(text) => send(text, m.id)}
                onEdit={setEditing}
                onSaveEdit={edit}
                onDelete={remove}
                onReact={react}
              />
            </div>
          );
        })}
      </div>
      <Composer people={people} placeholder={placeholder} onSend={(t) => send(t)} autoFocus onEditLast={() => {
        const mine = [...messages].reverse().find((m) => m.author === me && !m.deleted);
        if (mine) setEditing(mine.id);
      }} />
    </section>
  );
}
