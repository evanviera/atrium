import { useEffect, useLayoutEffect, useRef } from "react";
import type { Message, Profile } from "../lib/state";
import { MessageItem } from "./MessageItem.js";
import { Composer } from "./Composer.js";
import { Icon } from "./Icon.js";

type ItemProps = Omit<React.ComponentProps<typeof MessageItem>, "m" | "grouped">;

interface Props {
  parent: Message;
  where: string;
  people: Profile[];
  item: ItemProps;
  draft: string;
  /** Changes when a quote is put in the draft, so the reply box picks it up. */
  draftVersion: number;
  onReply(text: string, files: File[]): Promise<void>;
  onSendLater?(text: string, files: File[], at: number): Promise<void>;
  onClose(): void;
}

/** A thread beside the channel: the message, its replies and a reply box. */
export function ThreadPanel({ parent, where, people, item, draft, draftVersion, onReply, onSendLater, onClose }: Props) {
  const listRef = useRef<HTMLDivElement>(null);
  const stuck = useRef(true);
  const live = parent.replies.filter((r) => !r.deleted);

  useLayoutEffect(() => {
    const el = listRef.current;
    if (el && stuck.current) el.scrollTop = el.scrollHeight;
  });
  useEffect(() => {
    stuck.current = true;
  }, [parent.id]);

  return (
    <aside className="thread-panel" aria-label="Thread">
      <header className="thread-panel-head">
        <div>
          <h2>Thread</h2>
          <span className="muted">{where}</span>
        </div>
        <button className="icon-btn" onClick={onClose} aria-label="Close thread" title="Close (Esc)">
          <Icon name="x" />
        </button>
      </header>
      <div className="thread-panel-list" ref={listRef} onScroll={(e) => (stuck.current = e.currentTarget.scrollHeight - e.currentTarget.scrollTop - e.currentTarget.clientHeight < 40)}>
        <MessageItem {...item} m={parent} grouped={false} threadOpen onToggleThread={undefined} onQuote={undefined} />
        <div className="thread-panel-count muted">{live.length === 0 ? "No replies yet" : `${live.length} ${live.length === 1 ? "reply" : "replies"}`}</div>
        <div className="thread">
          {live.map((r) => (
            <MessageItem key={r.id} {...item} m={r} grouped={false} threadOpen={false} onToggleThread={undefined} onReply={undefined} />
          ))}
        </div>
      </div>
      <Composer key={`${parent.id}:${draftVersion}`} people={people} placeholder="Reply…" draft={draft} onSend={onReply} onSendLater={onSendLater} images autoFocus compact />
    </aside>
  );
}
