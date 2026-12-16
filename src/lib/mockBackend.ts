import type { Backend } from "../ipc";
import type { AppConfig } from "../types";
import type { LocusBoard } from "./formeLinks";
import { newSecret } from "./events.js";
import { isHistoryFile } from "./folder.js";

// The browser build's stand-in for the native side. Everything lives in this
// tab's localStorage: the device key, the config, the "shared folder" and the
// cache. Two browser profiles act as two people; the dev relay
// (`npm run dev:relay`) connects them.

const P = "atrium-mock:";
const get = (k: string) => localStorage.getItem(P + k);
const set = (k: string, v: string) => localStorage.setItem(P + k, v);

function fileKey(folder: string, path: string) {
  return `file:${folder}\u0000${path}`;
}

export function mockBackend(): Backend {
  const listeners = new Map<string, Set<(p: string) => void>>();
  return {
    native: false,
    async deviceSecret() {
      let s = get("secret");
      if (!s) set("secret", (s = newSecret()));
      return s;
    },
    async loadConfig() {
      const raw = get("config");
      return raw ? (JSON.parse(raw) as AppConfig) : { workspaces: [], current: null };
    },
    async saveConfig(config) {
      set("config", JSON.stringify(config));
    },
    async pickFolder() {
      return "/Shared/Team chat";
    },
    async readHistory(folder) {
      const out: { path: string; text: string }[] = [];
      const prefix = P + fileKey(folder, "");
      for (let i = 0; i < localStorage.length; i += 1) {
        const k = localStorage.key(i)!;
        if (!k.startsWith(prefix)) continue;
        const path = k.slice(prefix.length);
        if (isHistoryFile(path)) out.push({ path, text: localStorage.getItem(k) ?? "" });
      }
      return out;
    },
    async readFiles(folder, paths) {
      return paths.map((path) => ({ path, text: get(fileKey(folder, path)) ?? "" }));
    },
    async appendLines(folder, path, lines) {
      if (!isHistoryFile(path)) throw new Error(`Not a history file: ${path}`);
      set(fileKey(folder, path), (get(fileKey(folder, path)) ?? "") + lines.map((l) => `${l}\n`).join(""));
    },
    async readText(folder, path) {
      return get(fileKey(folder, path));
    },
    async writeText(folder, path, text) {
      set(fileKey(folder, path), text);
    },
    async readCache(workspace) {
      return get(`cache:${workspace}`) ?? "";
    },
    async appendCache(workspace, lines) {
      set(`cache:${workspace}`, (get(`cache:${workspace}`) ?? "") + lines.map((l) => `${l}\n`).join(""));
    },
    async watchFolder() {},
    async saveFile(workspace, folder, path, bytes) {
      let bin = "";
      for (const b of bytes) bin += String.fromCharCode(b);
      set(folder ? fileKey(folder, path) : `cachefile:${workspace}:${path}`, btoa(bin));
    },
    async loadFile(workspace, folder, path) {
      const v = get(folder ? fileKey(folder, path) : `cachefile:${workspace}:${path}`);
      if (!v) return null;
      const bin = atob(v);
      return Uint8Array.from(bin, (c) => c.charCodeAt(0));
    },
    async notify(title, body) {
      // Recorded for the e2e tests; the browser build doesn't pop anything up.
      const list = JSON.parse(get("notified") ?? "[]") as string[];
      list.push(`${title}: ${body}`);
      set("notified", JSON.stringify(list));
    },
    async revealFolder() {},
    async openFile(_w, _f, path, reveal) {
      // Recorded for the e2e tests.
      set("opened", JSON.stringify([...(JSON.parse(get("opened") ?? "[]") as string[]), `${reveal ? "reveal" : "open"}:${path}`]));
    },
    async openLink(url) {
      // Recorded for the e2e tests.
      set("opened", JSON.stringify([...(JSON.parse(get("opened") ?? "[]") as string[]), url]));
    },
    async takeLink() {
      return null;
    },
    // Forme pairing: the e2e tests play Limn by writing these keys.
    async pairingCard(app) {
      return get(`forme:apps/${app}.json`);
    },
    // Locus board previews: the e2e tests write "locus:<id>" (and "locus:<id>/<folder>").
    async locusBoard(id, folder) {
      const text = get(`locus:${id}${folder ? `/${folder}` : ""}`);
      return text ? (JSON.parse(text) as LocusBoard) : null;
    },
    async writePairingCard(text) {
      set("forme:apps/atrium.json", text);
    },
    async pairingNotes() {
      const names = JSON.parse(get("forme:notes") ?? "[]") as string[];
      return names.map((name) => ({ name, text: get(`forme:note:${name}`) ?? "" }));
    },
    async pairingNoteDone(name) {
      set("forme:notes", JSON.stringify((JSON.parse(get("forme:notes") ?? "[]") as string[]).filter((n) => n !== name)));
      localStorage.removeItem(`${P}forme:note:${name}`);
    },
    on(event, handler) {
      const set = listeners.get(event) ?? new Set();
      listeners.set(event, set);
      set.add(handler);
      return () => set.delete(handler);
    }
  };
}
