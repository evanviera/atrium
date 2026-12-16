import { useEffect, useState } from "react";
import type { Prefs } from "../lib/prefs";
import { clock } from "../lib/time.js";

/** Quiet hours and Snooze: notifications wait, nothing else changes. */
export function QuietSettings({ prefs, setPrefs }: { prefs: Prefs; setPrefs(p: Prefs): void }) {
  const [, tick] = useState(0);
  const snoozed = prefs.snoozeUntil > Date.now();
  // Show "Snooze" again once the hour is up.
  useEffect(() => {
    if (!snoozed) return;
    const t = setTimeout(() => tick((n) => n + 1), prefs.snoozeUntil - Date.now() + 50);
    return () => clearTimeout(t);
  }, [snoozed, prefs.snoozeUntil]);
  const hours = prefs.quietHours;
  return (
    <>
      <label className="check">
        <input type="checkbox" checked={hours.on} onChange={(e) => setPrefs({ ...prefs, quietHours: { ...hours, on: e.target.checked } })} />
        <span>
          Quiet hours <small className="muted">No notifications between these times.</small>
        </span>
      </label>
      {hours.on && (
        <div className="quiet-hours">
          <input type="time" aria-label="Quiet from" value={hours.from} onChange={(e) => setPrefs({ ...prefs, quietHours: { ...hours, from: e.target.value || hours.from } })} />
          <span className="muted">to</span>
          <input type="time" aria-label="Quiet until" value={hours.to} onChange={(e) => setPrefs({ ...prefs, quietHours: { ...hours, to: e.target.value || hours.to } })} />
        </div>
      )}
      <div className="quiet-hours">
        {snoozed ? (
          <>
            <span>Snoozed until {clock(prefs.snoozeUntil)}</span>
            <button className="btn ghost small" onClick={() => setPrefs({ ...prefs, snoozeUntil: 0 })}>
              Resume
            </button>
          </>
        ) : (
          <button className="btn small" onClick={() => setPrefs({ ...prefs, snoozeUntil: Date.now() + 60 * 60_000 })}>
            Snooze for an hour
          </button>
        )}
      </div>
    </>
  );
}
