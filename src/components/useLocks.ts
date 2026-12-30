import { useEffect, useMemo, useRef, useState } from "react";
import type { WorkspaceConfig } from "../types";
import type { WorkspaceState } from "./useWorkspace";
import type { Account } from "../lib/account";
import { WORKSPACE_ROOM } from "../lib/events.js";
import type { Recovery } from "../lib/locks";
import { getStarter, putStarter, starterEvents } from "../lib/starter.js";
import { dropLocks, lockPub, putLock, renewLocks } from "../lib/locks.js";

const RETRY_MS = 30_000;
/** Everyone online sees a change at once; the first to get here saves the others the trouble. */
const starterDelay = () => 500 + Math.random() * 3000;

/** While a workspace is open and connected: keeps the locked copies of its key
 *  right (lib/locks.ts), and what newcomers see first (lib/starter.ts). */
export function useLocks(
  ws: WorkspaceState,
  config: WorkspaceConfig,
  secret: string,
  account: Account | undefined,
  recovery: Recovery | undefined,
  onUpdate: (patch: Partial<WorkspaceConfig>) => void,
  onRecovery: (r: Recovery | undefined) => void
) {
  const { view, me, publish, session } = ws;
  const [again, setAgain] = useState(0);
  const busy = useRef(new Set<string>());
  const missedJobs = useRef(new Set<string>());
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  // The relay's key tells us whose email is whose; without it the list of people to lock for is incomplete.
  const live = ws.status === "live" && !ws.loading && !!session?.relayKey && !config.setup;

  const current = view.recovery.get(me);
  const signedIn = !!account && account.relay === config.relay && view.emails.get(me) === account.email;
  const mayWrite = live && signedIn && !view.members.removed.has(me) && !view.members.unlinked.has(ws.device);

  /** Run a job once at a time; if the service can't be reached, try again soon. */
  const job = (name: string, fn: () => Promise<void>) => {
    if (busy.current.has(name)) {
      missedJobs.current.add(name);
      return;
    }
    busy.current.add(name);
    missedJobs.current.delete(name);
    fn().then(
      () => {
        busy.current.delete(name);
        // Something changed while it ran: look again.
        if (missedJobs.current.delete(name)) setAgain((n) => n + 1);
      },
      () => {
        const t = setTimeout(() => {
          timers.current.delete(t);
          busy.current.delete(name);
          setAgain((n) => n + 1);
        }, RETRY_MS);
        timers.current.add(t);
      }
    );
  };

  // The key changed: lock the new one for everyone who still needs it. Every
  // computer that moves does this, so it happens even if the admin's goes offline.
  useEffect(() => {
    const old = config.oldKeys;
    if (!live || !old?.length) return;
    job("renew", async () => {
      // First what a newcomer sees, then the way in, so nobody arrives to nothing.
      if (mayWrite) await putStarter(account!, secret, config.key, starterEvents(session!.events.values()), old);
      await renewLocks(config.relay, view, config.key, config.epoch ?? 0, old);
      onUpdate({ oldKeys: undefined });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, config.oldKeys, config.key, again]);

  // This computer came in with an invite link: it's used up now.
  useEffect(() => {
    const used = config.usedInvite;
    if (!live || !used) return;
    job("used", async () => {
      await dropLocks(config.relay, config.key, [used]);
      onUpdate({ usedInvite: undefined });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, config.usedInvite, again]);

  // Your recovery code covers this workspace too, once you've opened it here.
  const placed = useRef("");
  useEffect(() => {
    if (!live || !signedIn || !recovery) return;
    const pub = lockPub("recovery", config.id, recovery.code);
    const unlinked = Math.max(0, ...[...view.members.unlinked].filter(([d]) => (view.personOf.get(d) ?? d) === me).map(([, at]) => at));
    // A newer code was made on another computer, or one that knew this code was unlinked.
    if (recovery.made <= unlinked || (current && current.pub !== pub && current.made > recovery.made)) {
      onRecovery(undefined);
      return;
    }
    const job1 = `${pub}:${config.key}`;
    if (placed.current === job1 && current?.pub === pub) return;
    job("recovery", async () => {
      if (!(await putLock(account!, secret, { pub, key: config.key, epoch: config.epoch ?? 0, made: recovery.made }))) return;
      placed.current = job1;
      if (current?.pub === pub) return;
      await publish({ kind: "profile", room: WORKSPACE_ROOM, content: view.profiles.get(me)?.name ?? "Someone", tags: [["rk", pub, String(recovery.made)]] });
      if (current) await dropLocks(config.relay, config.key, [current.pub]);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, signedIn, recovery?.code, recovery?.made, current?.pub, current?.made, view.members, config.key, again]);

  // Channels, people and admins: take what's kept (a newcomer has none of it
  // yet), and add what's missing there, for the next one.
  const fetched = useRef("");
  const [caughtUp, setCaughtUp] = useState("");
  const fetching = ws.status === "live" && !ws.loading;
  useEffect(() => {
    if (!fetching || fetched.current === config.key) return;
    job("starter-get", async () => {
      const kept = await getStarter(config.relay, config.key);
      fetched.current = config.key;
      if (!kept) return;
      await session!.absorb(kept);
      setCaughtUp(config.key);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetching, config.key, again]);

  const starter = useMemo(() => (caughtUp === config.key && session ? starterEvents(session.events.values()) : []), [view, caughtUp, config.key, session]);
  const starterIds = starter.map((e) => e.id).sort().join();
  useEffect(() => {
    if (!mayWrite || !starterIds) return;
    const t = setTimeout(() => {
      job("starter-put", async () => {
        const kept = await getStarter(config.relay, config.key);
        if (!kept) return;
        await session!.absorb(kept);
        const now = starterEvents(session!.events.values());
        const have = new Set(kept.map((e) => e.id));
        if (now.length === have.size && now.every((e) => have.has(e.id))) return;
        await putStarter(account!, secret, config.key, now, []);
      });
    }, starterDelay());
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mayWrite, starterIds, config.key, again]);

  // Let in with a key that has since changed (it changed just then, or the
  // computer that answered had been left behind): ask for the new one.
  const missed = live && config.givenKey && !view.members.removed.has(me) && !view.members.unlinked.has(ws.device) ? session!.missedKey() : null;
  useEffect(() => {
    if (missed) onUpdate({ key: "", minEpoch: missed });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missed]);
}
