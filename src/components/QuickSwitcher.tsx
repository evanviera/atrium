import { useMemo, useState } from "react";
import type { WorkspaceState } from "./useWorkspace";
import { dmPeer, dmRoom } from "../lib/events.js";
import { displayName, dmRooms } from "../lib/state.js";
import { AvatarOnline } from "./Avatar.js";
import { Dialog } from "./Dialog.js";
import { Icon } from "./Icon.js";

interface Item {
  room: string;
  label: string;
  /** A person, for an avatar; channels show # instead. */
  person?: string;
}

/** ⌘K: jump to any channel, DM or person by typing a few letters. */
export function QuickSwitcher({ ws, onPick, onClose }: { ws: WorkspaceState; onPick(room: string): void; onClose(): void }) {
  const { view, me } = ws;
  const [q, setQ] = useState("");
  const [pick, setPick] = useState(0);

  const items = useMemo<Item[]>(() => {
    const channels = view.channels.filter((c) => !c.archived).map((c) => ({ room: c.id, label: c.name }));
    // People you've talked to first (most recent), then everyone else.
    const dms = dmRooms(view, me).map((r) => dmPeer(r, me));
    const rest = [...view.profiles.keys()].filter((p) => !dms.includes(p)).sort((a, b) => displayName(view, a).localeCompare(displayName(view, b)));
    const people = [...dms, ...rest].map((p) => ({ room: dmRoom(me, p), label: p === me ? `${displayName(view, p)} (you)` : displayName(view, p), person: p }));
    return [...channels, ...people];
  }, [view, me]);

  const needle = q.trim().toLowerCase();
  const list = (needle ? items.filter((i) => i.label.toLowerCase().split(/[\s-]+/).some((w) => w.startsWith(needle)) || i.label.toLowerCase().includes(needle)) : items).slice(0, 12);
  const at = Math.min(pick, Math.max(0, list.length - 1));

  return (
    <Dialog title="Jump to" onClose={onClose}>
      <div className="dialog-body">
        <input
          className="search"
          autoFocus
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPick(0);
          }}
          placeholder="Channel or person"
          aria-label="Channel or person"
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              if (list.length) setPick((at + (e.key === "ArrowDown" ? 1 : list.length - 1)) % list.length);
            } else if (e.key === "Enter" && list[at]) onPick(list[at].room);
          }}
        />
        <ul className="people-list" role="listbox" aria-label="Places">
          {list.map((i, k) => (
            <li key={i.room}>
              <button className={k === at ? "active" : ""} role="option" aria-selected={k === at} onClick={() => onPick(i.room)} onMouseMove={() => setPick(k)}>
                {i.person ? (
                  <AvatarOnline name={displayName(view, i.person)} pubkey={i.person} small />
                ) : (
                  <span className="switch-glyph" aria-hidden>
                    <Icon name="hash" />
                  </span>
                )}
                <span>{i.label}</span>
              </button>
            </li>
          ))}
          {list.length === 0 && <li className="muted">Nothing called “{q}”.</li>}
        </ul>
      </div>
    </Dialog>
  );
}
