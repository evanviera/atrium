import type { WorkspaceConfig } from "../types";
import type { WorkspaceState } from "./useWorkspace";
import { dmPeer } from "../lib/events.js";
import { useState } from "react";
import { displayName, dmRooms, liveStatus, MAX_CHANNELS } from "../lib/state.js";
import type { SidebarLayout } from "../lib/personal";
import { arrange, moveInOrder } from "../lib/personal.js";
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
  layout: SidebarLayout;
  onLayout(l: SidebarLayout): void;
  /** Threads you're in: any at all, and any with replies you haven't seen. */
  threads: { any: boolean; isNew: boolean };
  /** Right-click on a room. */
  onRoomMenu(room: string, x: number, y: number): void;
}

const STATUS_TEXT = { live: "Connected", connecting: "Connecting…", offline: "Offline. Messages send when you're back." } as const;

export function Sidebar({ ws, config, workspaces, room, onRoom, onNewChannel, onNewDm, onSettings, onSwitch, onAddWorkspace, layout, onLayout, threads, onRoomMenu }: Props) {
  const { view, me, isUnread, status } = ws;
  const starred = layout.starred;
  const allChannels = arrange(view.channels.filter((c) => !c.archived), layout.order);
  const channels = allChannels.filter((c) => !starred.includes(c.id));
  const allDms = dmRooms(view, me);
  const dms = allDms.filter((r) => !starred.includes(r));
  const anyUnread = [...view.latest.keys()].some(isUnread);
  const [dragged, setDragged] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);

  /** Drag a channel onto another to put it there (or onto the Channels heading for the end). */
  const dropOn = (target: string | null) => {
    if (dragged && dragged !== target) onLayout({ ...layout, order: moveInOrder(allChannels.map((c) => c.id), dragged, target) });
    setDragged(null);
    setOver(null);
  };
  const menu = (r: string) => (e: React.MouseEvent) => {
    e.preventDefault();
    onRoomMenu(r, e.clientX, e.clientY);
  };
  const channelButton = (c: { id: string; name: string }, draggable: boolean) => (
    <button
      key={c.id}
      className={`nav-item${room === c.id ? " active" : ""}${isUnread(c.id) ? " unread" : ""}${ws.muted.has(c.id) ? " muted" : ""}${over === c.id ? " drop-before" : ""}`}
      onClick={() => onRoom(c.id)}
      onContextMenu={menu(c.id)}
      title={ws.muted.has(c.id) ? "Muted" : undefined}
      draggable={draggable}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", c.name);
        setDragged(c.id);
      }}
      onDragEnd={() => {
        setDragged(null);
        setOver(null);
      }}
      onDragOver={(e) => {
        if (!dragged) return;
        e.preventDefault();
        setOver(c.id);
      }}
      onDrop={(e) => {
        e.preventDefault();
        dropOn(c.id);
      }}
    >
      <span className="nav-glyph" aria-hidden>
        #
      </span>
      <span className="nav-label">{c.name}</span>
      {isUnread(c.id) && <span className="unread-dot" aria-label="New messages" />}
    </button>
  );
  const dmButton = (r: string) => {
    const peer = dmPeer(r, me);
    const name = displayName(view, peer);
    const st = liveStatus(view.profiles.get(peer));
    return (
      <button key={r} className={`nav-item${room === r ? " active" : ""}${isUnread(r) ? " unread" : ""}`} onClick={() => onRoom(r)} onContextMenu={menu(r)} title={st ?? undefined}>
        <Avatar name={name} pubkey={peer} small />
        <span className="nav-label">{peer === me ? `${name} (you)` : name}</span>
        {st && <span className="nav-status" title={st} aria-label={st} />}
        {isUnread(r) && <span className="unread-dot" aria-label="New messages" />}
      </button>
    );
  };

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

      {threads.any && (
        <button className={`nav-item${room === "threads" ? " active" : ""}`} onClick={() => onRoom("threads")}>
          <span className="nav-glyph" aria-hidden>
            ↩
          </span>
          <span className="nav-label">Threads</span>
          {threads.isNew && <span className="unread-dot" aria-label="New replies" />}
        </button>
      )}

      <button className={`nav-item${room === "people" ? " active" : ""}`} onClick={() => onRoom("people")}>
        <span className="nav-glyph" aria-hidden>
          ◎
        </span>
        <span className="nav-label">People</span>
      </button>

      {starred.length > 0 && (
        <>
          <div className="nav-section">
            <span className="nav-heading">Starred</span>
          </div>
          {starred.map((r) => {
            const c = allChannels.find((x) => x.id === r);
            if (c) return channelButton(c, false);
            return allDms.includes(r) ? dmButton(r) : null;
          })}
        </>
      )}

      <div
        className={`nav-section${over === "__end" ? " drop-before" : ""}`}
        onDragOver={(e) => {
          if (!dragged) return;
          e.preventDefault();
          setOver("__end");
        }}
        onDrop={(e) => {
          e.preventDefault();
          dropOn(null);
        }}
      >
        <span className="nav-heading">Channels</span>
        {channels.length < MAX_CHANNELS && (
          <button className="nav-add" onClick={onNewChannel} aria-label="New channel" title="New channel">
            +
          </button>
        )}
      </div>
      {channels.map((c) => channelButton(c, true))}

      <div className="nav-section">
        <span className="nav-heading">Direct messages</span>
        <button className="nav-add" onClick={onNewDm} aria-label="New direct message" title="New direct message">
          +
        </button>
      </div>
      {dms.map(dmButton)}
      {room.startsWith("dm:") && !allDms.includes(room) && (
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
