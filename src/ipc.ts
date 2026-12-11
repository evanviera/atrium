import type { AppConfig } from "./types";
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
  /** Watch a folder; "folder-changed" fires with changed history paths. */
  watchFolder(folder: string | null): Promise<void>;
  notify(title: string, body: string): Promise<void>;
  revealFolder(folder: string): Promise<void>;
  on(event: "folder-changed" | "menu", handler: (payload: string) => void): () => void;
}

const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

async function tauriBackend(): Promise<Backend> {
  const { invoke } = await import("@tauri-apps/api/core");
  const { listen } = await import("@tauri-apps/api/event");
  let notifyReady: Promise<boolean> | null = null;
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
    revealFolder: (folder) => invoke("reveal_folder", { folder }),
    async notify(title, body) {
      const n = await import("@tauri-apps/plugin-notification");
      notifyReady ??= (async () => (await n.isPermissionGranted()) || (await n.requestPermission()) === "granted")();
      if (await notifyReady) n.sendNotification({ title, body });
    },
    on(event, handler) {
      let stop: (() => void) | null = null;
      let dead = false;
      void listen<string>(event === "menu" ? "menu" : "folder:changed", (e) => handler(e.payload)).then((u) => (dead ? u() : (stop = u)));
      return () => {
        dead = true;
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
