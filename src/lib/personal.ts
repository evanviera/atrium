// More personal state for one workspace, kept on this computer only (never in
// the shared folder): thread read marks, scroll places, the sidebar's order
// and stars, per-channel levels, reminders and messages waiting to send.

const P = "atrium:";

function load<T>(key: string, fallback: T): T {
  try {
    const v = JSON.parse(localStorage.getItem(`${P}${key}`) ?? "null");
    return v ?? fallback;
  } catch {
    return fallback;
  }
}

function store(key: string, value: unknown) {
  localStorage.setItem(`${P}${key}`, JSON.stringify(value));
}

/** How much a channel tells you: every message, @mentions and DMs (the default), or nothing but @mentions with no dot. */
export type Level = "all" | "mentions" | "muted";

export function loadLevels(ws: string): Record<string, Level> {
  const levels = load<Record<string, Level>>(`levels:${ws}`, {});
  // Muted channels from 0.4.
  for (const r of load<string[]>(`muted:${ws}`, [])) levels[r] ??= "muted";
  return levels;
}

export function saveLevels(ws: string, levels: Record<string, Level>) {
  store(`levels:${ws}`, levels);
  store(`muted:${ws}`, Object.keys(levels).filter((r) => levels[r] === "muted"));
}

/** Thread (top-level message id) -> time of the newest reply you've seen. */
export function loadThreadMarks(ws: string): Record<string, number> {
  return load(`threadmarks:${ws}`, {});
}

export function saveThreadMarks(ws: string, marks: Record<string, number>) {
  store(`threadmarks:${ws}`, marks);
}

/** Where you were in a room: the message at the top of the view and how far it was scrolled past. */
export interface Place {
  id: string;
  offset: number;
}

const places = new Map<string, Place | null>();

export function loadPlace(ws: string, room: string): Place | null {
  const k = `${ws}:${room}`;
  if (!places.has(k)) places.set(k, load<Place | null>(`place:${k}`, null));
  return places.get(k) ?? null;
}

export function savePlace(ws: string, room: string, place: Place | null) {
  const k = `${ws}:${room}`;
  places.set(k, place);
  if (place) store(`place:${k}`, place);
  else localStorage.removeItem(`${P}place:${k}`);
}

/** The sidebar: your channel order and starred rooms. */
export interface SidebarLayout {
  order: string[];
  starred: string[];
}

export function loadSidebar(ws: string): SidebarLayout {
  const v = load<SidebarLayout>(`sidebar:${ws}`, { order: [], starred: [] });
  return { order: Array.isArray(v.order) ? v.order : [], starred: Array.isArray(v.starred) ? v.starred : [] };
}

export function saveSidebar(ws: string, s: SidebarLayout) {
  store(`sidebar:${ws}`, s);
}

/** Sort rooms by your order; rooms you never moved keep their place after the ones you did. */
export function arrange<T extends { id: string }>(items: T[], order: string[]): T[] {
  const rank = new Map(order.map((id, i) => [id, i]));
  return items
    .map((it, i) => ({ it, i }))
    .sort((a, b) => (rank.get(a.it.id) ?? 1e6 + a.i) - (rank.get(b.it.id) ?? 1e6 + b.i))
    .map((x) => x.it);
}

/** Move `id` to sit before `before` (or at the end), returning the new full order. */
export function moveInOrder(ids: string[], id: string, before: string | null): string[] {
  const rest = ids.filter((x) => x !== id);
  const at = before ? rest.indexOf(before) : -1;
  if (at < 0) rest.push(id);
  else rest.splice(at, 0, id);
  return rest;
}

/** "Remind me about this message" at a time. */
export interface Reminder {
  id: string;
  room: string;
  at: number;
}

export function loadReminders(ws: string): Reminder[] {
  return load(`reminders:${ws}`, []);
}

export function saveReminders(ws: string, list: Reminder[]) {
  store(`reminders:${ws}`, list);
}

/** A message written now to send later. Files are already saved; only the tags wait. */
export interface Scheduled {
  key: string;
  room: string;
  content: string;
  tags: string[][];
  at: number;
}

export function loadScheduled(ws: string): Scheduled[] {
  return load(`scheduled:${ws}`, []);
}

export function saveScheduled(ws: string, list: Scheduled[]) {
  store(`scheduled:${ws}`, list);
}

/** The day (local, YYYY-MM-DD) Atrium last opened this workspace, for the morning catch-up. */
export function takeFirstOpenToday(ws: string, today: string): boolean {
  const last = load<string>(`opened:${ws}`, "");
  store(`opened:${ws}`, today);
  return last !== "" && last !== today;
}

/** When this computer started keeping thread marks here: replies before it count as seen. */
export function threadsSince(ws: string, now = Date.now()): number {
  const at = load<number>(`threadsSince:${ws}`, 0);
  if (at) return at;
  store(`threadsSince:${ws}`, now);
  return now;
}

export function welcomed(ws: string): boolean {
  return load(`welcomed:${ws}`, false);
}

export function setWelcomed(ws: string) {
  store(`welcomed:${ws}`, true);
}

/** Times for "later": in an hour, tomorrow morning, next Monday morning. */
export function laterTimes(now = new Date()): { label: string; at: number }[] {
  const morning = (d: Date) => {
    const x = new Date(d);
    x.setHours(9, 0, 0, 0);
    return x;
  };
  const tomorrow = morning(new Date(now.getTime() + 86_400_000));
  const monday = morning(now);
  monday.setDate(monday.getDate() + (((8 - monday.getDay()) % 7) || 7));
  return [
    { label: "In 1 hour", at: now.getTime() + 3_600_000 },
    { label: "Tomorrow at 9:00", at: tomorrow.getTime() },
    { label: "Monday at 9:00", at: monday.getTime() }
  ];
}
