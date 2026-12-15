import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Profile } from "../lib/state";
import { extOf, MAX_IMAGES } from "../lib/images.js";
import { MarkupEditor } from "./MarkupEditor.js";

interface Props {
  people: Profile[];
  placeholder: string;
  onSend(text: string, images: File[]): Promise<void>;
  /** Allow attaching images (paste, drop or the + button). Off while editing. */
  images?: boolean;
  onCancel?: () => void;
  /** Up arrow in an empty composer edits your last message. */
  onEditLast?: () => void;
  initial?: string;
  autoFocus?: boolean;
  compact?: boolean;
  saveLabel?: string;
  /** Images handed in from outside (a markup of a posted image); `n` changes each time. */
  incoming?: { files: File[]; n: number } | null;
  onIncomingTaken?: () => void;
}

/** Enter sends, Shift+Enter adds a line, @ suggests people, Esc cancels an edit. */
export function Composer({ people, placeholder, onSend, onCancel, onEditLast, initial = "", autoFocus, compact, saveLabel, images: allowImages, incoming, onIncomingTaken }: Props) {
  const [text, setText] = useState(initial);
  const [files, setFiles] = useState<{ file: File; url: string }[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const pickRef = useRef<HTMLInputElement>(null);
  const [marking, setMarking] = useState<number | null>(null);

  const addFiles = (list: Iterable<File>) => {
    if (!allowImages) return;
    const ok: File[] = [];
    for (const f of list) {
      if (extOf(f)) ok.push(f);
      else setNote(`${f.name || "That file"} isn't an image. Atrium posts PNG, JPEG, GIF and WebP.`);
    }
    if (ok.length) setNote(null);
    setFiles((cur) => [...cur, ...ok.map((file) => ({ file, url: URL.createObjectURL(file) }))].slice(0, MAX_IMAGES));
    ref.current?.focus();
  };

  // Take each hand-off once, even when effects run twice in development.
  const taken = useRef(0);
  useEffect(() => {
    if (!incoming?.files.length || taken.current === incoming.n) return;
    taken.current = incoming.n;
    addFiles(incoming.files);
    onIncomingTaken?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incoming?.n]);

  const replaceFile = (i: number, file: File) =>
    setFiles((cur) => {
      if (!cur[i]) return cur;
      URL.revokeObjectURL(cur[i].url);
      return cur.map((f, k) => (k === i ? { file, url: URL.createObjectURL(file) } : f));
    });

  const removeFile = (i: number) =>
    setFiles((cur) => {
      URL.revokeObjectURL(cur[i].url);
      return cur.filter((_, k) => k !== i);
    });
  const [pick, setPick] = useState(0);
  const [caret, setCaret] = useState(initial.length);
  const ref = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 240)}px`;
  }, [text]);

  useEffect(() => {
    if (autoFocus) ref.current?.focus();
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
      sending.forEach((f) => URL.revokeObjectURL(f.url));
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
            <span className="attachment" key={f.url}>
              <img src={f.url} alt={f.file.name} />
              {f.file.type !== "image/gif" && (
                <button className="attachment-markup" onClick={() => setMarking(i)} aria-label={`Mark up ${f.file.name}`} title="Mark up">
                  ✎
                </button>
              )}
              <button className="attachment-remove" onClick={() => removeFile(i)} aria-label={`Remove ${f.file.name}`}>
                ×
              </button>
            </span>
          ))}
        </div>
      )}
      {marking !== null && files[marking] && (
        <MarkupEditor
          src={files[marking].url}
          name={files[marking].file.name}
          doneLabel="Done"
          onCancel={() => setMarking(null)}
          onDone={(file) => {
            replaceFile(marking, file);
            setMarking(null);
            ref.current?.focus();
          }}
        />
      )}
      {note && <p className="composer-note">{note}</p>}
      <div className="composer-row">
      {allowImages && (
        <>
          <button className="icon-btn attach" onClick={() => pickRef.current?.click()} aria-label="Add images" title="Add images">
            +
          </button>
          <input
            ref={pickRef}
            type="file"
            accept="image/png,image/jpeg,image/gif,image/webp"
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
          const imgs = [...e.clipboardData.files].filter((f) => f.type.startsWith("image/"));
          if (imgs.length && allowImages) {
            e.preventDefault();
            addFiles(imgs);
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
