import { useEffect, useState } from "react";
import type { WorkspaceView } from "../lib/state";
import { displayName } from "../lib/state.js";
import type { Popup } from "./useWorkspace";
import { Avatar } from "./Avatar.js";
import { Icon } from "./Icon.js";

const SHOWN_FOR = 8000;

/** Messages that would notify you, popping up in a corner while you use Atrium.
 *  Click one to go to the message; they leave on their own (not while the pointer is on them). */
export function Popups({ popups, view, onOpen, onDismiss }: { popups: Popup[]; view: WorkspaceView; onOpen(p: Popup): void; onDismiss(key: number): void }) {
  const [hover, setHover] = useState(false);
  const oldest = popups[0];

  // One at a time leaves, oldest first; hovering holds them all.
  useEffect(() => {
    if (!oldest || hover) return;
    const t = setTimeout(() => onDismiss(oldest.key), SHOWN_FOR);
    return () => clearTimeout(t);
  }, [oldest, hover, onDismiss]);

  if (!popups.length) return null;
  return (
    <div className="popups" role="region" aria-label="New messages" onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
      {popups.map((p) => (
        <div key={p.key} className="popup" role="status">
          <button className="popup-open" onClick={() => onOpen(p)}>
            <Avatar name={displayName(view, p.author)} pubkey={p.author} />
            <span className="popup-text">
              <strong>{p.title}</strong>
              <span>{p.body}</span>
            </span>
          </button>
          <button className="icon-btn popup-close" aria-label="Dismiss" onClick={() => onDismiss(p.key)}>
            <Icon name="x" />
          </button>
        </div>
      ))}
    </div>
  );
}
