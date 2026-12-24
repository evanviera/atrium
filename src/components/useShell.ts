import { useEffect, useMemo, useState } from "react";
import type { WorkspaceState } from "./useWorkspace";
import type { Prefs } from "../lib/prefs";
import type { SidebarLayout, Level } from "../lib/personal";
import type { MenuAt, MenuItem } from "./ContextMenu";
import type { IconName } from "./Icon";
import { arrange, loadSidebar, saveSidebar, takeFirstOpenToday, threadsSince } from "../lib/personal.js";
import { dmRooms } from "../lib/state.js";
import { WORKSPACE_ROOM } from "../lib/events.js";
import { localDay } from "../lib/layout.js";
import { myTimeZone } from "../lib/time.js";
import { myThreads, nextUnread } from "../lib/threads.js";

export const LEVELS: { level: Level; label: string; icon: IconName }[] = [
  { level: "all", label: "Every message", icon: "bell-ring" },
  { level: "mentions", label: "Only @mentions", icon: "bell" },
  { level: "muted", label: "Nothing (muted)", icon: "bell-off" }
];

/** The notification choices for a channel, as menu items. */
export function levelItems(level: Level, onLevel: (l: Level) => void): MenuItem[] {
  return LEVELS.map((l) => ({ label: l.label, icon: l.icon, checked: l.level === level, onPick: () => onLevel(l.level) }));
}

/** Rooms in sidebar order: starred, then channels, then DMs. */
export function sidebarOrder(ws: WorkspaceState, layout: SidebarLayout): string[] {
  const channels = arrange(ws.view.channels.filter((c) => !c.archived), layout.order).map((c) => c.id);
  const rooms = [...channels, ...dmRooms(ws.view, ws.me)];
  return [...layout.starred.filter((r) => rooms.includes(r)), ...rooms.filter((r) => !layout.starred.includes(r))];
}

/**
 * The workspace shell's personal extras: sidebar order and stars, the threads
 * dot, ⌥↓ next unread, Esc to mark read, the morning catch-up, the room
 * right-click menu, and keeping this computer's time zone on your profile.
 */
export function useShell(ws: WorkspaceState, workspaceId: string, prefs: Prefs, room: string, setRoom: (r: string) => void, catchUp: string) {
  const [layout, setLayoutState] = useState<SidebarLayout>(() => loadSidebar(workspaceId));
  const [greeting, setGreeting] = useState(false);
  const setLayout = (l: SidebarLayout) => {
    saveSidebar(workspaceId, l);
    setLayoutState(l);
  };
  const toggleStar = (r: string) => setLayout({ ...layout, starred: layout.starred.includes(r) ? layout.starred.filter((x) => x !== r) : [...layout.starred, r] });

  const threads = useMemo(() => {
    const rows = myThreads(ws.view, ws.me, ws.threadMarks, threadsSince(workspaceId));
    return { any: rows.length > 0, isNew: rows.some((t) => t.isNew) };
  }, [ws.view, ws.me, ws.threadMarks, workspaceId]);

  // ⌥↓ goes to the next room with something new; Esc (outside a text box) marks this room read.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && (e.target.closest("input, textarea, select, [contenteditable]") || e.target.closest("[role=dialog], .context-menu, .lightbox"));
      if (e.altKey && e.key === "ArrowDown" && !e.metaKey && !e.ctrlKey) {
        const next = nextUnread(sidebarOrder(ws, layout), room, ws.isUnread);
        if (next) {
          e.preventDefault();
          setRoom(next);
        }
        return;
      }
      if (e.key === "Escape" && !typing && !e.defaultPrevented && !document.querySelector(".thread-panel, [role=dialog], .context-menu, .lightbox")) ws.markRead(room);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // The first time Atrium opens this workspace on a new day: start in Catch up if anything is new.
  useEffect(() => {
    if (ws.loading) return;
    const firstToday = takeFirstOpenToday(workspaceId, localDay(Date.now()));
    if (!firstToday || !prefs.morningCatchUp) return;
    if ([...ws.view.latest.keys()].some(ws.isUnread)) {
      setRoom(catchUp);
      setGreeting(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ws.loading]);

  // Keep this computer's time zone on your profile, so teammates see your local time.
  useEffect(() => {
    const p = ws.view.profiles.get(ws.me);
    if (ws.loading || ws.status !== "live" || !p) return;
    const tz = myTimeZone();
    if (tz && p.tz !== tz) void ws.publish({ kind: "profile", room: WORKSPACE_ROOM, content: p.name, tags: [["tz", tz]] });
  }, [ws.loading, ws.status, ws.view.profiles, ws.me]); // eslint-disable-line react-hooks/exhaustive-deps

  const roomMenu = (r: string, x: number, y: number): MenuAt => {
    const level = ws.levels[r] ?? "mentions";
    return {
      x,
      y,
      items: [
        { label: layout.starred.includes(r) ? "Unstar" : "Star", icon: "star", onPick: () => toggleStar(r) },
        { label: "Mark read", icon: "check", onPick: () => ws.markRead(r), disabled: !ws.isUnread(r) },
        ...(r.startsWith("dm:") ? [] : [{ label: "Notify me about", icon: "bell" as const, divider: true, items: levelItems(level, (l) => ws.setLevel(r, l)) }])
      ]
    };
  };

  return { layout, setLayout, toggleStar, threads, greeting, roomMenu };
}
