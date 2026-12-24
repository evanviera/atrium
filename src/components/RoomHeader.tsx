import { useState } from "react";
import type { Channel, Profile } from "../lib/state";
import { liveStatus } from "../lib/state.js";
import type { Level } from "../lib/personal";
import { untilText } from "../lib/time.js";
import { AvatarOnline } from "./Avatar.js";
import type { MenuAt } from "./ContextMenu";
import { ContextMenu } from "./ContextMenu.js";
import { Icon } from "./Icon.js";
import { LEVELS, levelItems } from "./useShell.js";

interface Props {
  title: string;
  channel: Channel | undefined;
  level: Level;
  onLevel(level: Level): void;
  /** Change the channel's one-line description. */
  onDescribe(text: string): void;
  /** Showing the room's pictures and files instead of its messages. */
  media: boolean;
  onMedia(on: boolean): void;
  starred?: boolean;
  onStar?(): void;
  /** Start setting the Now line (only when there isn't one). */
  onNow?(): void;
  /** In a DM: the other person. */
  peer?: Profile;
}

/** One line: the room's name, its description (anyone can change it), and the room's tools as small icons. */
export function RoomHeader({ title, channel, level, onLevel, onDescribe, media, onMedia, starred, onStar, onNow, peer }: Props) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const [menu, setMenu] = useState<MenuAt | null>(null);
  const save = () => {
    setEditing(false);
    if (text.trim() !== (channel?.purpose ?? "")) onDescribe(text.trim());
  };
  const note = liveStatus(peer);
  const now = LEVELS.find((l) => l.level === level)!;
  return (
    <header className="room-head">
      <div className="room-title">
        {peer && <AvatarOnline name={peer.name} pubkey={peer.pubkey} small />}
        <h1>{title}</h1>
        {channel &&
          (editing ? (
            <input
              className="room-purpose-input"
              autoFocus
              maxLength={200}
              value={text}
              placeholder="What's this channel for?"
              aria-label="Channel description"
              onChange={(e) => setText(e.target.value)}
              onBlur={save}
              onKeyDown={(e) => {
                if (e.key === "Enter") save();
                if (e.key === "Escape") setEditing(false);
              }}
            />
          ) : (
            <button
              className={`room-purpose${channel.purpose ? "" : " empty"}`}
              title={channel.purpose ? `${channel.purpose} (click to change)` : "Change the description"}
              aria-label={channel.purpose || "Add a description"}
              onClick={() => {
                setText(channel.purpose);
                setEditing(true);
              }}
            >
              {channel.purpose || "Add a description"}
            </button>
          ))}
        {!channel && note && (
          <p className="room-purpose">
            {note}
            {peer?.status?.until ? ` · ${untilText(peer.status.until)}` : ""}
          </p>
        )}
      </div>
      <div className="room-tools">
        {onNow && (
          <button className="icon-btn" onClick={onNow} aria-label="Set what the team is working on" title="Set what the team is working on">
            <Icon name="flag" />
          </button>
        )}
        <button className="icon-btn" onClick={() => onMedia(!media)} aria-pressed={media} aria-label="Pictures and files" title={media ? "Back to messages" : "Pictures and files"}>
          <Icon name="image" />
        </button>
        {onStar && (
          <button className="icon-btn" onClick={onStar} aria-pressed={!!starred} aria-label={starred ? "Unstar" : "Star"} title={starred ? "Starred: kept at the top of the sidebar" : "Star: keep at the top of the sidebar"}>
            <Icon name="star" filled={starred} />
          </button>
        )}
        {channel && (
          <button
            className="icon-btn"
            aria-haspopup="menu"
            aria-label="Notifications for this channel"
            title={`Notifies you about: ${now.label.toLowerCase()}`}
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              setMenu({ x: r.right - 200, y: r.bottom + 4, items: levelItems(level, onLevel) });
            }}
          >
            <Icon name={now.icon} />
          </button>
        )}
      </div>
      {menu && <ContextMenu at={menu} onClose={() => setMenu(null)} />}
    </header>
  );
}
