import type { Backend } from "../ipc";
import type { Session } from "./session";
import { buildPages, pageWriter } from "./pages.js";

// Keeps the readable pages (pages.ts) up to date when this computer is the
// one that writes them: a few seconds after things settle, it writes only
// the pages whose text changed since it last wrote them.

const WAIT_MS = 4000;

function hashText(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i += 1) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36) + s.length.toString(36);
}

export function startPages(backend: Backend, session: Session, folder: string): () => void {
  const key = `atrium:pages:${session.config.id}:${folder}`;
  let written: Record<string, string> = {};
  try {
    written = JSON.parse(localStorage.getItem(key) ?? "{}") as Record<string, string>;
  } catch {
    // start over
  }
  let timer: ReturnType<typeof setTimeout> | null = null;
  let busy = false;
  let again = false;

  const run = async () => {
    timer = null;
    if (busy) {
      again = true;
      return;
    }
    if (pageWriter(session.view, session.events.values()) !== session.me) return;
    busy = true;
    try {
      for (const page of buildPages(session.view, session.config.name)) {
        const h = hashText(page.text);
        if (written[page.path] === h) continue;
        await backend.writeText(folder, page.path, page.text);
        written[page.path] = h;
      }
      localStorage.setItem(key, JSON.stringify(written));
    } catch (e) {
      console.warn("Couldn't write the readable pages", e);
    } finally {
      busy = false;
      if (again) {
        again = false;
        schedule();
      }
    }
  };
  const schedule = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void run(), WAIT_MS);
  };
  const stop = session.subscribe(schedule);
  schedule();
  return () => {
    stop();
    if (timer) clearTimeout(timer);
  };
}
