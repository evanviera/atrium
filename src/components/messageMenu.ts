import type { Message } from "../lib/state";
import { REACTIONS } from "../lib/state.js";
import { laterTimes } from "../lib/personal.js";
import type { MenuItem } from "./ContextMenu";

export interface MessageMenuActions {
  me: string;
  reply?(): void;
  react(emoji: string): void;
  saved: boolean;
  toggleSaved(): void;
  remindAt: number | null;
  remind(at: number | null): void;
  markUnread(): void;
  copyLink(): void;
  edit?(): void;
  del?(): void;
}

/** The right-click menu for a message. */
export function messageMenu(m: Message, a: MessageMenuActions): MenuItem[] {
  const items: MenuItem[] = [];
  if (a.reply) items.push({ label: "Reply in thread", icon: "reply", onPick: a.reply });
  items.push({ label: "React", icon: "smile", items: REACTIONS.map((e) => ({ label: e, onPick: () => a.react(e) })) });
  items.push({ label: a.saved ? "Remove from saved" : "Save for later", icon: "bookmark", onPick: a.toggleSaved, divider: true });
  items.push({
    label: a.remindAt ? "Reminder set" : "Remind me",
    icon: "clock",
    items: [...laterTimes().map((t) => ({ label: t.label, onPick: () => a.remind(t.at) })), ...(a.remindAt ? [{ label: "Don't remind me", onPick: () => a.remind(null), divider: true }] : [])]
  });
  if (m.author !== a.me) items.push({ label: "Mark unread from here", icon: "inbox", onPick: a.markUnread });
  items.push({ label: "Copy link", icon: "link", onPick: a.copyLink, divider: true });
  if (m.text) items.push({ label: "Copy text", icon: "copy", onPick: () => void navigator.clipboard?.writeText(m.text) });
  if (a.edit) items.push({ label: "Edit", icon: "edit", onPick: a.edit, divider: true });
  if (a.del) items.push({ label: "Delete…", icon: "trash", onPick: a.del, danger: true, divider: !a.edit });
  return items;
}
