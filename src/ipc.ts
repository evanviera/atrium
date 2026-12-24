import type { AppConfig } from "./types";
import type { ReviewItem } from "./lib/cerno";
import type { LocusBoard } from "./lib/formeLinks";
import { mockBackend } from "./lib/mockBackend.js";

/** Everything the UI needs from the native side. The browser build (used by
 *  `npm run dev:vite` and the e2e tests) swaps in a mock kept in localStorage. */
export interface Backend {
  native: boolean;
  /** This device's signing key, hex. Made on first launch. */
  deviceSecret(): Promise<string>;
  loadConfig(): Promise<AppConfig>;
  saveConfig(config: AppConfig): Promise<void>;
  pickFolder(): Promise<string | null>;
  /** Every history file in a workspace folder: path (relative) and text. */
  readHistory(folder: string): Promise<{ path: string; text: string }[]>;
  /** Read some files (relative paths); missing ones come back empty. */
  readFiles(folder: string, paths: string[]): Promise<{ path: string; text: string }[]>;
  /** Append lines to one of this device's files in the folder. */
  appendLines(folder: string, path: string, lines: string[]): Promise<void>;
  readText(folder: string, path: string): Promise<string | null>;
  writeText(folder: string, path: string, text: string): Promise<void>;
  /** Everything this device has received for a workspace (relay copies and DMs). */
  readCache(workspace: string): Promise<string>;
  appendCache(workspace: string, lines: string[]): Promise<void>;
  /** Save a file (an image) in the shared folder, or this device's cache without one. */
  saveFile(workspace: string, folder: string | null, path: string, bytes: Uint8Array): Promise<void>;
  /** Read a file from the shared folder (or the cache); null if it isn't here (yet). */
  loadFile(workspace: string, folder: string | null, path: string): Promise<Uint8Array | null>;
  /** Watch a folder; "folder-changed" fires with changed history paths. */
  watchFolder(folder: string | null): Promise<void>;
  /** A pop-up from the system. `link` is a message link: clicking the pop-up opens it (through "open-link"). */
  notify(title: string, body: string, link?: string): Promise<void>;
  revealFolder(folder: string): Promise<void>;
  /** Open a posted file in its app, or show it in Finder/Explorer (always, for anything that could run). */
  openFile(workspace: string, folder: string | null, path: string, reveal: boolean): Promise<void>;
  /** Open a link in the browser, or in the Forme app it belongs to (limn://). */
  openLink(url: string): Promise<void>;
  /** "open-link": an atrium:// link opened from outside while Atrium runs. */
  on(event: "folder-changed" | "menu" | "open-link", handler: (payload: string) => void): () => void;
  /** Drag a posted file out to another app (Finder, Locus...); false if it isn't on this computer. */
  dragOut(workspace: string, folder: string | null, path: string, icon: string): Promise<boolean>;
  /** Move this computer's history from an older folder layout into atrium-data/. */
  migrateFolder(folder: string): Promise<number>;
  /** The atrium:// link Atrium was started with, once. */
  takeLink(): Promise<string | null>;
  /** Forme pairing (src/lib/pairing.ts): another Forme app's card on this computer. */
  pairingCard(app: string): Promise<string | null>;
  /** A Locus board link's preview, if Locus has that board on this computer. */
  locusBoard(id: string, folder: string): Promise<LocusBoard | null>;
  /** A version named by a Cerno link, if Cerno has that review folder on this computer. */
  cernoItem(project: string, media: string): Promise<ReviewItem | null>;
  /** Write Atrium's own card. */
  writePairingCard(text: string): Promise<void>;
  /** Notes other Forme apps left for Atrium, oldest first. */
  pairingNotes(): Promise<{ name: string; text: string }[]>;
  /** Remove a note once it's posted (or not worth posting). */
  pairingNoteDone(name: string): Promise<void>;
}

const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

