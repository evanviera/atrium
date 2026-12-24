import type { WorkspaceConfig } from "../types";
import type { WorkspaceState } from "./useWorkspace";
import { dmPeer } from "../lib/events.js";
import { useState } from "react";
import { displayName, dmRooms, liveStatus, MAX_CHANNELS } from "../lib/state.js";
import type { SidebarLayout } from "../lib/personal";
import { arrange, moveInOrder } from "../lib/personal.js";
import { Avatar, AvatarOnline, OnlineNote } from "./Avatar.js";
import type { MenuAt } from "./ContextMenu";
import { ContextMenu } from "./ContextMenu.js";
import { Icon } from "./Icon.js";

interface Props {
  ws: WorkspaceState;
  config: WorkspaceConfig;
  workspaces: WorkspaceConfig[];
  room: string;
  onRoom(room: string): void;
  onNewChannel(): void;
  onNewDm(): void;
  onSettings(): void;
  /** Settings at the invite link, or the shared folder. */
  onInvite(): void;
  onFolder(): void;
  onSwitch(id: string): void;
  onAddWorkspace(): void;
  /** Rename the open workspace for everyone. Only for the owner and admins. */
  onRename?(): void;
  layout: SidebarLayout;
  onLayout(l: SidebarLayout): void;
  /** Threads you're in: any at all, and any with replies you haven't seen. */
  threads: { any: boolean; isNew: boolean };
  /** Right-click on a room. */
  onRoomMenu(room: string, x: number, y: number): void;
}

const STATUS_TEXT = { live: "Connected", connecting: "Connecting…", offline: "Offline. Messages send when you're back." } as const;

export function Sidebar({ ws, config, workspaces, room, onRoom, onNewChannel, onNewDm, onSettings, onInvite, onFolder, onSwitch, onAddWorkspace, onRename, layout, onLayout, threads, onRoomMenu }: Props) {
  const { view, me, isUnread, status } = ws;
  const starred = layout.starred;
  const allChannels = arrange(view.channels.filter((c) => !c.archived), layout.order);
  const channels = allChannels.filter((c) => !starred.includes(c.id));
  const allDms = dmRooms(view, me);
  const dms = allDms.filter((r) => !starred.includes(r));
  const anyUnread = [...view.latest.keys()].some(isUnread);
  const [switcher, setSwitcher] = useState<MenuAt | null>(null);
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
      <Icon name="hash" />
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
        <AvatarOnline name={name} pubkey={peer} small />
        <span className="nav-label">
          {peer === me ? `${name} (you)` : name}
          {st && <span className="nav-status">{st}</span>}
          <OnlineNote person={peer} />
        </span>
        {isUnread(r) && <span className="unread-dot" aria-label="New messages" />}
      </button>
    );
  };

  return (
    <nav className="sidebar" aria-label="Workspace">
      <button
        className="workspace-switch"
        aria-haspopup="menu"
        aria-label={`Workspace: ${config.name}`}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setSwitcher({
            x: r.left,
            y: r.bottom + 4,
            items: [
              ...workspaces.map((w) => ({ label: w.name, checked: w.id === config.id, onPick: () => w.id !== config.id && onSwitch(w.id) })),
              ...(onRename ? [{ label: `Rename ${config.name}…`, icon: "edit" as const, divider: true, onPick: onRename }] : []),
              { label: "Add a workspace…", icon: "plus", divider: true, onPick: onAddWorkspace },
              { label: "Invite people…", icon: "users", onPick: onInvite },
              { label: "Settings…", icon: "settings", onPick: onSettings }
            ]
          });
        }}
      >
        <span className="workspace-mark" aria-hidden>
          {config.name.slice(0, 1).toUpperCase()}
        </span>
        <span className="workspace-name">{config.name}</span>
        <Icon name="chevron-down" />
      </button>

      <button className={`nav-item${room === "catch-up" ? " active" : ""}`} onClick={() => onRoom("catch-up")}>
        <Icon name="inbox" />
        <span className="nav-label">Catch up</span>
        {anyUnread && <span className="unread-dot" aria-label="New messages" />}
      </button>

      <button className={`nav-item${room === "search" ? " active" : ""}`} onClick={() => onRoom("search")} title="Search (⌘F)">
        <Icon name="search" />
        <span className="nav-label">Search</span>
      </button>

      {ws.saved.length > 0 && (
        <button className={`nav-item${room === "saved" ? " active" : ""}`} onClick={() => onRoom("saved")} title="Saved (⇧⌘S)">
          <Icon name="bookmark" />
          <span className="nav-label">Saved</span>
        </button>
      )}

      {threads.any && (
        <button className={`nav-item${room === "threads" ? " active" : ""}`} onClick={() => onRoom("threads")}>
          <Icon name="chat" />
          <span className="nav-label">Threads</span>
          {threads.isNew && <span className="unread-dot" aria-label="New replies" />}
        </button>
      )}

      <button className={`nav-item${room === "people" ? " active" : ""}`} onClick={() => onRoom("people")}>
        <Icon name="users" />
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
            <Icon name="plus" />
          </button>
        )}
      </div>
      {channels.map((c) => channelButton(c, true))}

      <div className="nav-section">
        <span className="nav-heading">Direct messages</span>
        <button className="nav-add" onClick={onNewDm} aria-label="New direct message" title="New direct message">
          <Icon name="plus" />
        </button>
      </div>
      {dms.map(dmButton)}
      {room.startsWith("dm:") && !allDms.includes(room) && (
        <button className="nav-item active" onClick={() => onRoom(room)}>
          <AvatarOnline name={displayName(view, dmPeer(room, me))} pubkey={dmPeer(room, me)} small />
          <span className="nav-label">
            {displayName(view, dmPeer(room, me))}
            <OnlineNote person={dmPeer(room, me)} />
          </span>
        </button>
      )}

      <div className="sidebar-bottom">
        <button className="nav-item me" onClick={onSettings} title="Settings (⌘,)">
          <span className="avatar-wrap">
            <Avatar name={displayName(view, me)} pubkey={me} small />
            <span className={`online-dot ${status}`} role="img" title={STATUS_TEXT[status]} aria-label={STATUS_TEXT[status]} />
          </span>
          <span className="nav-label">{view.profiles.get(me)?.name ?? "You"}</span>
          <Icon name="settings" />
        </button>
        {status === "offline" && <p className="sidebar-note">{STATUS_TEXT.offline}</p>}
        {!config.folder && (
          <button className="sidebar-note" onClick={onFolder}>
            History is only on this computer. Add a shared folder.
          </button>
        )}
      </div>
      {switcher && <ContextMenu at={switcher} onClose={() => setSwitcher(null)} />}
    </nav>
  );
}
