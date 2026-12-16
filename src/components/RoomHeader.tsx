import { useState } from "react";
import type { Channel } from "../lib/state";

interface Props {
  title: string;
  channel: Channel | undefined;
  muted: boolean;
  onMute(): void;
  /** Change the channel's one-line description. */
  onDescribe(text: string): void;
}

/** The room's name, its description (anyone can change it) and Mute. */
export function RoomHeader({ title, channel, muted, onMute, onDescribe }: Props) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const save = () => {
    setEditing(false);
    if (text.trim() !== (channel?.purpose ?? "")) onDescribe(text.trim());
  };
  return (
    <header className="room-head">
      <div className="room-title">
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
              title="Change the description"
              onClick={() => {
                setText(channel.purpose);
                setEditing(true);
              }}
            >
              {channel.purpose || "Add a description"}
            </button>
          ))}
      </div>
      {channel && (
        <button className="btn ghost small" onClick={onMute} aria-pressed={muted} title={muted ? "You'll still hear about @mentions" : "No dot or notifications unless you're @mentioned"}>
          {muted ? "Muted" : "Mute"}
        </button>
      )}
    </header>
  );
}