async function tauriBackend(): Promise<Backend> {
  const { invoke } = await import("@tauri-apps/api/core");
  const { listen } = await import("@tauri-apps/api/event");
  let notifyReady: Promise<boolean> | null = null;
  // Who hears "open-link": a pop-up's click reaches them the same way an atrium:// link does.
  const linkHandlers = new Set<(url: string) => void>();
  let clicks: Promise<unknown> | null = null;
  return {
    native: true,
    deviceSecret: () => invoke("device_secret"),
    loadConfig: () => invoke("load_config"),
    saveConfig: (config) => invoke("save_config", { config }),
    pickFolder: () => invoke("pick_folder"),
    readHistory: (folder) => invoke("read_history", { folder }),
    readFiles: (folder, paths) => invoke("read_files", { folder, paths }),
    appendLines: (folder, path, lines) => invoke("append_lines", { folder, path, lines }),
    readText: (folder, path) => invoke("read_text", { folder, path }),
    writeText: (folder, path, text) => invoke("write_text", { folder, path, text }),
    readCache: (workspace) => invoke("read_cache", { workspace }),
    appendCache: (workspace, lines) => invoke("append_cache", { workspace, lines }),
    watchFolder: (folder) => invoke("watch_folder", { folder }),
    saveFile: (workspace, folder, path, bytes) =>
      invoke("save_file", bytes, { headers: { "x-workspace": encodeURIComponent(workspace), "x-folder": encodeURIComponent(folder ?? ""), "x-path": encodeURIComponent(path) } }),
    async loadFile(workspace, folder, path) {
      const buf = await invoke<ArrayBuffer>("load_file", { workspace, folder, path });
      return buf.byteLength ? new Uint8Array(buf) : null;
    },
    revealFolder: (folder) => invoke("reveal_folder", { folder }),
    openFile: (workspace, folder, path, reveal) => invoke("open_file", { workspace, folder, path, reveal }),
    openLink: (url) => invoke("open_link", { url }),
    async notify(title, body, link) {
      const n = await import("@tauri-apps/plugin-notification");
      notifyReady ??= (async () => (await n.isPermissionGranted()) || (await n.requestPermission()) === "granted")();
      if (!(await notifyReady)) return;
      // Clicking a pop-up brings Atrium forward on the message it's about.
      clicks ??= n.onAction(async (a) => {
        const url = a.notification?.extra?.link;
        const { getCurrentWindow } = await import("@tauri-apps/api/window");
        const w = getCurrentWindow();
        await w.unminimize().catch(() => {});
        await w.show().catch(() => {});
        await w.setFocus().catch(() => {});
        if (typeof url === "string") for (const h of linkHandlers) h(url);
      });
      await clicks.catch(() => {});
      n.sendNotification({ title, body, extra: link ? { link } : undefined });
    },
    takeLink: () => invoke("take_link"),
    async dragOut(workspace, folder, path, icon) {
      const where = await invoke<string | null>("file_location", { workspace, folder, path });
      if (!where) return false;
      const { startDrag } = await import("@crabnebula/tauri-plugin-drag");
      await startDrag({ item: [where], icon, mode: "copy" });
      return true;
    },
    migrateFolder: (folder) => invoke("migrate_folder", { folder }),
    pairingCard: (app) => invoke("pairing_card", { app }),
    locusBoard: (id, folder) => invoke("locus_board", { id, folder }),
    cernoItem: (project, media) => invoke("cerno_item", { project, media }),
    writePairingCard: (text) => invoke("write_pairing_card", { text }),
    pairingNotes: async () => (await invoke<{ path: string; text: string }[]>("pairing_notes")).map((f) => ({ name: f.path, text: f.text })),
    pairingNoteDone: (name) => invoke("pairing_note_done", { name }),
    on(event, handler) {
      if (event === "open-link") linkHandlers.add(handler);
      let stop: (() => void) | null = null;
      let dead = false;
      void listen<string>(event === "folder-changed" ? "folder:changed" : event, (e) => handler(e.payload)).then((u) => (dead ? u() : (stop = u)));
      return () => {
        dead = true;
        linkHandlers.delete(handler);
        stop?.();
      };
    }
  };
}

let backend: Promise<Backend> | null = null;

export function getBackend(): Promise<Backend> {
  backend ??= isTauri ? tauriBackend() : Promise.resolve(mockBackend());
  return backend;
}
