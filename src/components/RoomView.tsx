import { useEffect, useState } from "react";
import type { WorkspaceState } from "./useWorkspace";
import type { Channel, Message, Profile } from "../lib/state";
import { displayName, findMentions, findMessage, last } from "../lib/state.js";
import { mediaPath, localDay } from "../lib/layout.js";
import { sameDay, clockIn, differentClock, myTimeZone } from "../lib/time.js";
import { draftKey, loadDraft, loadOpenThreads, saveDraft, saveOpenThreads } from "../lib/prefs.js";
import { messageLink, threadOf } from "../lib/messageLinks.js";
import { dmPeer, isDm, WORKSPACE_ROOM } from "../lib/events.js";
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
import type { Shot } from "./Lightbox";
import { Lightbox } from "./Lightbox.js";
import type { MenuAt } from "./ContextMenu";
import { ContextMenu } from "./ContextMenu.js";
import { messageMenu } from "./messageMenu.js";
import { ThreadPanel } from "./ThreadPanel.js";
import { allMessages, MediaView } from "./MediaView.js";
import { DayDivider } from "./DayDivider.js";
import { Icon } from "./Icon.js";
import { RoomStart } from "./RoomStart.js";
import { ScheduledBar } from "./SendLater.js";
import { useRoomScroll } from "./useRoomScroll.js";

interface Props {
  ws: WorkspaceState;
  room: string;
  channel: Channel | undefined;
  people: Profile[];
  title: string;
  /** A message to scroll to (from search); opens its thread if it's a reply. */
  focus?: { id: string; threadOf?: string; n: number } | null;
  linkTools?: FormeLinkTools;
  /** Threads open in a panel beside the room (default) or under their message. */
  threadsInline?: boolean;
  starred?: boolean;
  onStar?(): void;
  /** Open the invite link in Settings. */
  onInvite(): void;
}

