import type { Message, WorkspaceView } from "./state";
import { last } from "./state.js";

export interface ThreadRow {
  room: string;
  m: Message;
  lastAt: number;
  isNew: boolean;
}

/** Threads you're in (you started, replied or were @mentioned), newest reply first.
 *  A thread is new when someone else replied after you last opened it (or,
 *  for a thread you've never opened, after `since`). */
export function myThreads(view: WorkspaceView, me: string, threadMarks: Record<string, number>, since: number): ThreadRow[] {
  const rows: ThreadRow[] = [];
  for (const [room, list] of view.rooms) {
    if (!view.channels.some((c) => c.id === room && !c.archived) && !(room.startsWith("dm:") && room.split(":").includes(me))) continue;
    for (const m of list) {
      const live = m.replies.filter((r) => !r.deleted);
      if (!live.length) continue;
      const inIt = m.author === me || m.mentions.includes(me) || live.some((r) => r.author === me || r.mentions.includes(me));
      if (!inIt) continue;
      const lastOther = last(live.filter((r) => r.author !== me))?.at ?? 0;
      rows.push({ room, m, lastAt: last(live)!.at, isNew: lastOther > (threadMarks[m.id] ?? since) });
    }
  }
  return rows.sort((a, b) => b.lastAt - a.lastAt);
}

/** The next room with something unread after `room`, wrapping around. */
export function nextUnread(order: string[], room: string, isUnread: (r: string) => boolean): string | null {
  const start = order.indexOf(room);
  for (let i = 1; i <= order.length; i += 1) {
    const r = order[(start + i + order.length) % order.length];
    if (r !== room && isUnread(r)) return r;
  }
  return null;
}
