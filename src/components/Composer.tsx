import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Profile } from "../lib/state";
import { extOf, MAX_IMAGES } from "../lib/images.js";
import { MAX_FILE_BYTES } from "../lib/files.js";
import type { EmojiItem } from "../lib/emoji";
import { matchEmoji, standardEmoji } from "../lib/emoji.js";
import { useContext } from "react";
import { Emoji, EmojiContext } from "./Emoji.js";
import { EmojiPicker } from "./EmojiPicker.js";
import { loadDraft, saveDraft } from "../lib/prefs.js";
import { SendLaterMenu } from "./SendLater.js";
import { wrapSelection } from "../lib/textEdit.js";

interface Props {
  people: Profile[];
  placeholder: string;
  onSend(text: string, images: File[]): Promise<void>;
  /** Allow attaching images and files (paste, drop or the + button). Off while editing. */
  images?: boolean;
  onCancel?: () => void;
  /** Up arrow in an empty composer edits your last message. */
  onEditLast?: () => void;
  initial?: string;
  autoFocus?: boolean;
  compact?: boolean;
  saveLabel?: string;
  /** Keep unsent text under this key (prefs.draftKey), across switching rooms and restarts. */
  draft?: string;
  /** Send at a later time instead (the ⏱ button). */
  onSendLater?(text: string, files: File[], at: number): Promise<void>;
  /** Files dropped somewhere else in the room, to attach here. */
  dropped?: { files: File[]; n: number } | null;
}

const MARKS: Record<string, string> = { b: "**", i: "_", e: "`" };

