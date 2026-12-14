import type { Backend } from "../ipc";
import type { AtriumEvent } from "./events";
import { parseLines } from "./events.js";
import { folderPath } from "./folder.js";

/** When a shared folder is added later, write this device's own channel
 *  history into it (skipping anything already there). Returns lines written. */
export async function backfillFolder(backend: Backend, folder: string, events: Iterable<AtriumEvent>, me: string): Promise<number> {
  const byPath = new Map<string, AtriumEvent[]>();
  for (const e of events) {
    if (e.pubkey !== me) continue;
    const path = folderPath(e);
    if (!path) continue;
    const list = byPath.get(path) ?? [];
    list.push(e);
    byPath.set(path, list);
  }
  if (byPath.size === 0) return 0;
  const existing = await backend.readFiles(folder, [...byPath.keys()]);
  const have = new Set(existing.flatMap((f) => parseLines(f.text).map((e) => e.id)));
  let written = 0;
  for (const [path, list] of byPath) {
    const lines = list.filter((e) => !have.has(e.id)).sort((a, b) => a.at - b.at).map((e) => JSON.stringify(e));
    if (lines.length === 0) continue;
    await backend.appendLines(folder, path, lines);
    written += lines.length;
  }
  return written;
}
