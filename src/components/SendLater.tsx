import { useEffect, useRef, useState } from "react";
import type { Scheduled } from "../lib/personal";
import { laterTimes } from "../lib/personal.js";
import { whenText } from "../lib/time.js";

function localInput(at: number): string {
  const d = new Date(at);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** When to send: in an hour, tomorrow morning, Monday morning, or a time you pick. */
export function SendLaterMenu({ onPick, onClose }: { onPick(at: number): void; onClose(): void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [custom, setCustom] = useState(() => localInput(Date.now() + 3 * 3_600_000));
  useEffect(() => {
    const down = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && onClose();
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    const t = setTimeout(() => window.addEventListener("mousedown", down), 0);
    window.addEventListener("keydown", key);
    return () => {
      clearTimeout(t);
      window.removeEventListener("mousedown", down);
      window.removeEventListener("keydown", key);
    };
  }, [onClose]);
  const at = new Date(custom).getTime();
  return (
    <div className="send-later" role="menu" aria-label="Send later" ref={ref}>
      <span className="send-later-head">Send later</span>
      {laterTimes().map((t) => (
        <button key={t.label} role="menuitem" className="menu-item" onClick={() => onPick(t.at)}>
          <span>{t.label}</span>
          <span className="menu-hint">{whenText(t.at)}</span>
        </button>
      ))}
      <div className="send-later-custom">
        <input type="datetime-local" value={custom} onChange={(e) => setCustom(e.target.value)} aria-label="Send at" />
        <button className="btn small" disabled={!(at > Date.now())} onClick={() => onPick(at)}>
          Schedule
        </button>
      </div>
    </div>
  );
}

/** Messages waiting to send from this room, above the box you type in. */
export function ScheduledBar({ items, onSendNow, onCancel }: { items: Scheduled[]; onSendNow(key: string): void; onCancel(key: string): void }) {
  if (!items.length) return null;
  return (
    <div className="scheduled-bar" role="status">
      {items.map((s) => (
        <div className="scheduled-row" key={s.key}>
          <span className="scheduled-when">
            Sends {whenText(s.at)}
          </span>
          <span className="scheduled-text">{s.content || "Files"}</span>
          <button className="btn ghost small" onClick={() => onSendNow(s.key)}>
            Send now
          </button>
          <button className="btn ghost small" onClick={() => onCancel(s.key)}>
            Cancel
          </button>
        </div>
      ))}
    </div>
  );
}