/** Enter sends, Shift+Enter adds a line, @ suggests people, Esc cancels an edit. */
export function Composer({ people, placeholder, onSend, onCancel, onEditLast, initial = "", autoFocus, compact, saveLabel, images: allowImages, draft, onSendLater, dropped }: Props) {
  const [text, setTextState] = useState(() => initial || (draft ? loadDraft(draft) : ""));
  const setText = (t: string) => {
    setTextState(t);
    if (draft) saveDraft(draft, t);
  };
  /** Attachments; images get a preview URL, other files show their name. */
  const [files, setFiles] = useState<{ file: File; url: string | null; key: string }[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const pickRef = useRef<HTMLInputElement>(null);

  const addFiles = (list: Iterable<File>) => {
    if (!allowImages) return;
    const ok: File[] = [];
    for (const f of list) {
      if (f.size > MAX_FILE_BYTES) setNote(`${f.name || "That file"} is over 100 MB. Share a link to it instead.`);
      else ok.push(f);
    }
    if (ok.length) setNote(null);
    setFiles((cur) => [...cur, ...ok.map((file) => ({ file, url: extOf(file) ? URL.createObjectURL(file) : null, key: `${file.name}:${file.size}:${Math.random()}` }))].slice(0, MAX_IMAGES));
    ref.current?.focus();
  };

  useEffect(() => {
    if (dropped?.files.length) addFiles(dropped.files);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dropped?.n]);
  const [laterOpen, setLaterOpen] = useState(false);

  const removeFile = (i: number) =>
    setFiles((cur) => {
      if (cur[i].url) URL.revokeObjectURL(cur[i].url!);
      return cur.filter((_, k) => k !== i);
    });
  const [pick, setPick] = useState(0);
  const [caret, setCaret] = useState(text.length);
  const ref = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 240)}px`;
  }, [text]);

  useEffect(() => {
    if (!autoFocus || !ref.current) return;
    ref.current.focus();
    ref.current.setSelectionRange(ref.current.value.length, ref.current.value.length);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoFocus]);

  const team = useContext(EmojiContext);
  const [std, setStd] = useState<EmojiItem[]>([]);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const query = /(?:^|\s)@([\p{L}\p{N}._-]*)$/u.exec(text.slice(0, caret))?.[1];
  // ":par" suggests emoji (the team's first), like @ suggests people.
  const emojiQuery = query === undefined ? /(?:^|\s):([a-z0-9_+-]{2,})$/.exec(text.slice(0, caret))?.[1] : undefined;
  useEffect(() => {
    if (emojiQuery !== undefined && !std.length) void standardEmoji().then((g) => setStd(g.flatMap((x) => x.items)));
  }, [emojiQuery, std.length]);
  type Suggestion = { key: string; label: string; insert: string; emoji?: string; pattern: RegExp };
  const matches: Suggestion[] =
    query !== undefined
      ? people
          .filter((p) => p.name.toLowerCase().startsWith(query.toLowerCase()))
          .slice(0, 6)
          .map((p) => ({ key: p.pubkey, label: p.name, insert: `@${p.name} `, pattern: /@[\p{L}\p{N}._-]*$/u }))
      : emojiQuery !== undefined
        ? matchEmoji([...[...team.values()].map((t) => ({ e: `:${t.name}:`, n: t.name })), ...std], emojiQuery, 6).map((it) => ({
            key: it.e,
            label: it.e.startsWith(":") ? it.e : `:${it.n.replace(/\s+/g, "_")}:`,
            insert: `${it.e} `,
            emoji: it.e,
            pattern: /:[a-z0-9_+-]*$/
          }))
        : [];

  const insertAtCaret = (before: string) => {
    const next = before + text.slice(caret);
    setText(next);
    setCaret(before.length);
    requestAnimationFrame(() => {
      ref.current?.focus();
      ref.current?.setSelectionRange(before.length, before.length);
    });
  };
  const complete = (sg: Suggestion) => insertAtCaret(text.slice(0, caret).replace(sg.pattern, sg.insert));

  const submit = async (at?: number) => {
    const t = text.trim();
    if (!t && files.length === 0) return;
    const sending = files;
    setText("");
    setCaret(0);
    setFiles([]);
    try {
      if (at && onSendLater) await onSendLater(t, sending.map((f) => f.file), at);
      else await onSend(t, sending.map((f) => f.file));
      sending.forEach((f) => f.url && URL.revokeObjectURL(f.url));
    } catch (e) {
      setText(t);
      setFiles(sending);
      setNote(e instanceof Error ? e.message : String(e));
    }
  };

  const onKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const mark = (e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey ? MARKS[e.key.toLowerCase()] : undefined;
    if (mark) {
      e.preventDefault();
      const el = e.currentTarget;
      const w = wrapSelection(text, el.selectionStart, el.selectionEnd, mark);
      setText(w.text);
      setCaret(w.end);
      requestAnimationFrame(() => el.setSelectionRange(w.start, w.end));
      return;
    }
    if (matches.length > 0) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        setPick((i) => (i + (e.key === "ArrowDown" ? 1 : matches.length - 1)) % matches.length);
        return;
      }
      if (e.key === "Tab" || e.key === "Enter") {
        e.preventDefault();
        complete(matches[Math.min(pick, matches.length - 1)]);
        return;
      }
    }
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void submit();
    } else if (e.key === "Escape" && onCancel) {
      e.preventDefault();
      onCancel();
    } else if (e.key === "ArrowUp" && !text && onEditLast) {
      e.preventDefault();
      onEditLast();
    }
  };

  return (
    <div
      className={`composer${compact ? " compact" : ""}${dragging ? " dragging" : ""}`}
      onDragOver={(e) => {
        if (!allowImages || !e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        if (!allowImages) return;
        e.preventDefault();
        setDragging(false);
        addFiles(e.dataTransfer.files);
      }}
    >
      {matches.length > 0 && (
        <ul className="mention-list" role="listbox">
          {matches.map((sg, i) => (
            <li key={sg.key} role="option" aria-selected={i === pick} className={i === pick ? "active" : ""} onMouseDown={(e) => (e.preventDefault(), complete(sg))}>
              {sg.emoji && <Emoji e={sg.emoji} />}
              {sg.label}
            </li>
          ))}
        </ul>
      )}
      {files.length > 0 && (
        <div className="attachments">
          {files.map((f, i) => (
            <span className={`attachment${f.url ? "" : " file"}`} key={f.key}>
              {f.url ? <img src={f.url} alt={f.file.name} /> : <span className="attachment-name">{f.file.name || "File"}</span>}
              <button className="attachment-remove" onClick={() => removeFile(i)} aria-label={`Remove ${f.file.name}`}>
                ×
              </button>
            </span>
          ))}
        </div>
      )}
      {note && <p className="composer-note">{note}</p>}
      <div className="composer-row">
      {allowImages && (
        <>
          <button className="icon-btn attach" onClick={() => pickRef.current?.click()} aria-label="Add images or files" title="Add images or files">
            +
          </button>
          <input
            ref={pickRef}
            type="file"
            multiple
            hidden
            data-testid="image-input"
            onChange={(e) => {
              addFiles(e.target.files ?? []);
              e.target.value = "";
            }}
          />
        </>
      )}
      {onSendLater && !saveLabel && (
        <button className="icon-btn later-btn" onClick={() => setLaterOpen((v) => !v)} aria-label="Send later" title="Send later" disabled={!text.trim() && files.length === 0}>
          ◷
        </button>
      )}
      {laterOpen && (
        <SendLaterMenu
          onPick={(at) => {
            setLaterOpen(false);
            void submit(at);
          }}
          onClose={() => setLaterOpen(false)}
        />
      )}
      {!saveLabel && (
        <button className="icon-btn emoji-btn" onClick={() => setEmojiOpen((v) => !v)} aria-label="Emoji" title="Emoji">
          ☺
        </button>
      )}
      {emojiOpen && (
        <EmojiPicker
          className="above-composer"
          onClose={() => setEmojiOpen(false)}
          onPick={(e) => {
            setEmojiOpen(false);
            const before = text.slice(0, caret);
            insertAtCaret(`${before}${before && !/\s$/.test(before) ? " " : ""}${e} `);
          }}
        />
      )}
      <textarea
        ref={ref}
        rows={1}
        value={text}
        placeholder={placeholder}
        aria-label={placeholder}
        onChange={(e) => {
          setText(e.target.value);
          setCaret(e.target.selectionStart);
          setPick(0);
        }}
        onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
        onKeyDown={onKey}
        onPaste={(e) => {
          const pasted = [...e.clipboardData.files];
          if (pasted.length && allowImages) {
            e.preventDefault();
            addFiles(pasted);
          }
        }}
      />
      </div>
      {saveLabel ? (
        <div className="composer-actions">
          <button className="btn ghost small" onClick={onCancel}>
            Cancel
          </button>
          <button className="btn primary small" onClick={() => void submit()} disabled={!text.trim() && files.length === 0}>
            {saveLabel}
          </button>
        </div>
      ) : null}
    </div>
  );
}
