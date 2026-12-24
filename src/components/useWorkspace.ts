import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Backend } from "../ipc";
import type { WorkspaceConfig } from "../types";
import type { AtriumEvent, Draft } from "../lib/events";
import { isDm, tag, tagsOf, viaOf } from "../lib/events.js";
import { viaText } from "../lib/cerno.js";
import type { RelayStatus } from "../lib/session";
import { Session } from "../lib/session.js";
import type { WorkspaceView } from "../lib/state";
import { buildView, displayName, findMessage, personOf } from "../lib/state.js";
import type { Prefs, ReadMarks, Saved } from "../lib/prefs";
import type { ImageRef } from "../lib/images";
import { fullImageUrl } from "../lib/images.js";
import type { FileRef } from "../lib/files";
import { fileBlobUrl } from "../lib/files.js";
import { dragIcon } from "../lib/dragIcon.js";
import { isQuietNow, loadReadMarks, loadSaved, saveReadMarks, saveSaved } from "../lib/prefs.js";
import type { Level } from "../lib/personal";
import { loadLevels, loadThreadMarks, saveLevels, saveThreadMarks } from "../lib/personal.js";
import type { Later } from "./useLater";
import { useLater } from "./useLater.js";
import type { KeyGrant } from "../lib/keys";
import { messageLink } from "../lib/messageLinks.js";

/** A message that would notify you, shown inside Atrium while you're using it. */
export interface Popup {
  key: number;
  room: string;
  id: string;
  /** Who wrote it (their person key), for the avatar. */
  author: string;
  title: string;
  body: string;
}

export interface WorkspaceState {
  session: Session | null;
  /** The workspace's id. */
  id: string;
  /** You, as a person (your first computer's key; the same on every linked computer). */
  me: string;
  /** This computer's own key. */
  device: string;
  view: WorkspaceView;
  status: RelayStatus;
  /** People with Atrium open and connected right now (empty if the relay doesn't say). */
  online: ReadonlySet<string>;
  loading: boolean;
  marks: ReadMarks;
  publish(draft: Draft): Promise<AtriumEvent | null>;
  /** Save an image's full file (shared folder, or cache) before posting it. */
  /** Save any posted file's bytes at its path (files/<hash>.<ext>). */
  saveFile(path: string, bytes: Uint8Array): Promise<void>;
  /** Open a posted file, or show it in Finder/Explorer. */
  openFile(path: string, reveal?: boolean): Promise<void>;
  /** The full image, if it's on this computer yet. */
  imageUrl(ref: ImageRef): Promise<string | null>;
  /** Any posted file's bytes as a URL, if it's on this computer yet. */
  fileUrl(f: Pick<FileRef, "hash" | "ext">): Promise<string | null>;
  /** Drag a posted file out to another app. */
  dragOut(path: string, preview?: string): void;
  markRead(room: string): void;
  markAllRead(): void;
  isUnread(room: string): boolean;
  /** Channels you've muted (on this computer). */
  muted: Set<string>;
  toggleMute(room: string): void;
  /** How much each channel tells you (on this computer); unset = "mentions". */
  levels: Record<string, Level>;
  setLevel(room: string, level: Level): void;
  /** Mark a room unread from a message on (it stays unread until you leave and come back). */
  markUnread(room: string, at: number): void;
  /** Thread id -> newest reply you've seen there. */
  threadMarks: Record<string, number>;
  markThreadSeen(id: string, at: number): void;
  /** Your messages the relay hasn't confirmed yet. */
  pending: Set<string>;
  /** Reminders and messages waiting to send. */
  later: Later;
  /** Messages saved for later (on this computer), newest first. */
  saved: Saved[];
  toggleSaved(room: string, id: string): void;
  /** Pop-ups inside Atrium: messages that notify you while Atrium is in front (newest last). */
  popups: Popup[];
  dismissPopup(key: number): void;
}

