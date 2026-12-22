import { useState } from "react";
import type { Message, Profile, WorkspaceView } from "../lib/state";
import { displayName, liveStatus, REACTIONS } from "../lib/state.js";
import { RichText } from "../lib/richText.js";
import { viaText } from "../lib/cerno.js";
import { VIA } from "../lib/events.js";
import { ago, clock } from "../lib/time.js";
import { Avatar } from "./Avatar.js";
import { PersonButton } from "./PersonCard.js";
import { Composer } from "./Composer.js";
import { MessageImages } from "./MessageImages.js";
import { MessageFiles } from "./MessageFiles.js";
import { Emoji } from "./Emoji.js";
import { EmojiPicker } from "./EmojiPicker.js";
import type { FormeLinkTools } from "./LinkPreviews";
import { LinkPreviews } from "./LinkPreviews.js";
import type { ImageRef } from "../lib/images";
import type { FileRef } from "../lib/files";

interface Props {
  m: Message;
  view: WorkspaceView;
  me: string;
  people: Profile[];
  grouped: boolean;
  editing: string | null;
  /** Top-level messages only: whether its replies are unfolded (inline) or showing in the thread panel. */
  threadOpen?: boolean;
  onToggleThread?: () => void;
  /** Replies show under the message (true) or in the thread panel (false). */
  inlineThreads?: boolean;
  /** The thread has replies you haven't seen. */
  threadNew?: boolean;
  /** Reply quoting the words selected in this message. */
  onQuote?(m: Message, words: string): void;
  /** Right-click, or the ⋯ button: the message's menu. */
  onMenu?(m: Message, x: number, y: number): void;
  /** Not confirmed by the relay yet: "sending", or "stuck" while offline. */
  sending?(m: Message): "sending" | "stuck" | null;
  onRetry?(): void;
  /** Open the room's viewer at this picture. */
  onOpenImage?(m: Message, img: ImageRef): void;
  onDragOut?(path: string, preview?: string): void;
  /** A URL for a posted file's bytes (for playing videos in place). */
  fileUrl?(f: FileRef): Promise<string | null>;
  /** The message whose delete is being confirmed (when the room keeps it). */
  deleteAsk?: string | null;
  onAskDelete?(id: string | null): void;
  onReply?: (text: string, images: File[]) => Promise<void>;
  imageUrl(ref: ImageRef): Promise<string | null>;
  onEdit(id: string | null): void;
  onSaveEdit(m: Message, text: string): void;
  onDelete(m: Message): void;
  onReact(m: Message, emoji: string): void;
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
  // An update another Forme app posted for someone always shows who, never folded into their last message.
  const grouped = props.grouped && !m.via;
  const text = viaText(m.via, m.text);
  const [picker, setPicker] = useState<false | "quick" | "all">(false);
  const [localConfirm, setLocalConfirm] = useState(false);
  // The room can ask for the confirm too (Delete in the right-click menu).
  const confirmDelete = props.deleteAsk !== undefined ? props.deleteAsk === m.id : localConfirm;
  const setConfirmDelete = (v: boolean) => (props.onAskDelete ? props.onAskDelete(v ? m.id : null) : setLocalConfirm(v));
  const [copied, setCopied] = useState(false);
  const isSaved = !!props.saved?.some((x) => x.id === m.id);
  const name = displayName(view, m.author);
  const mine = m.author === me;
  const isReply = !!m.replyTo;
  const live = m.replies.filter((r) => !r.deleted);
  const mentionsMe = m.mentions.includes(me) && !mine;
  const status = liveStatus(view.profiles.get(m.author));
  const sending = mine ? props.sending?.(m) ?? null : null;
  const inline = props.inlineThreads ?? true;

  /** The words selected inside this message, if any. */
  const selectedWords = (el: HTMLElement | null) => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !el || !sel.anchorNode || !el.contains(sel.anchorNode)) return "";
    return sel.toString().trim().slice(0, 500);
  };

  return (
    <article
      className={`message${grouped ? " grouped" : ""}${mentionsMe ? " for-me" : ""}${isReply ? " reply" : ""}${sending ? " sending" : ""}`}
      data-testid="message"
      data-id={m.id}
      aria-label={`${name}, ${clock(m.at)}`}
      onContextMenu={(e) => {
        if (!props.onMenu || m.deleted || editing === m.id) return;
        if ((e.target as HTMLElement).closest("a, textarea, input")) return;
        e.preventDefault();
        e.stopPropagation();
        props.onMenu(m, e.clientX, e.clientY);
      }}
    >
      <div className="message-gutter">
        {grouped ? (
          <time className="message-time-hover">{clock(m.at)}</time>
        ) : (
          <PersonButton person={m.author} label={`${name}'s card`}>
            <Avatar name={name} pubkey={m.author} small={isReply} />
          </PersonButton>
        )}
      </div>
      <div className="message-body">
        {!grouped && (
          <div className="message-meta">
            <PersonButton person={m.author} className="message-author" label={name}>
              {name}
            </PersonButton>
            {status && <span className="message-status" title={status}>{status}</span>}
            {m.via && <span className="message-via">via {VIA[m.via]}</span>}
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
            {m.files.length > 0 && props.onOpenFile && <MessageFiles files={m.files} onOpen={props.onOpenFile} onDragOut={props.onDragOut} fileUrl={props.fileUrl} />}
            {m.images.length > 0 && (
              <MessageImages
                images={m.images}
                markup={m.markup}
                imageUrl={imageUrl}
                onOpen={(img) => props.onOpenImage?.(m, img)}
                onDragOut={props.onDragOut && ((img) => props.onDragOut!(`files/${img.hash}.${img.ext}`, img.preview))}
              />
            )}
          </>
        )}
        {sending && (
          <p className="message-sending" role="status">
            {sending === "sending" ? (
              "Sending…"
            ) : (
              <>
                Not sent yet. It goes when you're back online.{" "}
                <button className="link-btn" onClick={props.onRetry}>
                  Retry now
                </button>
              </>
            )}
          </p>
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
        {!isReply && live.length > 0 && onToggleThread && (
          <button className={`thread-toggle${props.threadNew ? " new" : ""}`} onClick={onToggleThread} aria-expanded={threadOpen}>
            {props.threadNew && <span className="unread-dot" aria-label="New replies" />}
            {threadOpen && inline ? "Hide replies" : `${live.length} ${live.length === 1 ? "reply" : "replies"}`}
            {!(threadOpen && inline) && <span className="muted"> · last {ago(live[live.length - 1].at)}</span>}
          </button>
        )}
        {!isReply && inline && threadOpen && (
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
            <button
              className="icon-btn"
              onMouseDown={(e) => {
                // Keep the selection, so Reply can quote it.
                const words = selectedWords(e.currentTarget.closest("article"));
                (e.currentTarget as HTMLButtonElement).dataset.quote = words;
              }}
              onClick={(e) => {
                const words = (e.currentTarget as HTMLButtonElement).dataset.quote ?? "";
                if (words && props.onQuote) props.onQuote(m, words);
                else onToggleThread?.();
              }}
              aria-label="Reply in thread"
              title="Reply (select words first to quote them)"
            >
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
          {props.onMenu && (
            <button
              className="icon-btn"
              aria-label="More"
              title="More"
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                props.onMenu!(m, r.left, r.bottom + 4);
              }}
            >
              ⋯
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
