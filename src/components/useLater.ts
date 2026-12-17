import { useCallback, useEffect, useRef, useState } from "react";
import type { Draft } from "../lib/events";
import type { Reminder, Scheduled } from "../lib/personal";
import { loadReminders, loadScheduled, saveReminders, saveScheduled } from "../lib/personal.js";

export interface Later {
  reminders: Reminder[];
  remind(room: string, id: string, at: number): void;
  unremind(id: string): void;
  scheduled: Scheduled[];
  schedule(s: Omit<Scheduled, "key">): void;
  unschedule(key: string): void;
  sendNow(key: string): void;
}

/** Reminders and messages waiting to send, both kept on this computer. A
 *  timer checks every 20 seconds; anything that came due while Atrium was
 *  closed goes out (or rings) when it opens. */
export function useLater(ws: string, ready: boolean, publish: (d: Draft) => Promise<unknown>, onRemind: (r: Reminder) => void): Later {
  const [reminders, setReminders] = useState<Reminder[]>(() => loadReminders(ws));
  const [scheduled, setScheduled] = useState<Scheduled[]>(() => loadScheduled(ws));
  const remindRef = useRef(onRemind);
  remindRef.current = onRemind;
  const publishRef = useRef(publish);
  publishRef.current = publish;

  useEffect(() => {
    setReminders(loadReminders(ws));
    setScheduled(loadScheduled(ws));
  }, [ws]);

  const updateReminders = useCallback((f: (l: Reminder[]) => Reminder[]) => setReminders((cur) => {
    const next = f(cur);
    saveReminders(ws, next);
    return next;
  }), [ws]);
  const updateScheduled = useCallback((f: (l: Scheduled[]) => Scheduled[]) => setScheduled((cur) => {
    const next = f(cur);
    saveScheduled(ws, next);
    return next;
  }), [ws]);

  const send = useCallback((s: Scheduled) => void publishRef.current({ kind: "message", room: s.room, content: s.content, tags: s.tags }), []);

  useEffect(() => {
    if (!ready) return;
    const tick = () => {
      const now = Date.now();
      const dueR = loadReminders(ws).filter((r) => r.at <= now);
      if (dueR.length) {
        updateReminders((l) => l.filter((r) => r.at > now));
        dueR.forEach((r) => remindRef.current(r));
      }
      const dueS = loadScheduled(ws).filter((s) => s.at <= now);
      if (dueS.length) {
        updateScheduled((l) => l.filter((s) => s.at > now));
        dueS.forEach(send);
      }
    };
    tick();
    const t = setInterval(tick, 20_000);
    return () => clearInterval(t);
  }, [ws, ready, send, updateReminders, updateScheduled]);

  return {
    reminders,
    remind: (room, id, at) => updateReminders((l) => [...l.filter((r) => r.id !== id), { room, id, at }].sort((a, b) => a.at - b.at)),
    unremind: (id) => updateReminders((l) => l.filter((r) => r.id !== id)),
    scheduled,
    schedule: (s) => updateScheduled((l) => [...l, { ...s, key: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}` }].sort((a, b) => a.at - b.at)),
    unschedule: (key) => updateScheduled((l) => l.filter((s) => s.key !== key)),
    sendNow: (key) => {
      const s = scheduled.find((x) => x.key === key);
      if (!s) return;
      updateScheduled((l) => l.filter((x) => x.key !== key));
      send(s);
    }
  };
}
