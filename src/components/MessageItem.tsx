import { useState } from "react";
import type { Message, Profile, WorkspaceView } from "../lib/state";
import { displayName, REACTIONS } from "../lib/state.js";
import { RichText } from "../lib/richText.js";
import { noticeText } from "../lib/pairing.js";
import { ago, clock } from "../lib/time.js";
import { Avatar } from "./Avatar.js";
import { Composer } from "./Composer.js";
import { MessageImages } from "./MessageImages.js";
import { MessageFiles } from "./MessageFiles.js";
import { Emoji } from "./Emoji.js";
import { EmojiPicker } from "./EmojiPicker.js";
import type { FormeLinkTools } from "./LinkPreviews";
import { LinkPreviews } from "./LinkPreviews.js";
import type { ImageRef } from "../lib/images";
import type { Mark } from "../lib/markup";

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
  onEdit(id: string | null): void;
  onSaveEdit(m: Message, text: string): void;
  onDelete(m: Message): void;
  onReact(m: Message, emoji: string): void;
  onMarkup?(m: Message, img: ImageRef, src: string, marks: Mark[]): void;
  linkTools?: FormeLinkTools;
  /** Unsent reply text is kept under this key. */
  replyDraft?: string;
  saved?: { id: string }[];
  onSave?(m: Message): void;
  onCopyLink?(m: Message): void;
  onOpenFile?(path: string, reveal?: boolean): void;
}

export function MessageItem(props: Props) {
  const { m, view, me, people, editing, threadOpen, onToggleThread, onReply, onEdit, onSaveEdit, onDelete, onReact, imageUrl } = props;
  // An update Limn posted for someone always shows who, never folded into their last message.
  const grouped = props.grouped && !m.via;
  const text = m.via === "limn" ? noticeText(m.text) : m.text;
  const [picker, setPicker] = useState<false | "quick" | "all">(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [copied, setCopied] = useState(false);
  const isSaved = !!props.saved?.some((x) => x.id === m.id);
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
            {m.via === "limn" && <span className="message-via">via Limn</span>}
            <time dateTime={new Date(m.at).toISOString()}>{clock(m.at)}</time>
          </div>
        )}
        {m.deleted ? (
          <p className="message-text deleted">This message was deleted.</p>
        ) : editing === m.id ? (
          <Composer people={people} initial={m.text} placeholder="Edit message" autoFocus onSend={async (t) => onSaveEdit(m, t)} onCancel={() => onEdit(null)} saveLabel="Save" />
        ) : (
          <>
            {(text || m.edited) && (
              <div className="message-text">
                <RichText text={text} people={people} me={me} />
                {m.edited && <span className="edited"> (edited)</span>}
              </div>
            )}
            {props.linkTools && m.text && <LinkPreviews text={m.text} tools={props.linkTools} />}
            {m.files.length > 0 && props.onOpenFile && <MessageFiles files={m.files} onOpen={props.onOpenFile} />}
            {m.images.length > 0 && <MessageImages images={m.images} markup={m.markup} imageUrl={imageUrl} onMarkup={props.onMarkup && ((img, src, marks) => props.onMarkup!(m, img, src, marks))} />}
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
                <Emoji e={r.emoji} />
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
            {onReply && <Composer people={people} placeholder="Reply…" autoFocus={live.length === 0} onSend={onReply} images compact draft={props.replyDraft} />}
          </div>
        )}
      </div>
      {!m.deleted && editing !== m.id && (
        <div className="message-actions" role="toolbar" aria-label="Message actions">
          <button className="icon-btn" onClick={() => setPicker((v) => (v ? false : "quick"))} aria-label="React" title="React">
            ☺
          </button>
          {!isReply && (
            <button className="icon-btn" onClick={() => onToggleThread?.()} aria-label="Reply in thread" title="Reply">
              ↩
            </button>
          )}
          {props.onSave && (
            <button className={`icon-btn${isSaved ? " on" : ""}`} onClick={() => props.onSave!(m)} aria-label={isSaved ? "Remove from saved" : "Save for later"} title={isSaved ? "Saved" : "Save for later"} aria-pressed={isSaved}>
              {isSaved ? "▪" : "▫"}
            </button>
          )}
          {props.onCopyLink && (
            <button
              className="icon-btn"
              onClick={() => {
                props.onCopyLink!(m);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
              aria-label="Copy link"
              title={copied ? "Link copied" : "Copy link"}
            >
              {copied ? "✓" : "⧉"}
            </button>
          )}
          {mine && !m.via && (
            <button className="icon-btn" onClick={() => onEdit(m.id)} aria-label="Edit" title="Edit">
              ✎
            </button>
          )}
          {mine && (
            <button className="icon-btn" onClick={() => setConfirmDelete(true)} aria-label="Delete" title="Delete">
              ×
            </button>
          )}
          {picker === "quick" && (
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
              <button role="menuitem" className="more-emoji" aria-label="More emoji" title="More emoji" onClick={() => setPicker("all")}>
                +
              </button>
            </div>
          )}
          {picker === "all" && (
            <EmojiPicker
              className="beside-message"
              onClose={() => setPicker(false)}
              onPick={(e) => {
                setPicker(false);
                onReact(m, e);
              }}
            />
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
