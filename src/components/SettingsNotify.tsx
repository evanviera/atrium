import { useState } from "react";
import type { Backend } from "../ipc";
import type { NotifyLevel } from "../types";
import type { Prefs } from "../lib/prefs";
import { QuietSettings } from "./QuietSettings.js";

const NOTIFY: [NotifyLevel, string][] = [
  ["mentions", "Direct messages and @mentions"],
  ["all", "Every message"],
  ["none", "Nothing"]
];

/** Settings > Notifications: what notifies you, quiet hours, Snooze and a test. */
export function SettingsNotify({ backend, prefs, setPrefs }: { backend: Backend; prefs: Prefs; setPrefs(p: Prefs): void }) {
  const [testSent, setTestSent] = useState(false);
  return (
    <section>
      <h3>Notify me about</h3>
      {NOTIFY.map(([id, label]) => (
        <label key={id} className="check">
          <input type="radio" name="notify" checked={prefs.notify === id} onChange={() => setPrefs({ ...prefs, notify: id })} />
          <span>{label}</span>
        </label>
      ))}
      <QuietSettings prefs={prefs} setPrefs={setPrefs} />
      <label className="check">
        <input type="checkbox" checked={prefs.morningCatchUp} onChange={(e) => setPrefs({ ...prefs, morningCatchUp: e.target.checked })} />
        <span>
          Start each day with Catch up <small className="muted">The first time you open Atrium each day, if anything happened.</small>
        </span>
      </label>
      <div className="folder-row">
        <small className="muted">
          {testSent ? "On its way. Switch to another app to see it pop up." : "See how a notification looks on this computer."}
        </small>
        <button
          className="btn"
          disabled={testSent}
          onClick={() => {
            setTestSent(true);
            // A moment's wait: your computer only pops up notifications from apps you're not using.
            setTimeout(() => {
              void backend.notify("Atrium", "Notifications are on. A direct message or an @mention will look like this.");
              setTestSent(false);
            }, 5000);
          }}
        >
          Send a test
        </button>
      </div>
      <p className="muted small-note">
        Your Mac's Focus and Windows' Do not disturb hold Atrium's notifications back too. Not seeing any? Check Atrium in System Settings › Notifications (Mac) or Settings › System › Notifications (Windows).
      </p>
    </section>
  );
}
