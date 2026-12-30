import { useCallback, useEffect, useRef, useState } from "react";
import appIcon from "../../assets/icon.svg";
import type { WorkspaceConfig } from "../types";
import type { Account } from "../lib/account";
import { parseJoinLink } from "../lib/invite.js";
import { joinRequest, LobbyClient, openAnswer } from "../lib/lobby.js";
import type { Recovery } from "../lib/locks";
import { lockPub, parseRecovery, takeLock } from "../lib/locks.js";

// Joined by signing in, and waiting for the workspace key. It comes from
// whichever is first: a teammate's computer that's online (lib/lobby.ts), or
// the locked copy that your invite link or recovery code opens (lib/locks.ts).

interface Props {
  config: WorkspaceConfig;
  secret: string;
  account?: Account;
  recovery?: Recovery;
  onRecovery(r: Recovery): void;
  onKey(patch: Partial<WorkspaceConfig>): void;
  onCancel(): void;
}

export function JoinWaiting({ config, secret, account, recovery, onRecovery, onKey, onCancel }: Props) {
  const [slow, setSlow] = useState(false);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const done = useRef(false);
  const min = config.minEpoch ?? 0;

  const finish = useCallback(
    (key: string, epoch: number, extra: Partial<WorkspaceConfig> = {}) => {
      // An answer from a computer that hasn't moved to the latest key yet is no use.
      if (done.current || epoch < min) return false;
      done.current = true;
      onKey({ key, epoch, relaySeq: 0, givenKey: true, joinSecret: undefined, minEpoch: undefined, ...extra });
      return true;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [min]
  );

  /** Try an invite link's secret or a recovery code. True if it let us in. */
  const tryLock = async (kind: "invite" | "recovery", lockedWith: string): Promise<boolean> => {
    if (!account || account.relay !== config.relay) return false;
    const got = await takeLock(account, secret, kind, config.id, lockedWith);
    if (!got) return false;
    if (kind === "recovery" && !recovery) onRecovery({ code: lockedWith, made: got.made ?? 0 });
    return finish(got.key, got.epoch, kind === "invite" ? { usedInvite: lockPub("invite", config.id, lockedWith) } : {});
  };

  useEffect(() => {
    if (!account) return;
    const lobby = new LobbyClient(config.relay, config.id, secret, (e) => {
      const got = openAnswer(e, secret);
      if (got) finish(got.key, got.epoch);
    });
    const ways: ["invite" | "recovery", string][] = [];
    if (config.joinSecret) ways.push(["invite", config.joinSecret]);
    if (recovery) ways.push(["recovery", recovery.code]);
    let running = false;
    const locks = async () => {
      if (running) return;
      running = true;
      // One that the service answered stays answered, unless a newer key is on its way.
      for (const way of [...ways]) {
        try {
          if (await tryLock(...way)) break;
          if (!min) ways.splice(ways.indexOf(way), 1);
        } catch {
          // couldn't reach it; next time round
        }
      }
      running = false;
    };
    const ask = () => {
      lobby.send(joinRequest(secret, account.att, config.setup?.name ?? ""));
      if (ways.length && !done.current) void locks();
    };
    ask();
    const again = setInterval(ask, 20_000);
    const slowTimer = setTimeout(() => setSlow(true), 4000);
    return () => {
      clearInterval(again);
      clearTimeout(slowTimer);
      lobby.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.id, config.relay, config.joinSecret, min, secret, account?.att.sig]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!account || busy || !typed.trim()) return;
    const link = parseJoinLink(typed);
    const code = link ? null : parseRecovery(typed);
    if (link && link.id !== config.id) return setError(`That link is for ${link.name}, not ${config.name}.`);
    if (link && link.email !== account.email) return setError(`That link is for ${link.email}. You're signed in as ${account.email}.`);
    if (!link && !code) return setError("That isn't an invite link or a recovery code. A code has 20 letters and digits.");
    setBusy(true);
    setError(null);
    try {
      const ok = link ? await tryLock("invite", link.secret) : await tryLock("recovery", code!);
      if (!ok && !done.current) setError(link ? "That invite link has expired or was already used. Ask for a new one." : `That code doesn't open ${config.name}. If you made a newer one, use that.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="center-screen">
      <div className="empty-state">
        <img src={appIcon} alt="" width={48} height={48} />
        <p className="empty-title" role="status">
          {account ? `Joining ${config.name}…` : `Sign in again to join ${config.name}.`}
        </p>
        {account && slow && (
          <>
            <p className="empty-help">Nobody from {config.name} seems to be online to let you in. Atrium keeps asking, or get in now with an invite link or your recovery code.</p>
            <form className="join-code" onSubmit={(e) => void submit(e)}>
              <div className="folder-row">
                <input aria-label="Invite link or recovery code" value={typed} onChange={(e) => (setTyped(e.target.value), setError(null))} placeholder="Invite link or recovery code" autoComplete="off" spellCheck={false} />
                <button className="btn primary" disabled={!typed.trim() || busy}>
                  Join
                </button>
              </div>
              {error && (
                <p className="field-error" role="alert">
                  {error}
                </p>
              )}
              <small className="muted">An admin can send you an invite link. If you made a recovery code, it's in Settings › You on a computer you already use.</small>
            </form>
          </>
        )}
        <button className="btn ghost" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}
