import { bytesToHex, randomBytes } from "@noble/hashes/utils.js";
import type { Backend } from "../ipc";
import type { WorkspaceConfig } from "../types";
import type { AtriumEvent, Draft } from "./events";
import { dmPeer, isDm, parseLines, publicKeyOf, signEvent, tag, WORKSPACE_ROOM } from "./events.js";
import type { Envelope } from "./envelope";
import { dmKey, newWorkspaceKey, open, relayRoom, seal, signHello } from "./envelope.js";
import type { KeyGrant } from "./keys";
import { keyDraft, latestKeyEvent, openGrant } from "./keys.js";
import { relayKeyOf } from "./account.js";
import { startPages } from "./pagesSync.js";
import { cleanWorkspaceName, keyTag } from "./members.js";
import { AGENTS_MD, folderPath, FORMAT_VERSION, isHistoryFile, manifestText, parseManifest } from "./folder.js";
import type { WorkspaceView } from "./state";
import { buildView, personOf } from "./state.js";

// One open workspace: its events, the relay connection and the folder.
//
// - Your own events are signed here, saved to your file in the shared folder
//   (channels) and to this device's cache, then sealed and sent to the relay.
// - Events from the relay are opened, checked and kept in the cache, so the
//   app works before the folder has synced (or without a folder at all).
// - Changes to teammates' files in the folder are read as they sync in.

/** How often to ping the relay, and how long to wait for its answer. */
const PING_MS = 45_000;
const PONG_MS = 10_000;
const CONNECT_MS = 20_000;

export type RelayStatus = "connecting" | "live" | "offline";

export interface Arrival {
  events: AtriumEvent[];
  /** True for events that came in live from the relay, not from loading history. */
  live: boolean;
}

type Listener = (arrival: Arrival | null) => void;

export class Session {
  readonly me: string;
  readonly events = new Map<string, AtriumEvent>();
  view: WorkspaceView = buildView([]);
  status: RelayStatus = "connecting";
  /** Devices connected to the relay right now; empty on a relay that doesn't say. */
  here: ReadonlySet<string> = new Set();
  private listeners = new Set<Listener>();
  private socket: WebSocket | null = null;
  /** Your events the relay hasn't confirmed yet: event id -> envelopes still out. */
  readonly pending = new Map<string, number>();
  private envEvent = new Map<string, string>();
  private retry = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private stopped = false;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private pongTimer: ReturnType<typeof setTimeout> | null = null;
  private ready = false;
  private stopWatch: (() => void) | null = null;
  private stopPages: (() => void) | null = null;
  /** The account service's key on this relay: checks who signed in as whom. */
  relayKey: string | null = null;

  constructor(
    private backend: Backend,
    public config: WorkspaceConfig,
    private secret: string,
    private saveSeq: (seq: number) => void,
    private saveLinkTokens: (tokens: string[]) => void = () => {},
    /** A new workspace key arrived for this computer: move to it. */
    private onNewKey: (grant: KeyGrant) => void = () => {}
  ) {
    this.me = publicKeyOf(secret);
  }