/** A channel or DM: header, the "now" line, messages, the thread panel, and the composer. */
export function RoomView({ ws, room, channel, people, title, focus, linkTools, threadsInline = false, starred, onStar, onInvite }: Props) {
  const { view, me, publish } = ws;
  const messages = view.rooms.get(room) ?? [];
  const { listRef, stuck, newHidden, jumpToNew, show } = useRoomScroll(ws.id, room, !!focus);
  const [openThreads, setOpenThreads] = useState(loadOpenThreads);
  const [panel, setPanel] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [unreadFrom, setUnreadFrom] = useState(() => ws.marks[room] ?? 0);
  const [marking, setMarking] = useState<{ m: Message; img: ImageRef; src: string; marks: Mark[] } | null>(null);
  const [viewer, setViewer] = useState<{ shots: Shot[]; start: number } | null>(null);
  const [menu, setMenu] = useState<MenuAt | null>(null);
  const [deleteAsk, setDeleteAsk] = useState<string | null>(null);
  const [media, setMedia] = useState(false);
  const [editingNow, setEditingNow] = useState(false);
  const [dropped, setDropped] = useState<{ files: File[]; n: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [quoteN, setQuoteN] = useState(0);

  const lastReplyAt = (m: Message) => last(m.replies.filter((r) => !r.deleted))?.at ?? 0;
  const seeThread = (m: Message | undefined) => m && ws.markThreadSeen(m.id, lastReplyAt(m));

  const toggleThread = (id: string, open?: boolean) => {
    seeThread(messages.find((m) => m.id === id));
    if (!threadsInline) return setPanel((cur) => (open ?? cur !== id ? id : null));
    setOpenThreads((s) => {
      const next = new Set(s);
      if (open ?? !next.has(id)) next.add(id);
      else next.delete(id);
      saveOpenThreads(next);
      return next;
    });
  };
  const isOpen = (id: string) => (threadsInline ? openThreads.has(id) : panel === id);
  const panelMsg = panel ? messages.find((m) => m.id === panel) : undefined;
  // New replies in the open panel are seen as they arrive.
  useEffect(() => void seeThread(panelMsg), [panelMsg]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!focus) return;
    const parent = focus.threadOf ?? threadOf(view, room, focus.id);
    setMedia(false);
    if (parent) toggleThread(parent, true);
    show(parent && !threadsInline ? parent : focus.id);
    if (parent && !threadsInline) requestAnimationFrame(() => document.querySelector(`.thread-panel [data-id="${focus.id}"]`)?.scrollIntoView({ block: "center" }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.n]);

  // Esc closes the thread panel (when nothing else is open).
  useEffect(() => {
    if (!panel) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      // In a text box, Esc closes the panel only from its own empty reply box.
      const typing = t.closest?.("textarea, input") && !(t.closest(".thread-panel") && !(t as HTMLTextAreaElement).value);
      if (e.key !== "Escape" || viewer || menu || marking || typing) return;
      setPanel(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [panel, viewer, menu, marking]);

  /** The tags for a message: reply, files (saved first), mentions. */
  const prepare = async (text: string, files: File[], replyTo?: string) => {
    const tags: string[][] = [];
    if (replyTo) tags.push(["reply", replyTo]);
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
    return tags;
  };
  const send = async (text: string, files: File[], replyTo?: string) => {
    const tags = await prepare(text, files, replyTo);
    stuck.current = true;
    await publish({ kind: "message", room, content: text, tags });
    if (replyTo) toggleThread(replyTo, true);
  };
  const sendLater = async (text: string, files: File[], at: number, replyTo?: string) => {
    ws.later.schedule({ room, content: text, tags: await prepare(text, files, replyTo), at });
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

  const remove = (m: Message) => {
    setDeleteAsk(null);
    void publish({ kind: "delete", room, content: "", tags: [["e", m.id]] });
  };
  const react = (m: Message, emoji: string) => {
    const mine = m.reactions.find((r) => r.emoji === emoji)?.by.includes(me);
    void publish({ kind: "react", room, content: emoji, tags: mine ? [["e", m.id], ["off", "1"]] : [["e", m.id]] });
  };
  const copyLink = (m: Message) => void navigator.clipboard?.writeText(messageLink({ workspace: ws.id, room, id: m.id }));

  /** Reply quoting some words: they go at the top of the thread's reply box. */
  const quote = (m: Message, words: string) => {
    const key = draftKey(ws.id, room, m.id);
    const q = words.split("\n").map((l) => `> ${l}`).join("\n");
    const cur = loadDraft(key);
    saveDraft(key, `${q}\n${cur}`);
    setQuoteN((n) => n + 1);
    toggleThread(m.id, true);
  };

  const describe = (text: string) => {
    if (!channel) return;
    const tags = [["c", channel.id], ["name", channel.name]];
    if (channel.archived) tags.push(["archived", "1"]);
    void publish({ kind: "channel", room: WORKSPACE_ROOM, tags, content: text });
  };

  const markUnread = (m: Message) => {
    ws.markUnread(room, m.at);
    setUnreadFrom(m.at - 1);
  };

  // Every picture in the room, in order, for the viewer's ← and →.
  const shots = (): Shot[] =>
    allMessages(messages).flatMap((m) => m.images.map((img) => ({ img, message: m.id, marks: m.markup.filter((k) => k.image === img.hash).flatMap((k) => k.marks) })));
  const openImage = (m: Message, img: ImageRef) => {
    const list = shots();
    setViewer({ shots: list, start: Math.max(0, list.findIndex((s) => s.message === m.id && s.img.hash === img.hash)) });
  };
  const goTo = (id: string) => {
    setViewer(null);
    setMedia(false);
    const parent = threadOf(view, room, id);
    if (parent) toggleThread(parent, true);
    requestAnimationFrame(() => show(parent && !threadsInline ? parent : id));
  };

  const openMenu = (m: Message, x: number, y: number) => {
    const mine = m.author === me;
    const reminder = ws.later.reminders.find((r) => r.id === m.id);
    setMenu({
      x,
      y,
      items: messageMenu(m, {
        me,
        reply: m.replyTo ? undefined : () => toggleThread(m.id, true),
        react: (e) => react(m, e),
        saved: ws.saved.some((s) => s.id === m.id),
        toggleSaved: () => ws.toggleSaved(room, m.id),
        remindAt: reminder?.at ?? null,
        remind: (at) => (at ? ws.later.remind(room, m.id, at) : ws.later.unremind(m.id)),
        markUnread: () => markUnread(m),
        copyLink: () => copyLink(m),
        edit: mine && !m.via ? () => setEditing(m.id) : undefined,
        del: mine ? () => setDeleteAsk(m.id) : undefined
      })
    });
  };

  const sending = (m: Message) => (ws.pending.has(m.id) ? (ws.status === "live" ? "sending" : "stuck") : null);

  /** What every message row (and the thread panel) needs. */
  const item = {
    view,
    me,
    people,
    editing,
    inlineThreads: threadsInline,
    imageUrl: ws.imageUrl,
    fileUrl: ws.fileUrl,
    onEdit: setEditing,
    onSaveEdit: edit,
    onDelete: remove,
    onReact: react,
    saved: ws.saved,
    onSave: (msg: Message) => ws.toggleSaved(room, msg.id),
    onOpenFile: ws.openFile,
    onOpenImage: openImage,
    onDragOut: ws.dragOut,
    onMenu: openMenu,
    sending,
    onRetry: () => ws.session?.reconnect(),
    deleteAsk,
    onAskDelete: setDeleteAsk,
    linkTools
  };

  const jumpToDay = (day: string) => {
    const m = messages.find((x) => localDay(x.at) >= day) ?? last(messages);
    if (m) show(m.id, "start");
  };

  const placeholder = channel ? `Message #${channel.name}` : `Message ${title}`;
  const peer = isDm(room) ? dmPeer(room, me) : null;
  const peerTz = peer && peer !== me ? view.profiles.get(peer)?.tz : undefined;
  const scheduled = ws.later.scheduled.filter((s) => s.room === room);
  let shownDivider = false;

  return (
    <div className={`room-split${panelMsg ? " with-panel" : ""}`}>
      <section
        className={`room${dragging ? " dropping" : ""}`}
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes("Files")) return;
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false);
        }}
        onDrop={(e) => {
          if (!e.dataTransfer.files.length) return;
          e.preventDefault();
          setDragging(false);
          setDropped({ files: [...e.dataTransfer.files], n: Date.now() });
        }}
      >
        <RoomHeader
          title={title}
          channel={channel}
          level={ws.levels[room] ?? "mentions"}
          onLevel={(l) => ws.setLevel(room, l)}
          onDescribe={describe}
          media={media}
          onMedia={setMedia}
          starred={starred}
          onStar={onStar}
          onNow={channel && !media && !editingNow && !view.now.get(room)?.text ? () => setEditingNow(true) : undefined}
          peer={peer ? view.profiles.get(peer) : undefined}
        />
        {channel && !media && <NowLine now={view.now.get(room)} view={view} editing={editingNow} onEditing={setEditingNow} onSet={(text) => void publish({ kind: "now", room, content: text })} />}
        {media ? (
          <MediaView view={view} messages={messages} onOpenImage={openImage} onOpenFile={ws.openFile} onGoTo={(m) => goTo(m.id)} onDragOut={ws.dragOut} onBack={() => setMedia(false)} />
        ) : (
          <div className="messages-wrap">
            {newHidden && (
              <button className="btn small jump-new" onClick={jumpToNew}>
                <Icon name="arrow" />
                New since you left
              </button>
            )}
            <div className="messages room-log" ref={listRef} role="log" aria-live="polite" aria-label={`Messages in ${title}`}>
              <RoomStart channel={channel} peer={peer} me={me} name={title} alone={people.length < 2} onInvite={onInvite} />
              {messages.map((m, i) => {
                const prev = messages[i - 1];
                const newDay = !prev || !sameDay(prev.at, m.at);
                const unreadHere = !shownDivider && unreadFrom > 0 && m.at > unreadFrom && m.author !== me;
                if (unreadHere) shownDivider = true;
                const grouped = !newDay && !unreadHere && prev && prev.author === m.author && m.at - prev.at < 5 * 60_000 && prev.replies.length === 0 && !prev.deleted;
                const lastOther = last(m.replies.filter((r) => !r.deleted && r.author !== me))?.at ?? 0;
                return (
                  <div key={m.id}>
                    {newDay && <DayDivider at={m.at} first={messages[0].at} last={messages[messages.length - 1].at} onJump={jumpToDay} />}
                    {unreadHere && <div className="new-divider">New</div>}
                    <MessageItem
                      {...item}
                      m={m}
                      grouped={!!grouped}
                      threadOpen={isOpen(m.id)}
                      threadNew={!isOpen(m.id) && lastOther > (ws.threadMarks[m.id] ?? ws.marks[room] ?? 0)}
                      onToggleThread={() => toggleThread(m.id)}
                      onQuote={quote}
                      onReply={(text, files) => send(text, files, m.id)}
                      replyDraft={draftKey(ws.id, room, m.id)}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        )}
        {dragging && <div className="drop-hint">Drop to attach</div>}
        <ScheduledBar items={scheduled} onSendNow={ws.later.sendNow} onCancel={ws.later.unschedule} />
        {peerTz && differentClock(peerTz, myTimeZone()) && (
          <p className="their-time">
            It's {clockIn(peerTz)} for {displayName(view, peer!)}.
          </p>
        )}
        <Composer
          key={room}
          people={people}
          placeholder={placeholder}
          draft={draftKey(ws.id, room)}
          onSend={(t, files) => send(t, files)}
          onSendLater={(t, files, at) => sendLater(t, files, at)}
          dropped={dropped}
          images
          autoFocus
          onEditLast={() => {
            const mine = [...messages].reverse().find((m) => m.author === me && !m.deleted);
            if (mine) setEditing(mine.id);
          }}
        />
      </section>
      {panelMsg && (
        <ThreadPanel
          parent={panelMsg}
          where={channel ? `#${channel.name}` : title}
          people={people}
          item={item}
          draft={draftKey(ws.id, room, panelMsg.id)}
          draftVersion={quoteN}
          onReply={(t, files) => send(t, files, panelMsg.id)}
          onSendLater={(t, files, at) => sendLater(t, files, at, panelMsg.id)}
          onClose={() => setPanel(null)}
        />
      )}
      {viewer && (
        <Lightbox
          shots={viewer.shots}
          start={viewer.start}
          imageUrl={ws.imageUrl}
          onClose={() => setViewer(null)}
          onGoTo={(s) => goTo(s.message)}
          onMarkup={(s, src) => {
            const m = findMessage(view, room, s.message);
            setViewer(null);
            if (m) setMarking({ m, img: s.img, src, marks: s.marks });
          }}
        />
      )}
      {menu && <ContextMenu at={menu} onClose={() => setMenu(null)} />}
      {marking && <MarkupEditor img={marking.img} src={marking.src} initial={marking.marks} onPost={postMarkup} onCancel={() => setMarking(null)} />}
    </div>
  );
}
