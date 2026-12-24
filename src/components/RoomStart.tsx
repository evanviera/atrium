import type { Channel } from "../lib/state";
import { Avatar } from "./Avatar.js";
import { Icon } from "./Icon.js";

interface Props {
  channel: Channel | undefined;
  /** In a DM: the other person (yourself, in your notes). */
  peer: string | null;
  me: string;
  name: string;
  /** Nobody else has joined the workspace yet. */
  alone: boolean;
  onInvite(): void;
}

/** What sits above a room's first message: where you are, and what to do first. */
export function RoomStart({ channel, peer, me, name, alone, onInvite }: Props) {
  return (
    <div className="room-start">
      {peer ? (
        <Avatar name={name} pubkey={peer} />
      ) : (
        <span className="empty-icon">
          <Icon name="hash" />
        </span>
      )}
      <p className="empty-title">{channel ? `This is the start of #${channel.name}` : peer === me ? "Notes to yourself" : `You and ${name}`}</p>
      <p className="empty-help">
        {channel ? channel.purpose || "Say hello, or drop in a picture to get things going." : peer === me ? "Links, drafts, things to remember. Only you see them." : "Only the two of you see this conversation."}
      </p>
      {channel && alone && (
        <button className="btn primary" onClick={onInvite}>
          Invite your team
        </button>
      )}
    </div>
  );
}
