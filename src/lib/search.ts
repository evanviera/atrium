import type { Message, WorkspaceView } from "./state";
import { isDm } from "./events.js";

export interface Hit {
  message: Message;
  room: string;
}

/** Every word must appear (any order, any case). Newest first. Covers every
 *  channel and your DMs, replies included: everything this computer has. */
export function search(view: WorkspaceView, me: string, query: string, limit = 100): Hit[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const names = new Map([...view.profiles.values()].map((p) => [p.pubkey, p.name.toLowerCase()]));
  const live = new Set(view.channels.filter((c) => !c.archived).map((c) => c.id));
  const hits: Hit[] = [];
  const consider = (m: Message, room: string) => {
    if (m.deleted) return;
    const hay = `${m.text.toLowerCase()} ${names.get(m.author) ?? ""}`;
    if (words.every((w) => hay.includes(w))) hits.push({ message: m, room });
  };
  for (const [room, list] of view.rooms) {
    if (!live.has(room) && !(isDm(room) && room.split(":").includes(me))) continue;
    for (const m of list) {
      consider(m, room);
      for (const r of m.replies) consider(r, room);
    }
  }
  return hits.sort((a, b) => b.message.at - a.message.at).slice(0, limit);
}
