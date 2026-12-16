import type { WorkspaceView } from "./state";

// Links to one message. "Copy link" gives the web form, which works pasted
// anywhere: https://forme.md/open/atrium/message/<workspace>/<id>?room=<room>
// hands off to atrium://message/<workspace>/<id>?room=<room>. Only ids travel,
// never text. Inside Atrium either form jumps straight to the message.

export interface MessageLink {
  workspace: string;
  room: string;
  id: string;
}

const LINK = /^(?:atrium:\/\/message\/|https:\/\/forme\.md\/open\/atrium\/message\/)([A-Za-z0-9-]{1,64})\/([0-9a-f]{64})\?room=([^\s&#]{1,300})$/;

export function messageLink(l: MessageLink): string {
  return `https://forme.md/open/atrium/message/${l.workspace}/${l.id}?room=${encodeURIComponent(l.room)}`;
}

export function parseMessageLink(url: string): MessageLink | null {
  const m = LINK.exec(url.trim());
  if (!m) return null;
  let room: string;
  try {
    room = decodeURIComponent(m[3]);
  } catch {
    return null;
  }
  if (!/^([a-z0-9-]{1,40}|dm:[0-9a-f]{64}:[0-9a-f]{64})$/.test(room)) return null;
  return { workspace: m[1], id: m[2], room };
}

/** The top-level message a reply belongs to, if `id` is a reply. */
export function threadOf(view: WorkspaceView, room: string, id: string): string | undefined {
  for (const m of view.rooms.get(room) ?? []) if (m.replies.some((r) => r.id === id)) return m.id;
  return undefined;
}
