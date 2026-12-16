import type { WorkspaceConfig } from "../types";
import type { WorkspaceState } from "./useWorkspace";
import { dmPeer } from "../lib/events.js";
import { displayName, dmRooms, MAX_CHANNELS } from "../lib/state.js";
import { Avatar } from "./Avatar.js";

interface Props {
  ws: WorkspaceState;
  config: WorkspaceConfig;
  workspaces: WorkspaceConfig[];
  room: string;
  onRoom(room: string): void;
  onNewChannel(): void;
  onNewDm(): void;
  onSettings(): void;
  onSwitch(id: string): void;
  onAddWorkspace(): void;
}

const STATUS_TEXT = { live: "Connected", connecting: "Connecting…", offline: "Offline. Messages send when you're back." } as const;

export function Sidebar({ ws, config, workspaces, room, onRoom, onNewChannel, onNewDm, onSettings, onSwitch, onAddWorkspace }: Props) {
  const { view, me, isUnread, status } = ws;
  const channels = view.channels.filter((c) => !c.archived);
  const dms = dmRooms(view, me);
  const anyUnread = [...view.latest.keys()].some(isUnread);

  return (
    <nav className="sidebar" aria-label="Workspace">
      <div className="sidebar-head">
        <span className="workspace-mark" aria-hidden>
          {config.name.slice(0, 1).toUpperCase()}
        </span>
        {workspaces.length > 1 ? (
          <select className="workspace-switch" value={config.id} onChange={(e) => (e.target.value === "+" ? onAddWorkspace() : onSwitch(e.target.value))} aria-label="Workspace">
            {workspaces.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
            <option value="+">Add a workspace…</option>
          </select>
        ) : (
          <span className="workspace-name">{config.name}</span>
        )}
      </div>

      <button className={`nav-item${room === "catch-up" ? " active" : ""}`} onClick={() => onRoom("catch-up")}>
        <span className="nav-glyph" aria-hidden>
          ◦
        </span>
        <span className="nav-label">Catch up</span>
        {anyUnread && <span className="unread-dot" aria-label="New messages" />}
      </button>

      <button className={`nav-item${room === "search" ? " active" : ""}`} onClick={() => onRoom("search")} title="Search (⌘F)">
        <span className="nav-glyph" aria-hidden>
          ⌕
        </span>
        <span className="nav-label">Search</span>
      </button>

      {ws.saved.length > 0 && (
        <button className={`nav-item${room === "saved" ? " active" : ""}`} onClick={() => onRoom("saved")} title="Saved (⇧⌘S)">
          <span className="nav-glyph" aria-hidden>
            ▫
          </span>
          <span className="nav-label">Saved</span>
        </button>
      )}

      <div className="nav-section">
        <span className="nav-heading">Channels</span>
        {channels.length < MAX_CHANNELS && (
          <button className="nav-add" onClick={onNewChannel} aria-label="New channel" title="New channel">
            +
          </button>
        )}
      </div>
      {channels.map((c) => (
        <button key={c.id} className={`nav-item${room === c.id ? " active" : ""}${isUnread(c.id) ? " unread" : ""}${ws.muted.has(c.id) ? " muted" : ""}`} onClick={() => onRoom(c.id)} title={ws.muted.has(c.id) ? "Muted" : undefined}>
          <span className="nav-glyph" aria-hidden>
            #
          </span>
          <span className="nav-label">{c.name}</span>
          {isUnread(c.id) && <span className="unread-dot" aria-label="New messages" />}
        </button>
      ))}

      <div className="nav-section">
        <span className="nav-heading">Direct messages</span>
        <button className="nav-add" onClick={onNewDm} aria-label="New direct message" title="New direct message">
          +
        </button>
      </div>
      {dms.map((r) => {
        const peer = dmPeer(r, me);
        const name = displayName(view, peer);
        return (
          <button key={r} className={`nav-item${room === r ? " active" : ""}${isUnread(r) ? " unread" : ""}`} onClick={() => onRoom(r)}>
            <Avatar name={name} pubkey={peer} small />
            <span className="nav-label">{peer === me ? `${name} (you)` : name}</span>
            {isUnread(r) && <span className="unread-dot" aria-label="New messages" />}
          </button>
        );
      })}
      {room.startsWith("dm:") && !dms.includes(room) && (
        <button className="nav-item active" onClick={() => onRoom(room)}>
          <Avatar name={displayName(view, dmPeer(room, me))} pubkey={dmPeer(room, me)} small />
          <span className="nav-label">{displayName(view, dmPeer(room, me))}</span>
        </button>
      )}

      <div className="sidebar-bottom">
        <button className="nav-item me" onClick={onSettings} title="Settings (⌘,)">
          <Avatar name={displayName(view, me)} pubkey={me} small />
          <span className="nav-label">{view.profiles.get(me)?.name ?? "You"}</span>
          <span className={`status-dot ${status}`} title={STATUS_TEXT[status]} aria-label={STATUS_TEXT[status]} />
        </button>
        {status === "offline" && <p className="sidebar-note">{STATUS_TEXT.offline}</p>}
        {!config.folder && <p className="sidebar-note">History is only on this computer. Add a shared folder in Settings.</p>}
      </div>
    </nav>
  );
}
