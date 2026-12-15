import { useState } from "react";
import type { Message, Profile, WorkspaceView } from "../lib/state";
import { displayName, REACTIONS } from "../lib/state.js";
import { RichText } from "../lib/richText.js";
import { ago, clock } from "../lib/time.js";
import { Avatar } from "./Avatar.js";
import { Composer } from "./Composer.js";
import { MessageImages } from "./MessageImages.js";
import type { ImageRef } from "../lib/images";

interface Props {
  m: Message;
  view: WorkspaceView;
  me: string;
  people: Profile[];
  grouped: boolean;
  editing: string | null;
  /** Top-level messages only: whether its replies are unfolded. */
  threadOpen?: boolean;
  onToggleThread?: () => void;
  onReply?: (text: string, images: File[]) => Promise<void>;
  imageUrl(ref: ImageRef): Promise<string | null>;
  /** A marked-up image to put in this message's thread composer. */
  onMarkup?: (threadOf: string, file: File) => void;
  /** Images waiting for this thread's composer. */
  handoff?: { thread: string; files: File[]; n: number } | null;
  onHandoffTaken?: () => void;
  onEdit(id: string | null): void;
  onSaveEdit(m: Message, text: string): void;
  onDelete(m: Message): void;
  onReact(m: Message, emoji: string): void;
}

export function MessageItem(props: Props) {
  const { m, view, me, people, grouped, editing, threadOpen, onToggleThread, onReply, onEdit, onSaveEdit, onDelete, onReact, imageUrl, onMarkup, handoff, onHandoffTaken } = props;
  const [picker, setPicker] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const name = displayName(view, m.author);
  const mine = m.author === me;
  const isReply = !!m.replyTo;
  const live = m.replies.filter((r) => !r.deleted);
  const mentionsMe = m.mentions.includes(me) && !mine;

  return (
    <article className={`message${grouped ? " grouped" : ""}${mentionsMe ? " for-me" : ""}${isReply ? " reply" : ""}`} data-testid="message" data-id={m.id} aria-label={`${name}, ${clock(m.at)}`}>
      <div className="message-gutter">{grouped ? <time className="message-time-hover">{clock(m.at)}</time> : <Avatar name={name} pubkey={m.author} small={isReply} />}</div>
      <div className="message-body">
        {!grouped && (
          <div className="message-meta">
            <span className="message-author">{name}</span>
            <time dateTime={new Date(m.at).toISOString()}>{clock(m.at)}</time>
          </div>
        )}
        {m.deleted ? (
          <p className="message-text deleted">This message was deleted.</p>
        ) : editing === m.id ? (
          <Composer people={people} initial={m.text} placeholder="Edit message" autoFocus onSend={async (t) => onSaveEdit(m, t)} onCancel={() => onEdit(null)} saveLabel="Save" />
        ) : (
          <>
            {(m.text || m.edited) && (
              <div className="message-text">
                <RichText text={m.text} people={people} me={me} />
                {m.edited && <span className="edited"> (edited)</span>}
              </div>
            )}
            {m.images.length > 0 && <MessageImages images={m.images} imageUrl={imageUrl} onMarkup={onMarkup && ((file) => onMarkup(m.replyTo ?? m.id, file))} />}
          </>
        )}
        {m.reactions.length > 0 && (
          <div className="reactions">
            {m.reactions.map((r) => (
              <button
                key={r.emoji}
                className={`reaction${r.by.includes(me) ? " mine" : ""}`}
                onClick={() => onReact(m, r.emoji)}
                title={r.by.map((p) => displayName(view, p)).join(", ")}
                aria-pressed={r.by.includes(me)}
              >
                <span>{r.emoji}</span>
                <span className="reaction-count">{r.by.length}</span>
              </button>
            ))}
          </div>
        )}
        {!isReply && live.length > 0 && (
          <button className="thread-toggle" onClick={onToggleThread} aria-expanded={threadOpen}>
            {threadOpen ? "Hide replies" : `${live.length} ${live.length === 1 ? "reply" : "replies"}`}
            {!threadOpen && <span className="muted"> · last {ago(live[live.length - 1].at)}</span>}
          </button>
        )}
        {!isReply && threadOpen && (
          <div className="thread">
            {m.replies.map((r) =>
              r.deleted ? null : (
                <MessageItem key={r.id} {...props} m={r} grouped={false} threadOpen={false} onToggleThread={undefined} onReply={undefined} />
              )
            )}
            {onReply && <Composer people={people} placeholder="Reply…" autoFocus={live.length === 0} onSend={onReply} images compact incoming={handoff?.thread === m.id ? handoff : null} onIncomingTaken={onHandoffTaken} />}
          </div>
        )}
      </div>
      {!m.deleted && editing !== m.id && (
        <div className="message-actions" role="toolbar" aria-label="Message actions">
          <button className="icon-btn" onClick={() => setPicker((v) => !v)} aria-label="React" title="React">
            ☺
          </button>
          {!isReply && (
            <button className="icon-btn" onClick={() => onToggleThread?.()} aria-label="Reply in thread" title="Reply">
              ↩
            </button>
          )}
          {mine && (
            <button className="icon-btn" onClick={() => onEdit(m.id)} aria-label="Edit" title="Edit">
              ✎
            </button>
          )}
          {mine && (
            <button className="icon-btn" onClick={() => setConfirmDelete(true)} aria-label="Delete" title="Delete">
              ×
            </button>
          )}
          {picker && (
            <div className="reaction-picker" role="menu">
              {REACTIONS.map((e) => (
                <button
                  key={e}
                  role="menuitem"
                  onClick={() => {
                    setPicker(false);
                    onReact(m, e);
                  }}
                >
                  {e}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {confirmDelete && (
        <div className="inline-confirm" role="alertdialog" aria-label="Delete message">
          <span>Delete this message? Copies already in the shared folder keep the original text.</span>
          <button className="btn danger small" onClick={() => onDelete(m)}>
            Delete
          </button>
          <button className="btn ghost small" onClick={() => setConfirmDelete(false)}>
            Cancel
          </button>
        </div>
      )}
    </article>
  );
}
