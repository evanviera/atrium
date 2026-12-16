import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { WorkspaceState } from "./useWorkspace";
import type { Channel, Message, Profile } from "../lib/state";
import { displayName, findMentions } from "../lib/state.js";
import { mediaPath } from "../lib/layout.js";
import { dayLabel, sameDay } from "../lib/time.js";
import { draftKey, loadOpenThreads, saveOpenThreads } from "../lib/prefs.js";
import { messageLink, threadOf } from "../lib/messageLinks.js";
import { WORKSPACE_ROOM } from "../lib/events.js";
import { RoomHeader } from "./RoomHeader.js";
import { MessageItem } from "./MessageItem.js";
import { extOf, imageTag, prepareImage } from "../lib/images.js";
import { fileTag, prepareFile } from "../lib/files.js";
import { Composer } from "./Composer.js";
import { NowLine } from "./NowLine.js";
import { MarkupEditor } from "./MarkupEditor.js";
import type { FormeLinkTools } from "./LinkPreviews";
import type { ImageRef } from "../lib/images";
import type { Mark } from "../lib/markup";
import { markupTag, pinNotes } from "../lib/markup.js";

interface Props {
  ws: WorkspaceState;
  room: string;
  channel: Channel | undefined;
  people: Profile[];
  title: string;
  /** A message to scroll to (from search); opens its thread if it's a reply. */
  focus?: { id: string; threadOf?: string; n: number } | null;
  linkTools?: FormeLinkTools;
}

/** A channel or DM: header, the "now" line, messages with their threads inline, and the composer. */
export function RoomView({ ws, room, channel, people, title, focus, linkTools }: Props) {
  const { view, me, publish } = ws;
  const messages = view.rooms.get(room) ?? [];
  const listRef = useRef<HTMLDivElement>(null);
  const stuck = useRef(true);
  const [openThreads, setOpenThreads] = useState(loadOpenThreads);
  const [editing, setEditing] = useState<string | null>(null);
  const firstUnread = useRef(ws.marks[room] ?? 0);
  const [marking, setMarking] = useState<{ m: Message; img: ImageRef; src: string; marks: Mark[] } | null>(null);

  const toggleThread = (id: string, open?: boolean) => {
    setOpenThreads((s) => {
      const next = new Set(s);
      if (open ?? !next.has(id)) next.add(id);
      else next.delete(id);
      saveOpenThreads(next);
      return next;
    });
  };

  const [newHidden, setNewHidden] = useState(false);
  const jumpToNew = () => {
    stuck.current = false;
    listRef.current?.querySelector(".new-divider")?.scrollIntoView({ block: "start" });
  };
  // Opening a room with something new: start at the first message you haven't seen.
  useLayoutEffect(() => {
    if (focus || !listRef.current?.querySelector(".new-divider")) return;
    jumpToNew();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // While the line is scrolled out of sight above, offer a way back to it.
  useEffect(() => {
    const list = listRef.current;
    const line = list?.querySelector(".new-divider");
    if (!list || !line) return;
    const io = new IntersectionObserver(([e]) => setNewHidden(!e.isIntersecting && e.boundingClientRect.top < (e.rootBounds?.top ?? 0)), { root: list });
    io.observe(line);
    return () => io.disconnect();
  });

  useEffect(() => {
    if (!focus) return;
    const parent = focus.threadOf ?? threadOf(view, room, focus.id);
    if (parent) toggleThread(parent, true);
    stuck.current = false;
    requestAnimationFrame(() => {
      const el = listRef.current?.querySelector(`[data-id="${focus.id}"]`);
      el?.scrollIntoView({ block: "center" });
      el?.classList.add("focused");
      setTimeout(() => el?.classList.remove("focused"), 1600);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.n]);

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

  const send = async (text: string, files: File[], replyTo?: string) => {
    const tags: string[][] = [];
    if (replyTo) tags.push(["reply", replyTo]);
    // Save each file first; the message carries its hash (and, for images, a preview).
    for (const file of files) {
      if (extOf(file)) {
        const { ref, bytes } = await prepareImage(file);
        await ws.saveFile(mediaPath("image", Date.now(), displayName(view, me), ref.hash, ref.ext), bytes);
        tags.push(imageTag(ref));
      } else {
        const { ref, bytes } = await prepareFile(file);
        await ws.saveFile(mediaPath("file", Date.now(), ref.name.replace(/\.[^.]*$/, ""), ref.hash, ref.ext), bytes);
        tags.push(fileTag(ref));
      }
    }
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

  /** Markup goes in the image's thread: the image again, plus the drawing. */
  const postMarkup = async (marks: Mark[]) => {
    if (!marking) return;
    const parent = marking.m.replyTo ?? marking.m.id;
    const tags = [["reply", parent], imageTag(marking.img), markupTag({ image: marking.img.hash, marks })];
    stuck.current = true;
    await publish({ kind: "message", room, content: pinNotes(marks), tags });
    toggleThread(parent, true);
    setMarking(null);
  };

  const remove = (m: Message) => void publish({ kind: "delete", room, content: "", tags: [["e", m.id]] });
  const react = (m: Message, emoji: string) => {
    const mine = m.reactions.find((r) => r.emoji === emoji)?.by.includes(me);
    void publish({ kind: "react", room, content: emoji, tags: mine ? [["e", m.id], ["off", "1"]] : [["e", m.id]] });
  };

  const copyLink = (m: Message) => void navigator.clipboard?.writeText(messageLink({ workspace: ws.id, room, id: m.id }));

  const describe = (text: string) => {
    if (!channel) return;
    const tags = [["c", channel.id], ["name", channel.name]];
    if (channel.archived) tags.push(["archived", "1"]);
    void publish({ kind: "channel", room: WORKSPACE_ROOM, tags, content: text });
  };

  const placeholder = channel ? `Message #${channel.name}` : `Message ${title}`;
  let shownDivider = false;

  return (
    <section className="room">
      <RoomHeader title={title} channel={channel} muted={ws.muted.has(room)} onMute={() => ws.toggleMute(room)} onDescribe={describe} />
      {channel && <NowLine now={view.now.get(room)} view={view} onSet={(text) => void publish({ kind: "now", room, content: text })} />}
      <div className="messages-wrap">
      {newHidden && (
        <button className="btn small jump-new" onClick={jumpToNew}>
          New since you left ↑
        </button>
      )}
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
                onReply={(text, files) => send(text, files, m.id)}
                replyDraft={draftKey(ws.id, room, m.id)}
                saved={ws.saved}
                onSave={(msg) => ws.toggleSaved(room, msg.id)}
                onCopyLink={copyLink}
                onEdit={setEditing}
                onSaveEdit={edit}
                onDelete={remove}
                onReact={react}
                onMarkup={(msg, img, src, marks) => setMarking({ m: msg, img, src, marks })}
                imageUrl={ws.imageUrl}
                onOpenFile={ws.openFile}
                linkTools={linkTools}
              />
            </div>
          );
        })}
      </div>
      </div>
      {marking && <MarkupEditor img={marking.img} src={marking.src} initial={marking.marks} onPost={postMarkup} onCancel={() => setMarking(null)} />}
      <Composer key={room} people={people} placeholder={placeholder} draft={draftKey(ws.id, room)} onSend={(t, files) => send(t, files)} images autoFocus onEditLast={() => {
        const mine = [...messages].reverse().find((m) => m.author === me && !m.deleted);
        if (mine) setEditing(mine.id);
      }} />
    </section>
  );
}
