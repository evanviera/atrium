import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Backend } from "../ipc";
import type { NotifyLevel, WorkspaceConfig } from "../types";
import type { AtriumEvent, Draft } from "../lib/events";
import { isDm, tag, tagsOf } from "../lib/events.js";
import { noticeText } from "../lib/pairing.js";
import type { RelayStatus } from "../lib/session";
import { Session } from "../lib/session.js";
import type { WorkspaceView } from "../lib/state";
import { buildView, displayName, personOf } from "../lib/state.js";
import type { ReadMarks } from "../lib/prefs";
import type { ImageRef } from "../lib/images";
import { fullImageUrl, imagePath } from "../lib/images.js";
import { loadReadMarks, saveReadMarks } from "../lib/prefs.js";
import type { KeyGrant } from "../lib/keys";

export interface WorkspaceState {
  session: Session | null;
  /** You, as a person (your first computer's key; the same on every linked computer). */
  me: string;
  /** This computer's own key. */
  device: string;
  view: WorkspaceView;
  status: RelayStatus;
  loading: boolean;
  marks: ReadMarks;
  publish(draft: Draft): Promise<AtriumEvent | null>;
  /** Save an image's full file (shared folder, or cache) before posting it. */
  saveImage(ref: ImageRef, bytes: Uint8Array): Promise<void>;
  /** The full image, if it's on this computer yet. */
  imageUrl(ref: ImageRef): Promise<string | null>;
  markRead(room: string): void;
  markAllRead(): void;
  isUnread(room: string): boolean;
}

/** Opens a workspace session and keeps React state in step with it. */
export function useWorkspace(
  backend: Backend,
  config: WorkspaceConfig,
  secret: string,
  notify: NotifyLevel,
  activeRoom: string | null,
  onSeq: (seq: number) => void,
  onLinkTokens: (tokens: string[]) => void,
  onNewKey: (grant: KeyGrant) => void
): WorkspaceState {
  const [session, setSession] = useState<Session | null>(null);
  const [view, setView] = useState<WorkspaceView>(() => buildView([]));
  const [status, setStatus] = useState<RelayStatus>("connecting");
  const [loading, setLoading] = useState(true);
  const [marks, setMarks] = useState<ReadMarks>(() => loadReadMarks(config.id));
  const notifyRef = useRef(notify);
  notifyRef.current = notify;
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
    const off = s.subscribe((arrival) => {
      setView(s.view);
      setStatus(s.status);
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

  /** Notifications are off by default except DMs and @mentions. */
  function maybeNotify(e: AtriumEvent, s: Session) {
    if (e.kind !== "message" || personOf(s.view, e.pubkey) === s.person) return;
    const level = notifyRef.current;
    if (level === "none") return;
    const forMe = isDm(e.room) || tagsOf(e, "p").includes(s.person);
    if (level === "mentions" && !forMe) return;
    if (document.hasFocus() && activeRef.current === e.room) return;
    const who = displayName(s.view, personOf(s.view, e.pubkey));
    const where = isDm(e.room) ? who : `${who} in #${s.view.channels.find((c) => c.id === e.room)?.name ?? e.room}`;
    // A Limn update reads as a sentence: "assigned Homepage hero to Maya".
    const body = tag(e, "via") === "limn" ? noticeText(e.content).replace(/\*\*/g, "") : e.content;
    void backend.notify(where, body.slice(0, 200));
  }

  const publish = useCallback(async (draft: Draft) => (session ? session.publish(draft) : null), [session]);

  const saveImage = useCallback((ref: ImageRef, bytes: Uint8Array) => backend.saveFile(config.id, config.folder, imagePath(ref), bytes), [backend, config.id, config.folder]);
  const imageUrl = useCallback((ref: ImageRef) => fullImageUrl(backend, config.id, config.folder, ref), [backend, config.id, config.folder]);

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
  const isUnread = useCallback(
    (room: string) => {
      const l = view.latest.get(room);
      return !!l && l.author !== me && l.at > (marks[room] ?? 0);
    },
    [view, marks, me]
  );

  // The room you're looking at is read as new messages arrive.
  useEffect(() => {
    if (activeRoom && document.hasFocus()) markRead(activeRoom);
  }, [activeRoom, view, markRead]);

  return useMemo(() => ({ session, me, device, view, status, loading, marks, publish, saveImage, imageUrl, markRead, markAllRead, isUnread }), [session, me, device, view, status, loading, marks, publish, saveImage, imageUrl, markRead, markAllRead, isUnread]);
}
