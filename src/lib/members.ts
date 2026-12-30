import type { AtriumEvent } from "./events";
import { tag, WORKSPACE_ROOM } from "./events.js";

// Who runs a workspace and who has left it. Pure, like state.ts: every copy
// of the history gives the same answer.
//
// - The owner made the workspace. Invites carry it; for a 0.1 workspace it's
//   the person behind the earliest workspace event, pinned per device.
// - The owner makes admins: ["admin", person, "1" | "0"].
// - Admins (and the owner) remove people: ["remove", person], and add them
//   back: ["restore", person]. Nobody removes the owner.
// - Anyone can unlink one of their own computers; admins can unlink any:
//   ["unlink", device].
// - Admins name the workspace for everyone: ["name", name]. It's a tag here,
//   not a kind of its own, so an app too old to know it still keeps the event
//   and shows the name once it updates.
// Each event counts only if its author had the right at that moment.

const HEX64 = /^[0-9a-f]{64}$/;

export interface Members {
  owner: string | null;
  admins: Set<string>;
  /** Person -> when they were removed. Their later events are ignored. */
  removed: Map<string, number>;
  /** Device -> when it was unlinked. */
  unlinked: Map<string, number>;
  /** Emails an admin invited (["invite", email]; ["uninvite", email] takes it back). */
  invited: Set<string>;
  /** Invited email -> the public key its invite link's secret opens (["invite", email, key]). */
  inviteLocks: Map<string, string>;
  /** What an admin renamed the workspace to; null while it has the name it was made with. */
  name: string | null;
}

/** A workspace name as it's kept: one line, at most 40 characters. "" if there's nothing left. */
export function cleanWorkspaceName(name: string): string {
  return name.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, 40).trim();
}

/** The person behind the earliest workspace event: the owner of a 0.1 workspace. */
export function guessOwner(sorted: AtriumEvent[], personOf: Map<string, string>): string | null {
  const first = sorted.find((e) => e.room === WORKSPACE_ROOM && (e.kind === "profile" || e.kind === "channel"));
  return first ? personOf.get(first.pubkey) ?? first.pubkey : null;
}

export function resolveMembers(sorted: AtriumEvent[], personOf: Map<string, string>, owner: string | null): Members {
  const m: Members = { owner, admins: new Set(), removed: new Map(), unlinked: new Map(), invited: new Set(), inviteLocks: new Map(), name: null };
  const who = (d: string) => personOf.get(d) ?? d;
  for (const e of sorted) {
    if (e.kind !== "member" || e.room !== WORKSPACE_ROOM) continue;
    if (m.unlinked.has(e.pubkey)) continue;
    const by = who(e.pubkey);
    if (m.removed.has(by)) continue;
    const isOwner = by === owner;
    const isAdmin = isOwner || m.admins.has(by);
    for (const t of e.tags) {
      const target = t[1];
      if ((t[0] === "invite" || t[0] === "uninvite") && isAdmin && target && target.length <= 200) {
        const email = target.toLowerCase();
        if (t[0] === "invite") m.invited.add(email);
        else m.invited.delete(email);
        // The latest link is the one that counts.
        if (t[0] === "invite" && HEX64.test(t[2] ?? "")) m.inviteLocks.set(email, t[2]);
        else m.inviteLocks.delete(email);
        continue;
      }
      if (t[0] === "name" && isAdmin) {
        m.name = cleanWorkspaceName(target ?? "") || m.name;
        continue;
      }
      if (!target || !HEX64.test(target)) continue;
      if (t[0] === "admin" && isOwner && target !== owner) {
        if (t[2] === "1") m.admins.add(target);
        else m.admins.delete(target);
      } else if (t[0] === "remove" && isAdmin && target !== owner && target !== by) {
        m.removed.set(target, e.at);
        m.admins.delete(target);
      } else if (t[0] === "restore" && isAdmin) {
        m.removed.delete(target);
      } else if (t[0] === "unlink" && (isAdmin || who(target) === by) && target !== e.pubkey && !(who(target) === owner && !isOwner)) {
        m.unlinked.set(target, e.at);
      }
    }
  }
  return m;
}

export function isAdmin(m: Members, person: string): boolean {
  return person === m.owner || m.admins.has(person);
}

/** Does this event still count? Not if its author was removed (or its
 *  computer unlinked) before it was written. */
export function stillCounts(m: Members, e: AtriumEvent, person: string): boolean {
  const r = m.removed.get(person);
  if (r !== undefined && e.at > r) return false;
  const u = m.unlinked.get(e.pubkey);
  return u === undefined || e.at <= u;
}

/** Workspace key changes ("key" events) are made only by admins. */
export function keyTag(e: AtriumEvent): number | null {
  const n = Number(tag(e, "epoch"));
  return Number.isInteger(n) && n > 0 ? n : null;
}