/** Opens a workspace session and keeps React state in step with it. */
export function useWorkspace(
  backend: Backend,
  config: WorkspaceConfig,
  secret: string,
  prefs: Prefs,
  activeRoom: string | null,
  onSeq: (seq: number) => void,
  onLinkTokens: (tokens: string[]) => void,
  onNewKey: (grant: KeyGrant) => void
): WorkspaceState {
  const [session, setSession] = useState<Session | null>(null);
  const [view, setView] = useState<WorkspaceView>(() => buildView([]));
  const [status, setStatus] = useState<RelayStatus>("connecting");
  const [here, setHere] = useState<ReadonlySet<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [marks, setMarks] = useState<ReadMarks>(() => loadReadMarks(config.id));
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;
  const [levels, setLevels] = useState<Record<string, Level>>(() => loadLevels(config.id));
  const muted = useMemo(() => new Set(Object.keys(levels).filter((r) => levels[r] === "muted")), [levels]);
  const levelsRef = useRef(levels);
  levelsRef.current = levels;
  const [threadMarks, setThreadMarks] = useState<Record<string, number>>(() => loadThreadMarks(config.id));
  const [pending, setPending] = useState<Set<string>>(new Set());
  const held = useRef(new Set<string>());
  const [saved, setSaved] = useState<Saved[]>(() => loadSaved(config.id));
  const activeRef = useRef(activeRoom);
  activeRef.current = activeRoom;
  const seqRef = useRef(onSeq);
  seqRef.current = onSeq;
  const linkRef = useRef(onLinkTokens);
  linkRef.current = onLinkTokens;
  const keyRef = useRef(onNewKey);
  keyRef.current = onNewKey;

  useEffect(() => {
    let seqTimer: ReturnType<typeof setTimeout> | null = null;
    const s = new Session(
      backend,
      { ...config },
      secret,
      (seq) => {
        if (seqTimer) clearTimeout(seqTimer);
        seqTimer = setTimeout(() => seqRef.current(seq), 1000);
      },
      (tokens) => linkRef.current(tokens),
      (grant) => keyRef.current(grant)
    );
    setSession(s);
    setLoading(true);
    setMarks(loadReadMarks(config.id));
    setLevels(loadLevels(config.id));
    setThreadMarks(loadThreadMarks(config.id));
    setSaved(loadSaved(config.id));
    const off = s.subscribe((arrival) => {
      setView(s.view);
      setStatus(s.status);
      setHere(s.here);
      setPending((cur) => (cur.size === s.pending.size && [...cur].every((x) => s.pending.has(x)) ? cur : new Set(s.pending.keys())));
      if (!arrival?.live) return;
      for (const e of arrival.events) maybeNotify(e, s);
    });
    void s.start().then(() => setLoading(false));
    const wake = () => s.reconnect();
    window.addEventListener("online", wake);
    window.addEventListener("focus", wake);
    return () => {
      off();
      s.stop();
      window.removeEventListener("online", wake);
      window.removeEventListener("focus", wake);
      if (seqTimer) clearTimeout(seqTimer);
    };
    // A new session only when the workspace itself changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [backend, config.id, config.folder, config.key, config.relay, secret]);

  const [popups, setPopups] = useState<Popup[]>([]);
  const dismissPopup = useCallback((key: number) => setPopups((cur) => cur.filter((p) => p.key !== key)), []);

  // Going to a room answers its pop-ups.
  useEffect(() => setPopups((cur) => (cur.some((p) => p.room === activeRoom) ? cur.filter((p) => p.room !== activeRoom) : cur)), [activeRoom]);

  /** Notifications are off by default except DMs and @mentions. Quiet hours,
   *  Snooze and muted channels (unless you're @mentioned) hold them back.
   *  While Atrium is in front the pop-up shows inside it (the system wouldn't
   *  show one for the app you're using); otherwise the system shows it, and
   *  clicking it opens the message. */
  function maybeNotify(e: AtriumEvent, s: Session) {
    if (e.kind !== "message" || personOf(s.view, e.pubkey) === s.person) return;
    const p = prefsRef.current;
    if (p.notify === "none" || isQuietNow(p)) return;
    const mentioned = tagsOf(e, "p").includes(s.person);
    const forMe = isDm(e.room) || mentioned;
    const level = levelsRef.current[e.room];
    if (level === "muted" && !mentioned) return;
    if (p.notify === "mentions" && !forMe && level !== "all") return;
    const inFront = document.hasFocus();
    if (inFront && activeRef.current === e.room) return;
    const who = displayName(s.view, personOf(s.view, e.pubkey));
    const where = isDm(e.room) ? who : `${who} in #${s.view.channels.find((c) => c.id === e.room)?.name ?? e.room}`;
    // An update reads as a sentence: "assigned Homepage hero to Maya".
    const via = viaOf(e);
    const body = via ? viaText(via, e.content).replace(/\*\*/g, "") : e.content;
    const text = body.slice(0, 200);
    const author = personOf(s.view, e.pubkey);
    if (inFront) {
      setPopups((cur) => [...cur.filter((p) => p.id !== e.id), { key: Date.now() + Math.random(), room: e.room, id: e.id, author, title: where, body: text }].slice(-3));
      return;
    }
    void backend.notify(where, text, messageLink({ workspace: config.id, room: e.room, id: e.id }));
  }

  const publish = useCallback(async (draft: Draft) => (session ? session.publish(draft) : null), [session]);

  const saveFile = useCallback((path: string, bytes: Uint8Array) => backend.saveFile(config.id, config.folder, path, bytes), [backend, config.id, config.folder]);
  const openFile = useCallback((path: string, reveal = false) => backend.openFile(config.id, config.folder, path, reveal), [backend, config.id, config.folder]);
  const imageUrl = useCallback((ref: ImageRef) => fullImageUrl(backend, config.id, config.folder, ref), [backend, config.id, config.folder]);
  const fileUrl = useCallback((f: Pick<FileRef, "hash" | "ext">) => fileBlobUrl(backend, config.id, config.folder, f), [backend, config.id, config.folder]);
  const dragOut = useCallback(
    (path: string, preview?: string) => void dragIcon(preview, path).then((icon) => backend.dragOut(config.id, config.folder, path, icon)).catch(() => {}),
    [backend, config.id, config.folder]
  );

  const markRead = useCallback(
    (room: string) => {
      const latest = view.latest.get(room)?.at ?? 0;
      setMarks((m) => {
        if ((m[room] ?? 0) >= latest) return m;
        const next = { ...m, [room]: latest };
        saveReadMarks(config.id, next);
        return next;
      });
    },
    [view, config.id]
  );

  const markAllRead = useCallback(() => {
    const next: ReadMarks = {};
    for (const [room, l] of view.latest) next[room] = l.at;
    saveReadMarks(config.id, next);
    setMarks(next);
  }, [view, config.id]);

  const device = session?.me ?? "";
  const me = session ? personOf(view, device) : "";
  const online = useMemo(() => new Set([...here].map((d) => personOf(view, d))), [here, view]);
  const isUnread = useCallback(
    (room: string) => {
      const l = view.latest.get(room);
      return !!l && !muted.has(room) && l.author !== me && l.at > (marks[room] ?? 0);
    },
    [view, marks, me, muted]
  );

  const setLevel = useCallback(
    (room: string, level: Level) =>
      setLevels((cur) => {
        const next = { ...cur };
        if (level === "mentions") delete next[room];
        else next[room] = level;
        saveLevels(config.id, next);
        return next;
      }),
    [config.id]
  );
  const toggleMute = useCallback((room: string) => setLevel(room, levelsRef.current[room] === "muted" ? "mentions" : "muted"), [setLevel]);

  const markUnread = useCallback(
    (room: string, at: number) => {
      held.current.add(room);
      setMarks((m) => {
        const next = { ...m, [room]: at - 1 };
        saveReadMarks(config.id, next);
        return next;
      });
    },
    [config.id]
  );

  const markThreadSeen = useCallback(
    (thread: string, at: number) =>
      setThreadMarks((cur) => {
        if ((cur[thread] ?? 0) >= at) return cur;
        const next = { ...cur, [thread]: at };
        saveThreadMarks(config.id, next);
        return next;
      }),
    [config.id]
  );

  // The room you're looking at is read as new messages arrive, unless you
  // just marked it unread (that holds until you leave it).
  useEffect(() => {
    for (const r of held.current) if (r !== activeRoom) held.current.delete(r);
  }, [activeRoom]);
  useEffect(() => {
    if (activeRoom && document.hasFocus() && !held.current.has(activeRoom)) markRead(activeRoom);
  }, [activeRoom, view, markRead]);

  const toggleSaved = useCallback(
    (room: string, msg: string) =>
      setSaved((cur) => {
        const next = cur.some((x) => x.id === msg) ? cur.filter((x) => x.id !== msg) : [{ id: msg, room, at: Date.now() }, ...cur].slice(0, 500);
        saveSaved(config.id, next);
        return next;
      }),
    [config.id]
  );

  // A reminder rings as a quiet notice (held back in quiet hours) and the message waits in Saved.
  const later = useLater(config.id, !loading && !!session, publish, (r) => {
    setSaved((cur) => {
      const next = [{ id: r.id, room: r.room, at: Date.now() }, ...cur.filter((x) => x.id !== r.id)].slice(0, 500);
      saveSaved(config.id, next);
      return next;
    });
    if (!isQuietNow(prefsRef.current) && prefsRef.current.notify !== "none") {
      const m = session ? findMessage(session.view, r.room, r.id) : undefined;
      void backend.notify("Reminder", (m?.text || "A message you asked to be reminded about").slice(0, 200), messageLink({ workspace: config.id, room: r.room, id: r.id }));
    }
  });

  const id = config.id;
  return useMemo(
    () => ({ session, id, me, device, view, status, online, loading, marks, publish, saveFile, openFile, imageUrl, fileUrl, dragOut, markRead, markAllRead, isUnread, muted, toggleMute, levels, setLevel, markUnread, threadMarks, markThreadSeen, pending, later, saved, toggleSaved, popups, dismissPopup }),
    [session, id, me, device, view, status, online, loading, marks, publish, saveFile, openFile, imageUrl, fileUrl, dragOut, markRead, markAllRead, isUnread, muted, toggleMute, levels, setLevel, markUnread, threadMarks, markThreadSeen, pending, later, saved, toggleSaved, popups, dismissPopup]
  );
}
