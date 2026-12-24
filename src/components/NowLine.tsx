import { useEffect, useState } from "react";
import type { NowLine as Now, WorkspaceView } from "../lib/state";
import { displayName } from "../lib/state.js";
import { ago } from "../lib/time.js";
import { Icon } from "./Icon.js";

interface Props {
  now: Now | undefined;
  view: WorkspaceView;
  /** Being typed (the flag button in the header starts it when nothing is set). */
  editing: boolean;
  onEditing(on: boolean): void;
  onSet(text: string): void;
}

/** One short line per channel that answers "what are we working on". Only there when someone has set it. */
export function NowLine({ now, view, editing, onEditing, onSet }: Props) {
  const [draft, setDraft] = useState("");
  useEffect(() => {
    if (editing) setDraft(now?.text ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing]);

  if (editing) {
    return (
      <form
        className="now-line editing"
        onSubmit={(e) => {
          e.preventDefault();
          onEditing(false);
          if (draft.trim() !== (now?.text ?? "")) onSet(draft.trim());
        }}
      >
        <Icon name="flag" />
        <input autoFocus value={draft} maxLength={140} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === "Escape" && onEditing(false)} onBlur={() => onEditing(false)} placeholder="What's the team working on?" aria-label="Now line" />
        <span className="now-meta">Enter to save</span>
      </form>
    );
  }
  if (!now?.text) return null;
  return (
    <button className="now-line" onClick={() => onEditing(true)} title="Change what the team is working on">
      <Icon name="flag" />
      <span className="now-label">Now</span>
      <span className="now-text">{now.text}</span>
      <span className="now-meta">
        {displayName(view, now.by)}, {ago(now.at)}
      </span>
    </button>
  );
}
