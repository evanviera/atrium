import { useState } from "react";
import type { NowLine as Now, WorkspaceView } from "../lib/state";
import { displayName } from "../lib/state.js";
import { ago } from "../lib/time.js";

/** One short line per channel that answers "what are we working on". */
export function NowLine({ now, view, onSet }: { now: Now | undefined; view: WorkspaceView; onSet(text: string): void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");

  if (editing) {
    return (
      <form
        className="now-line editing"
        onSubmit={(e) => {
          e.preventDefault();
          setEditing(false);
          if (draft.trim() !== (now?.text ?? "")) onSet(draft.trim());
        }}
      >
        <span className="now-label">Now</span>
        <input autoFocus value={draft} maxLength={140} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setEditing(false)} onBlur={() => setEditing(false)} placeholder="What's the team working on?" aria-label="Now line" />
      </form>
    );
  }
  return (
    <button
      className="now-line"
      onClick={() => {
        setDraft(now?.text ?? "");
        setEditing(true);
      }}
      title="Change what the team is working on"
    >
      <span className="now-label">Now</span>
      {now?.text ? (
        <>
          <span className="now-text">{now.text}</span>
          <span className="now-meta">
            {displayName(view, now.by)}, {ago(now.at)}
          </span>
        </>
      ) : (
        <span className="now-text muted">Set what the team is working on</span>
      )}
    </button>
  );
}
