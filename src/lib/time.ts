export function clock(at: number): string {
  return new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

export function dayLabel(at: number, now = Date.now()): string {
  const d = new Date(at);
  const today = new Date(now);
  const yesterday = new Date(now - 86_400_000);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return d.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric", ...(d.getFullYear() === today.getFullYear() ? {} : { year: "numeric" }) });
}

export function ago(at: number, now = Date.now()): string {
  const m = Math.round((now - at) / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? "yesterday" : `${d}d ago`;
}

export function sameDay(a: number, b: number): boolean {
  return new Date(a).toDateString() === new Date(b).toDateString();
}

/** This computer's time zone (IANA name), or "" if the system won't say. */
export function myTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone ?? "";
  } catch {
    return "";
  }
}

/** The clock time in a time zone, like "9:40 PM". */
export function clockIn(tz: string, at = Date.now()): string {
  try {
    return new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit", timeZone: tz });
  } catch {
    return clock(at);
  }
}

/** Minutes a time zone is ahead of UTC right now. */
function offsetOf(tz: string, at: number): number {
  try {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(at));
    const v = (t: string) => Number(parts.find((p) => p.type === t)?.value);
    return Math.round((Date.UTC(v("year"), v("month") - 1, v("day"), v("hour"), v("minute")) - Math.floor(at / 60_000) * 60_000) / 60_000);
  } catch {
    return 0;
  }
}

/** True when two time zones show a different clock right now. */
export function differentClock(a: string, b: string, at = Date.now()): boolean {
  return !!a && !!b && a !== b && offsetOf(a, at) !== offsetOf(b, at);
}

/** "until 3:00 PM", "until Monday", "" for no end. */
export function untilText(until: number, now = Date.now()): string {
  if (!until) return "";
  const d = new Date(until);
  if (sameDay(until, now)) return `until ${clock(until)}`;
  if (until - now < 6 * 86_400_000) return `until ${d.toLocaleDateString([], { weekday: "long" })}`;
  return `until ${d.toLocaleDateString([], { month: "short", day: "numeric" })}`;
}

/** When something later happens: "today at 3:00 PM", "tomorrow at 9:00 AM", "Monday at 9:00 AM", "Jan 4 at 9:00 AM". */
export function whenText(at: number, now = Date.now()): string {
  const d = new Date(at);
  if (sameDay(at, now)) return `today at ${clock(at)}`;
  if (sameDay(at, now + 86_400_000)) return `tomorrow at ${clock(at)}`;
  if (at - now < 6 * 86_400_000) return `${d.toLocaleDateString([], { weekday: "long" })} at ${clock(at)}`;
  return `${d.toLocaleDateString([], { month: "short", day: "numeric" })} at ${clock(at)}`;
}
