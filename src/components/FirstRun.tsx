import appIcon from "../../assets/icon.svg";
import { Dialog } from "./Dialog.js";
import { Icon } from "./Icon.js";

const MAC = typeof navigator !== "undefined" && /Mac/.test(navigator.platform);
const CMD = MAC ? "⌘" : "Ctrl+";
const ALT = MAC ? "⌥" : "Alt+";

/** Shown once per workspace on this computer: what Atrium is and the few keys worth knowing. */
export function FirstRun({ name, recovery, onClose }: { name: string; /** Suggest making a recovery code. */ recovery: boolean; onClose(): void }) {
  return (
    <Dialog title={`Welcome to ${name}`} onClose={onClose}>
      <div className="dialog-body first-run">
        <img className="first-run-icon" src={appIcon} alt="" width={48} height={48} />
        <p>Atrium is a quiet place to talk: channels, threads and direct messages. There are no red badges, and only direct messages and @mentions notify you.</p>
        <ul className="first-run-list">
          <li>
            <Icon name="inbox" />
            <span>
              <strong>Catch up</strong> shows everything you missed in one place.
            </span>
          </li>
          <li>
            <Icon name="reply" />
            <span>
              Reply in a <strong>thread</strong> to keep a channel easy to read.
            </span>
          </li>
          <li>
            <Icon name="user" />
            <span>
              Set a <strong>status</strong> and picture in Settings so people know when you're away.
            </span>
          </li>
          {recovery && (
            <li>
              <Icon name="bookmark" />
              <span>
                Make a <strong>recovery code</strong> in Settings, so you can get in on a new computer even when nobody else is online.
              </span>
            </li>
          )}
        </ul>
        <dl className="first-run-keys">
          <dt>{CMD}K</dt>
          <dd>Jump to a channel or person</dd>
          <dt>{ALT}↓</dt>
          <dd>Next room with something new</dd>
          <dt>Esc</dt>
          <dd>Mark this room read</dd>
          <dt>{CMD}F</dt>
          <dd>Search</dd>
        </dl>
        <div className="dialog-actions">
          <button className="btn primary" autoFocus onClick={onClose}>
            Start talking
          </button>
        </div>
      </div>
    </Dialog>
  );
}
