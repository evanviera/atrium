import { useState } from "react";
import type { Channel, Profile } from "../lib/state";
import { liveStatus } from "../lib/state.js";
import type { Level } from "../lib/personal";
import { untilText } from "../lib/time.js";

interface Props {
  title: string;
  channel: Channel | undefined;
  level: Level;
  onLevel(level: Level): void;
  /** Change the channel's one-line description. */
  onDescribe(text: string): void;
  tab: "messages" | "media";
  onTab(tab: "messages" | "media"): void;
  starred?: boolean;
  onStar?(): void;
  /** In a DM: the other person, for their status note. */
  status?: Profile;
}

const LEVELS: { value: Level; label: string; title: string }[] = [
  { value: "all", label: "Everything", title: "A notification for every message here" },
  { value: "mentions", label: "Mentions", title: "A dot for new messages; notifications only when you're @mentioned" },
  { value: "muted", label: "Muted", title: "No dot or notifications unless you're @mentioned" }
];

/** The room's name, its description (anyone can change it), Messages / Pictures and files, star and notification level. */
export function RoomHeader({ title, channel, level, onLevel, onDescribe, tab, onTab, starred, onStar, status }: Props) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const save = () => {
    setEditing(false);
    if (text.trim() !== (channel?.purpose ?? "")) onDescribe(text.trim());
  };
  const note = liveStatus(status);
  return (
    <header className="room-head">
      <div className="room-title">
        <h1>
          {title}
          {onStar && (
            <button className={`star-btn${starred ? " on" : ""}`} onClick={onStar} aria-pressed={!!starred} aria-label={starred ? "Unstar" : "Star"} title={starred ? "Starred: kept at the top of the sidebar" : "Star: keep at the top of the sidebar"}>
              {starred ? "★" : "☆"}
            </button>
          )}
        </h1>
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
        {!channel && note && (
          <p className="room-purpose static">
            {note}
            {status?.status?.until ? ` · ${untilText(status.status.until)}` : ""}
          </p>
        )}
      </div>
      <div className="room-tools">
        <div className="segmented" role="tablist" aria-label="Show">
          <button role="tab" aria-selected={tab === "messages"} className={tab === "messages" ? "on" : ""} onClick={() => onTab("messages")}>
            Messages
          </button>
          <button role="tab" aria-selected={tab === "media"} className={tab === "media" ? "on" : ""} onClick={() => onTab("media")}>
            Pictures and files
          </button>
        </div>
        {channel && (
          <select className="level-select" value={level} onChange={(e) => onLevel(e.target.value as Level)} aria-label="Notifications for this channel" title={LEVELS.find((l) => l.value === level)?.title}>
            {LEVELS.map((l) => (
              <option key={l.value} value={l.value} title={l.title}>
                {l.label}
              </option>
            ))}
          </select>
        )}
      </div>
    </header>
  );
}
