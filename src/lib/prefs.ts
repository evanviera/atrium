import type { NotifyLevel, Theme } from "../types";

// Personal settings, kept on this device only (never in the shared folder).

const P = "atrium:";

export interface Prefs {
  theme: Theme;
  quiet: boolean;
  notify: NotifyLevel;
  /** Limn workspace folders on this computer, for live card previews. */
  limnFolders: string[];
  /** Quiet hours: no notifications between these local times ("HH:MM"). */
  quietHours: { on: boolean; from: string; to: string };
  /** No notifications until this time (ms), from Snooze. */
  snoozeUntil: number;
  /** Threads open under their message instead of in the panel beside the room. */
  threadsInline: boolean;
  density: "comfortable" | "compact";
  /** The first time Atrium opens each day, start on Catch up if anything happened. */
  morningCatchUp: boolean;
}

const DEFAULTS: Prefs = { theme: "dark", quiet: false, notify: "mentions", limnFolders: [], quietHours: { on: false, from: "19:00", to: "08:00" }, snoozeUntil: 0, threadsInline: false, density: "comfortable", morningCatchUp: true };

function minutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

/** True when notifications should stay quiet right now (snoozed, or inside quiet hours). */
export function isQuietNow(p: Pick<Prefs, "quietHours" | "snoozeUntil">, now = new Date()): boolean {
  if (p.snoozeUntil > now.getTime()) return true;
  if (!p.quietHours.on) return false;
  const t = now.getHours() * 60 + now.getMinutes();
  const from = minutes(p.quietHours.from);
  const to = minutes(p.quietHours.to);
  if (from === to) return false;
  return from < to ? t >= from && t < to : t >= from || t < to;
}

export function loadPrefs(): Prefs {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(`${P}prefs`) ?? "{}") };
  } catch {
    return DEFAULTS;
  }
}

export function savePrefs(p: Prefs) {
  localStorage.setItem(`${P}prefs`, JSON.stringify(p));
}

export function applyPrefs(p: Prefs) {
  const root = document.documentElement;
  root.dataset.theme = p.theme;
  if (p.quiet) root.dataset.quiet = "";
  else delete root.dataset.quiet;
  root.dataset.density = p.density;
}

/** When you last read each room: room -> time of the newest message you saw. */
export type ReadMarks = Record<string, number>;

export function loadReadMarks(workspace: string): ReadMarks {
  try {
    return JSON.parse(localStorage.getItem(`${P}read:${workspace}`) ?? "{}");
  } catch {
    return {};
  }
}

export function saveReadMarks(workspace: string, marks: ReadMarks) {
  localStorage.setItem(`${P}read:${workspace}`, JSON.stringify(marks));
}

/** Rooms whose replies you've unfolded, so a thread stays open as you move around. */
export function loadOpenThreads(): Set<string> {
  try {
    return new Set(JSON.parse(sessionStorage.getItem(`${P}threads`) ?? "[]"));
  } catch {
    return new Set();
  }
}

export function saveOpenThreads(ids: Set<string>) {
  sessionStorage.setItem(`${P}threads`, JSON.stringify([...ids]));
}

/** Channels you've muted in a workspace: no dot, no notification unless you're @mentioned. */
export function loadMuted(workspace: string): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(`${P}muted:${workspace}`) ?? "[]"));
  } catch {
    return new Set();
  }
}

export function saveMuted(workspace: string, rooms: Set<string>) {
  localStorage.setItem(`${P}muted:${workspace}`, JSON.stringify([...rooms]));
}

/** Unsent text, per room and thread, kept on this computer. */
export function draftKey(workspace: string, room: string, thread?: string): string {
  return `${P}draft:${workspace}:${room}${thread ? `:${thread}` : ""}`;
}

export function loadDraft(key: string): string {
  return localStorage.getItem(key) ?? "";
}

export function saveDraft(key: string, text: string) {
  if (text.trim()) localStorage.setItem(key, text);
  else localStorage.removeItem(key);
}

/** Messages you saved for later in a workspace, newest first. */
export interface Saved {
  id: string;
  room: string;
  at: number;
}

export function loadSaved(workspace: string): Saved[] {
  try {
    const v = JSON.parse(localStorage.getItem(`${P}saved:${workspace}`) ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

export function saveSaved(workspace: string, list: Saved[]) {
  localStorage.setItem(`${P}saved:${workspace}`, JSON.stringify(list));
}
