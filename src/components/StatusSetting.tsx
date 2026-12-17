import { useState } from "react";
import type { WorkspaceState } from "./useWorkspace";
import { liveStatus } from "../lib/state.js";
import { WORKSPACE_ROOM } from "../lib/events.js";
import { untilText } from "../lib/time.js";

function endOfToday(): number {
  const d = new Date();
  d.setHours(23, 59, 0, 0);
  return d.getTime();
}

function nextMonday(): number {
  const d = new Date();
  d.setDate(d.getDate() + (((8 - d.getDay()) % 7) || 7));
  d.setHours(9, 0, 0, 0);
  return d.getTime();
}

const PRESETS: { text: string; until: () => number }[] = [
  { text: "In a meeting", until: () => Date.now() + 3_600_000 },
  { text: "Heads down", until: () => Date.now() + 2 * 3_600_000 },
  { text: "Out sick", until: endOfToday },
  { text: "Away", until: nextMonday }
];

const ENDS: { label: string; at: () => number }[] = [
  { label: "In 30 minutes", at: () => Date.now() + 30 * 60_000 },
  { label: "In 1 hour", at: () => Date.now() + 3_600_000 },
  { label: "End of today", at: endOfToday },
  { label: "Monday morning", at: nextMonday },
  { label: "Don't clear", at: () => 0 }
];

/** A short note beside your name, like "Out till Monday", that clears itself. */
export function StatusSetting({ ws }: { ws: WorkspaceState }) {
  const me = ws.view.profiles.get(ws.me);
  const current = liveStatus(me);
  const [text, setText] = useState("");
  const [end, setEnd] = useState(2);
  const set = (t: string, until: number) => void ws.publish({ kind: "profile", room: WORKSPACE_ROOM, content: me?.name ?? "Someone", tags: [["status", t.trim().slice(0, 80), String(until)]] });

  return (
    <div className="field status-setting">
      <span>Status</span>
      {current ? (
        <div className="status-now">
          <span>
            {current}
            {me?.status?.until ? <span className="muted"> · {untilText(me.status.until)}</span> : null}
          </span>
          <button className="btn ghost small" disabled={ws.status !== "live"} onClick={() => set("", 0)}>
            Clear
          </button>
        </div>
      ) : (
        <>
          <div className="status-presets">
            {PRESETS.map((p) => (
              <button key={p.text} className="btn ghost small" disabled={ws.status !== "live"} onClick={() => set(p.text, p.until())}>
                {p.text}
              </button>
            ))}
          </div>
          <div className="status-custom">
            <input value={text} maxLength={80} placeholder="Or write your own" aria-label="Status" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && text.trim() && set(text, ENDS[end].at())} />
            <select value={end} onChange={(e) => setEnd(Number(e.target.value))} aria-label="Clear status">
              {ENDS.map((x, i) => (
                <option key={x.label} value={i}>
                  {x.label}
                </option>
              ))}
            </select>
            <button className="btn small" disabled={!text.trim() || ws.status !== "live"} onClick={() => set(text, ENDS[end].at())}>
              Set
            </button>
          </div>
        </>
      )}
    </div>
  );
}
