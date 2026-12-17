import { Dialog } from "./Dialog.js";

const MAC = typeof navigator !== "undefined" && /Mac/.test(navigator.platform);
const CMD = MAC ? "⌘" : "Ctrl+";
const ALT = MAC ? "⌥" : "Alt+";

/** Shown once per workspace on this computer: what Atrium is and the few keys worth knowing. */
export function FirstRun({ name, onClose }: { name: string; onClose(): void }) {
  return (
    <Dialog title={`Welcome to ${name}`} onClose={onClose}>
      <div className="dialog-body first-run">
        <p>Atrium is a quiet place to talk: channels, threads and direct messages. There are no red badges, and only direct messages and @mentions notify you.</p>
        <ul className="first-run-list">
          <li>
            <strong>Catch up</strong> shows everything you missed in one place.
          </li>
          <li>
            Reply in a <strong>thread</strong> to keep a channel easy to read.
          </li>
          <li>
            Set a <strong>status</strong> and picture in Settings so people know when you're away.
          </li>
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
