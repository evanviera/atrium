import type { NotifyLevel, Theme } from "../types";

// Personal settings, kept on this device only (never in the shared folder).

const P = "atrium:";

export interface Prefs {
  theme: Theme;
  quiet: boolean;
  notify: NotifyLevel;
  /** Limn workspace folders on this computer, for live card previews. */
  limnFolders: string[];
}

const DEFAULTS: Prefs = { theme: "dark", quiet: false, notify: "mentions", limnFolders: [] };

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
