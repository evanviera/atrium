import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Profile } from "../lib/state";
import { extOf, MAX_IMAGES } from "../lib/images.js";
import { MAX_FILE_BYTES } from "../lib/files.js";
import { loadDraft, saveDraft } from "../lib/prefs.js";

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
}

/** Enter sends, Shift+Enter adds a line, @ suggests people, Esc cancels an edit. */
export function Composer({ people, placeholder, onSend, onCancel, onEditLast, initial = "", autoFocus, compact, saveLabel, images: allowImages, draft }: Props) {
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

  const query = /(?:^|\s)@([\p{L}\p{N}._-]*)$/u.exec(text.slice(0, caret))?.[1];
  const matches = query === undefined ? [] : people.filter((p) => p.name.toLowerCase().startsWith(query.toLowerCase())).slice(0, 6);

  const complete = (p: Profile) => {
    const before = text.slice(0, caret).replace(/@[\p{L}\p{N}._-]*$/u, `@${p.name} `);
    const next = before + text.slice(caret);
    setText(next);
    setCaret(before.length);
    requestAnimationFrame(() => ref.current?.setSelectionRange(before.length, before.length));
  };

  const submit = async () => {
    const t = text.trim();
    if (!t && files.length === 0) return;
    const sending = files;
    setText("");
    setCaret(0);
    setFiles([]);
    try {
      await onSend(t, sending.map((f) => f.file));
      sending.forEach((f) => f.url && URL.revokeObjectURL(f.url));
    } catch (e) {
      setText(t);
      setFiles(sending);
      setNote(e instanceof Error ? e.message : String(e));
    }
  };

  const onKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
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
          {matches.map((p, i) => (
            <li key={p.pubkey} role="option" aria-selected={i === pick} className={i === pick ? "active" : ""} onMouseDown={(e) => (e.preventDefault(), complete(p))}>
              {p.name}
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
