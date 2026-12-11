import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Profile } from "../lib/state";

interface Props {
  people: Profile[];
  placeholder: string;
  onSend(text: string): Promise<void>;
  onCancel?: () => void;
  /** Up arrow in an empty composer edits your last message. */
  onEditLast?: () => void;
  initial?: string;
  autoFocus?: boolean;
  compact?: boolean;
  saveLabel?: string;
}

/** Enter sends, Shift+Enter adds a line, @ suggests people, Esc cancels an edit. */
export function Composer({ people, placeholder, onSend, onCancel, onEditLast, initial = "", autoFocus, compact, saveLabel }: Props) {
  const [text, setText] = useState(initial);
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
    if (!t) return;
    setText("");
    setCaret(0);
    await onSend(t);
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
    <div className={`composer${compact ? " compact" : ""}`}>
      {matches.length > 0 && (
        <ul className="mention-list" role="listbox">
          {matches.map((p, i) => (
            <li key={p.pubkey} role="option" aria-selected={i === pick} className={i === pick ? "active" : ""} onMouseDown={(e) => (e.preventDefault(), complete(p))}>
              {p.name}
            </li>
          ))}
        </ul>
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
      />
      {saveLabel ? (
        <div className="composer-actions">
          <button className="btn ghost small" onClick={onCancel}>
            Cancel
          </button>
          <button className="btn primary small" onClick={() => void submit()} disabled={!text.trim()}>
            {saveLabel}
          </button>
        </div>
      ) : null}
    </div>
  );
}
