import { useState } from "react";
import { dayLabel } from "../lib/time.js";
import { localDay } from "../lib/layout.js";

/** "Today", "Monday, December 14"... Click it to pick a date and go there. */
export function DayDivider({ at, first, last, onJump }: { at: number; first: number; last: number; onJump(day: string): void }) {
  const [picking, setPicking] = useState(false);
  return (
    <div className="day-divider">
      {picking ? (
        <input
          type="date"
          autoFocus
          aria-label="Go to date"
          defaultValue={localDay(at)}
          min={localDay(first)}
          max={localDay(last)}
          onChange={(e) => e.target.value && onJump(e.target.value)}
          onBlur={() => setPicking(false)}
          onKeyDown={(e) => {
            if (e.key === "Escape" || e.key === "Enter") setPicking(false);
          }}
        />
      ) : (
        <button className="day-label" onClick={() => setPicking(true)} title="Go to a date">
          {dayLabel(at)}
        </button>
      )}
    </div>
  );
}
