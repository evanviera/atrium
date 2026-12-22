import { useEffect, useRef, useState } from "react";
import type { Backend } from "../ipc";
import type { WorkspaceConfig } from "../types";
import type { WorkspaceState } from "./useWorkspace";
import { WORKSPACE_ROOM } from "../lib/events.js";
import { parseLimnCard } from "../lib/formeLinks.js";
import type { CernoNote } from "../lib/cerno";
import type { LimnVault } from "../lib/pairing";
import { cernoNotice, decideCernoNote, parseCernoApp, parseCernoNote } from "../lib/cerno.js";
import { atriumCardText, decideNote, limnNotice, parseLimnApp, parseNote } from "../lib/pairing.js";

/** How often to look for the other apps' cards and new notes. */
const EVERY_MS = 3000;

/**
 * Forme pairing for the open workspace (see src/lib/pairing.ts):
 * - keeps Atrium's card up to date, so Limn's Settings can list channels;
 * - reads Limn's card: where its vaults are (for card previews) and who you
 *   are in each linked vault, which it tells the team once (a profile tag);
 * - posts the notes Limn and Cerno leave, as you (src/lib/cerno.ts).
 * Returns the Limn vault folders on this computer.
 */
export function usePairing(backend: Backend, ws: WorkspaceState, config: WorkspaceConfig, workspaces: WorkspaceConfig[]): string[] {
  const [vaults, setVaults] = useState<LimnVault[]>([]);
  const wsRef = useRef(ws);
  wsRef.current = ws;
  const listRef = useRef(workspaces);
  listRef.current = workspaces;
  const lastCard = useRef("");
  const told = useRef(new Set<string>());
  const handled = useRef(new Set<string>());

  useEffect(() => {
    let busy = false;
    let stopped = false;
    const tick = async () => {
      const w = wsRef.current;
      if (busy || stopped || w.loading || !w.session) return;
      busy = true;
      try {
        await writeCard(w);
        const found = parseLimnApp(await backend.pairingCard("limn"));
        if (found) setVaults((old) => (JSON.stringify(old) === JSON.stringify(found) ? old : found));
        await tellWhoIAm(w, found ?? []);
        await postNotes(w, found);
      } catch (e) {
        console.warn("Forme pairing", e);
      } finally {
        busy = false;
      }
    };

    const writeCard = async (w: WorkspaceState) => {
      const known = listRef.current.filter((x) => x.key).map((x) => ({ id: x.id, name: x.name }));
      const channels = w.view.channels.filter((c) => !c.archived).map((c) => ({ id: c.id, name: c.name }));
      // Only an email the relay vouched for (view.emails), never a typed one.
      const email = w.view.emails.get(w.me);
      const sig = JSON.stringify([known, config.id, channels, email]);
      if (sig === lastCard.current) return;
      const text = atriumCardText(await backend.pairingCard("atrium"), known, { id: config.id, name: config.name, channels, ...(email ? { email } : {}) });
      await backend.writePairingCard(text);
      lastCard.current = sig;
    };

    // "In this vault I'm Maya": said once per vault, from your own computer,
    // so every teammate's Atrium can tag the right person.
    const tellWhoIAm = async (w: WorkspaceState, found: LimnVault[]) => {
      const name = w.view.profiles.get(w.me)?.name;
      if (!name) return;
      const tags: string[][] = [];
      for (const v of found) {
        if (!v.me || v.atrium?.workspace !== config.id) continue;
        const key = `${v.id}:${v.me.id}`;
        if (w.view.limn.get(key) === w.me || told.current.has(key)) continue;
        told.current.add(key);
        tags.push(["limn", v.id, v.me.id]);
      }
      // Same name; earlier profile events keep counting for sign-in and other links.
      if (tags.length) await w.publish({ kind: "profile", room: WORKSPACE_ROOM, content: name, tags });
    };

    const postNotes = async (w: WorkspaceState, found: LimnVault[] | null) => {
      const notes = await backend.pairingNotes();
      const known = listRef.current.filter((x) => x.key).map((x) => x.id);
      for (const { name, text } of notes) {
        if (handled.current.has(name)) continue;
        const review = parseCernoNote(text);
        if (review) {
          if (await postReview(w, review, known)) await done(name);
          continue;
        }
        const note = parseNote(text);
        const decision = note ? decideNote(note, found, config.id, known, w.view, Date.now()) : ({ act: "drop", why: "unreadable" } as const);
        if (decision.act === "wait") continue;
        if (decision.act === "drop") console.warn("Forme pairing: dropped a note:", decision.why);
        if (decision.act === "post" && note) {
          // Atrium writes the text from the card file itself, never from the note's words alone.
          const card = parseLimnCard((await backend.readText(decision.vault.path, `cards/${note.card}.md`)) ?? "");
          if (card) await w.publish(limnNotice(note, card.title, w.view));
          else console.warn("Forme pairing: dropped a Limn note, its card file isn't readable", note.card);
        }
        await done(name);
      }
    };

    const done = async (name: string) => {
      handled.current.add(name);
      await backend.pairingNoteDone(name);
    };

    /** Post a Cerno note; false if it should wait for its workspace. */
    const postReview = async (w: WorkspaceState, note: CernoNote, known: string[]) => {
      const decision = decideCernoNote(note, parseCernoApp(await backend.pairingCard("cerno")), config.id, known, w.view, Date.now());
      if (decision.act === "wait") return false;
      if (decision.act === "drop") {
        console.warn("Forme pairing: dropped a Cerno note:", decision.why);
        return true;
      }
      // The version's name comes from the review folder, never from the note.
      const item = note.media ? await backend.cernoItem(note.project, note.media) : null;
      if (item || note.event === "share") await w.publish(cernoNotice(note, item));
      else console.warn("Forme pairing: dropped a Cerno note, its version isn't readable", note.media);
      return true;
    };

    void tick();
    const timer = setInterval(() => void tick(), EVERY_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [backend, config.id, config.name]);

  return vaults.map((v) => v.path);
}