  /** The person this device belongs to (itself, until it's linked to someone). */
  get person(): string {
    return personOf(this.view, this.me);
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(arrival: Arrival | null) {
    for (const fn of this.listeners) fn(arrival);
  }

  /** Add events we haven't seen; returns the new ones. */
  private add(events: AtriumEvent[], live: boolean): AtriumEvent[] {
    const fresh = events.filter((e) => !this.events.has(e.id));
    if (fresh.length === 0) return fresh;
    for (const e of fresh) this.events.set(e.id, e);
    this.view = buildView(this.events.values(), this.config.owner ?? null, this.relayKey);
    this.emit({ events: fresh, live });
    this.confirmLinks(fresh);
    if (fresh.some((e) => e.kind === "key" || e.kind === "member")) this.checkKey();
    return fresh;
  }

  private keyTimer: ReturnType<typeof setTimeout> | null = null;

  /** Has the workspace key changed past ours, with a grant for this computer? */
  private checkKey() {
    const e = latestKeyEvent(this.events.values(), this.view.members, this.view.personOf);
    if (!e || this.keyTimer) return;
    const grant = openGrant(e, this.secret, this.me);
    if (!grant || grant.epoch <= (this.config.epoch ?? 0)) return;
    // Our own change: give the old room a moment to take it before we move.
    this.keyTimer = setTimeout(() => !this.stopped && this.onNewKey(grant), e.pubkey === this.me ? 1500 : 0);
  }

  /** Signed events that came another way (lib/starter.ts): keep those we haven't seen. */
  async absorb(events: AtriumEvent[]): Promise<void> {
    if (this.stopped) return;
    const fresh = this.add(events, false);
    if (fresh.length) await this.backend.appendCache(this.config.id, fresh.map((e) => JSON.stringify(e)));
  }

  /** The latest key change, if it's past ours and not sealed for this computer. */
  missedKey(): number | null {
    const e = latestKeyEvent(this.events.values(), this.view.members, this.view.personOf);
    const epoch = e ? keyTag(e) ?? 0 : 0;
    return e && epoch > (this.config.epoch ?? 0) && !openGrant(e, this.secret, this.me) ? epoch : null;
  }

  /** Make a new workspace key and seal it for every computer still in the
   *  workspace. Everyone (this computer too) moves to it when it arrives. */
  async changeKey(): Promise<void> {
    const { members } = this.view;
    const devices = new Set<string>();
    for (const [person, list] of this.view.devices) {
      if (members.removed.has(person)) continue;
      for (const d of list) if (!members.unlinked.has(d)) devices.add(d);
    }
    devices.add(this.me);
    const latest = latestKeyEvent(this.events.values(), members, this.view.personOf);
    const epoch = Math.max(this.config.epoch ?? 0, latest ? Number(tag(latest, "epoch")) : 0) + 1;
    await this.publish(keyDraft(this.secret, newWorkspaceKey(), epoch, devices));
  }

  /** Admin and membership changes. Removing someone or unlinking a computer
   *  also changes the key, so they can't read anything new. */
  async member(tags: string[][]): Promise<void> {
    await this.publish({ kind: "member", room: WORKSPACE_ROOM, content: "", tags });
    if (tags.some((t) => t[0] === "remove" || t[0] === "unlink")) await this.changeKey();
  }

  /** What the workspace is called now: the latest rename, or the name it was made with. */
  get name(): string {
    return this.view.members.name ?? this.config.name;
  }

  /** Rename the workspace for everyone in it (admins). The shared folder keeps its own name. */
  async rename(name: string): Promise<void> {
    const next = cleanWorkspaceName(name);
    if (!next || next === this.name) return;
    await this.member([["name", next]]);
    const { folder, id } = this.config;
    if (!folder) return;
    try {
      const m = parseManifest(await this.backend.readText(folder, "atrium.json"));
      if (m?.id === id) await this.backend.writeText(folder, "atrium.json", manifestText({ id, name: next, relay: m.relay }));
    } catch (e) {
      console.warn("Couldn't update the name in the shared folder", e);
    }
  }

  async start(): Promise<void> {
    const { backend, config } = this;
    void relayKeyOf(config.relay).then((k) => {
      if (!k || k === this.relayKey || this.stopped) return;
      this.relayKey = k;
      this.view = buildView(this.events.values(), this.config.owner ?? null, k);
      this.emit(null);
    });
    const loaded: AtriumEvent[] = parseLines(await backend.readCache(config.id));
    if (config.folder) {
      await this.updateFolderFormat(config.folder);
      for (const f of await backend.readHistory(config.folder)) loaded.push(...parseLines(f.text));
      this.stopWatch = backend.on("folder-changed", (payload) => void this.onFolderChanged(payload));
      await backend.watchFolder(config.folder);
      this.stopPages = startPages(backend, this, config.folder);
    }
    this.add(loaded, false);
    this.emit(null);
    this.checkKey();
    this.connect();
  }

  /** A folder written by an older Atrium: move this computer's record into
   *  atrium-data/ and write the current AGENTS.md. */
  private async updateFolderFormat(folder: string) {
    try {
      await this.backend.migrateFolder(folder);
    } catch (e) {
      console.warn("Couldn't move this computer's history into atrium-data/", e);
    }
    try {
      const m = parseManifest(await this.backend.readText(folder, "atrium.json"));
      if (!m || m.id !== this.config.id || (m.format ?? 0) >= FORMAT_VERSION) return;
      await this.backend.writeText(folder, "AGENTS.md", AGENTS_MD);
      await this.backend.writeText(folder, "atrium.json", manifestText({ id: m.id, name: m.name, relay: m.relay }));
    } catch (e) {
      console.warn("Couldn't update the folder's AGENTS.md", e);
    }
  }

  private async onFolderChanged(payload: string) {
    const folder = this.config.folder;
    if (!folder || this.stopped) return;
    let paths: string[] = [];
    try {
      paths = (JSON.parse(payload) as string[]).filter(isHistoryFile);
    } catch {
      return;
    }
    if (paths.length === 0) return;
    const files = await this.backend.readFiles(folder, paths);
    this.add(files.flatMap((f) => parseLines(f.text)), false);
  }

  /** A computer that used one of this device's link codes asks to join us:
   *  confirm it, once, so it becomes the same person. */
  private confirmLinks(fresh: AtriumEvent[]) {
    for (const e of fresh) {
      if (e.kind !== "link" || e.room !== WORKSPACE_ROOM) continue;
      const token = tag(e, "t");
      if (!token || tag(e, "as") !== this.person || !(this.config.linkTokens ?? []).includes(token)) continue;
      this.config.linkTokens = (this.config.linkTokens ?? []).filter((t) => t !== token);
      this.saveLinkTokens(this.config.linkTokens);
      void this.publish({ kind: "link", room: WORKSPACE_ROOM, content: "", tags: [["add", e.pubkey]] });
    }
  }

  /** A one-time code for linking another computer to this person. */
  newLinkToken(): string {
    const token = bytesToHex(randomBytes(12));
    this.config.linkTokens = [...(this.config.linkTokens ?? []).slice(-4), token];
    this.saveLinkTokens(this.config.linkTokens);
    return token;
  }

  /** Sign and send something. Returns the event. */
  async publish(draft: Draft): Promise<AtriumEvent> {
    const event = signEvent(draft, this.secret);
    this.add([event], false);
    const line = JSON.stringify(event);
    const path = folderPath(event);
    await this.backend.appendCache(this.config.id, [line]);
    if (path && this.config.folder) {
      try {
        await this.backend.appendLines(this.config.folder, path, [line]);
      } catch (e) {
        console.warn("Couldn't write to the shared folder", e);
      }
    }
    this.send(event);
    return event;
  }

  /** Seal an event and hand it to the relay. Until the relay confirms it, it
   *  stays in `pending` and goes again on the next connection. */
  private send(event: AtriumEvent) {
    const envs = this.sealFor(event);
    if (!envs.length) return;
    this.pending.set(event.id, envs.length);
    for (const env of envs) this.envEvent.set(env.id, event.id);
    this.emit(null);
    if (!this.socket || !this.ready || this.socket.readyState !== WebSocket.OPEN) return;
    for (const env of envs) this.socket.send(JSON.stringify({ t: "pub", env }));
  }

  /** Connected again: send what the relay never confirmed. Sealed afresh,
   *  since the relay refuses an envelope more than 10 minutes old; anyone who
   *  got the first copy skips the second (same event). */
  private sendPending() {
    this.envEvent.clear();
    for (const id of [...this.pending.keys()]) {
      const event = this.events.get(id);
      if (event) this.send(event);
    }
  }

  /** Channel events: one envelope for everyone. DMs: one per device of the
   *  other person, and one per other device of yours. */
  private sealFor(event: AtriumEvent): Envelope[] {
    const room = relayRoom(this.config.key);
    if (!isDm(event.room)) return [seal(event, this.config.key, room, this.secret)];
    const peer = dmPeer(event.room, this.person);
    const targets = new Set([...(this.view.devices.get(peer) ?? [peer]), ...(this.view.devices.get(this.person) ?? [])]);
    targets.delete(this.me);
    return [...targets].map((to) => seal(event, dmKey(this.secret, to), room, this.secret, to));
  }

  private openEnvelope(env: Envelope): AtriumEvent | null {
    if (env.to) {
      const other = env.from === this.me ? env.to : env.from;
      if (env.to !== this.me && env.from !== this.me) return null;
      const event = open(env, dmKey(this.secret, other));
      // The view checks the author is one of the room's two people (links may still be arriving).
      return event && isDm(event.room) ? event : null;
    }
    const event = open(env, this.config.key);
    return event && !isDm(event.room) ? event : null;
  }

  private setStatus(s: RelayStatus) {
    if (this.status === s) return;
    this.status = s;
    this.emit(null);
  }

  private connect() {
    if (this.stopped) return;
    const room = relayRoom(this.config.key);
    let ws: WebSocket;
    try {
      ws = new WebSocket(`${this.config.relay.replace(/\/$/, "")}/room/${room}`);
    } catch {
      this.scheduleReconnect();
      return;
    }
    this.socket = ws;
    this.ready = false;
    this.setStatus("connecting");
    ws.onopen = () => ws.send(JSON.stringify(signHello(room, this.secret, this.me, this.config.relaySeq)));
    ws.onmessage = (m) => {
      // Still catching up: each message shows the relay is there.
      if (!this.ready) this.expectAnswer(ws);
      this.onRelayMessage(String(m.data));
    };
    // A connection that opens, or tries to, and then says nothing is as good as none.
    this.expectAnswer(ws, CONNECT_MS);
    ws.onclose = () => {
      if (this.socket !== ws) return;
      this.socket = null;
      this.ready = false;
      this.stopPings();
      this.here = new Set();
      this.setStatus("offline");
      this.scheduleReconnect();
    };
    ws.onerror = () => ws.close();
  }

  private scheduleReconnect() {
    if (this.stopped || this.retryTimer) return;
    const delay = Math.min(30_000, 1000 * 2 ** this.retry) * (0.75 + Math.random() * 0.5);
    this.retry = Math.min(this.retry + 1, 5);
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      this.connect();
    }, delay);
  }

  /** The relay says who's here, so it answers pings too. */
  private startPings() {
    if (this.pingTimer) return;
    this.pingTimer = setInterval(() => this.ping(), PING_MS);
    this.ping();
  }

  private stopPings() {
    if (this.pingTimer) clearInterval(this.pingTimer);
    if (this.pongTimer) clearTimeout(this.pongTimer);
    this.pingTimer = this.pongTimer = null;
  }

  /** No answer means the connection died without closing (a computer that slept): start a new one. */
  private ping() {
    const ws = this.socket;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    if (!this.pongTimer) this.expectAnswer(ws);
    ws.send(JSON.stringify({ t: "ping" }));
  }

  private expectAnswer(ws: WebSocket, ms = PONG_MS) {
    if (this.pongTimer) clearTimeout(this.pongTimer);
    this.pongTimer = setTimeout(() => {
      this.pongTimer = null;
      if (this.socket === ws) this.drop(ws);
    }, ms);
  }

  /** Give up on a socket without waiting for its close to go through. */
  private drop(ws: WebSocket) {
    ws.onclose = ws.onmessage = ws.onerror = null;
    ws.close();
    this.socket = null;
    this.ready = false;
    this.stopPings();
    this.here = new Set();
    this.setStatus("offline");
    this.scheduleReconnect();
  }

  /** Try the relay now (after waking from sleep, or from the status menu). */
  reconnect() {
    if (this.status === "live") {
      // Back at the window: check the connection, and who's still around.
      if (!this.pingTimer) return;
      this.ping();
      this.socket?.send(JSON.stringify({ t: "who" }));
      return;
    }
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    this.retry = 0;
    this.socket?.close();
    this.connect();
  }

  private seenSeq(seq: unknown) {
    if (typeof seq === "number" && seq > this.config.relaySeq) {
      this.config.relaySeq = seq;
      this.saveSeq(seq);
    }
  }

  private onRelayMessage(data: string) {
    let msg: { t: string; seq?: number; env?: Envelope; msg?: string; id?: string; who?: unknown };
    try {
      msg = JSON.parse(data);
    } catch {
      return;
    }
    if (msg.t === "ready") {
      this.ready = true;
      if (!this.pingTimer) this.answered();
      this.retry = 0;
      this.seenSeq(msg.seq);
      this.setStatus("live");
      this.sendPending();
    } else if (msg.t === "env" && msg.env) {
      this.seenSeq(msg.seq);
      const event = this.openEnvelope(msg.env);
      if (!event) return;
      const fresh = this.add([event], this.ready);
      if (fresh.length) void this.backend.appendCache(this.config.id, fresh.map((e) => JSON.stringify(e)));
    } else if (msg.t === "ok") {
      this.seenSeq(msg.seq);
      this.confirmed(msg.id);
    } else if (msg.t === "here" && Array.isArray(msg.who)) {
      this.here = new Set(msg.who.filter((k) => typeof k === "string"));
      this.startPings();
      this.emit(null);
    } else if (msg.t === "pong") {
      this.answered();
    }
  }

  private answered() {
    if (this.pongTimer) clearTimeout(this.pongTimer);
    this.pongTimer = null;
  }

  /** The relay took one of our envelopes. */
  private confirmed(envId: string | undefined) {
    const ev = envId ? this.envEvent.get(envId) : undefined;
    if (!envId || !ev) return;
    this.envEvent.delete(envId);
    const left = (this.pending.get(ev) ?? 1) - 1;
    if (left > 0) this.pending.set(ev, left);
    else this.pending.delete(ev);
    this.emit(null);
  }

  stop() {
    this.stopped = true;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    if (this.keyTimer) clearTimeout(this.keyTimer);
    this.stopPings();
    this.stopWatch?.();
    this.stopPages?.();
    this.socket?.close();
    this.listeners.clear();
  }
}
