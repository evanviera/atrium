import { useEffect, useState } from "react";
import type { WorkspaceConfig } from "../types";
import type { Account } from "../lib/account";
import { joinRequest, LobbyClient, openAnswer } from "../lib/lobby.js";

// Joined by signing in, waiting for a teammate's computer to send the
// workspace key. Usually a second or two; longer if nobody is online.

interface Props {
  config: WorkspaceConfig;
  secret: string;
  account?: Account;
  onKey(key: string, epoch: number): void;
  onCancel(): void;
}

export function JoinWaiting({ config, secret, account, onKey, onCancel }: Props) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!account) return;
    let done = false;
    const lobby = new LobbyClient(config.relay, config.id, secret, (e) => {
      const got = openAnswer(e, secret);
      if (got && !done) {
        done = true;
        onKey(got.key, got.epoch);
      }
    });
    const ask = () => lobby.send(joinRequest(secret, account.att, config.setup?.name ?? ""));
    ask();
    const again = setInterval(ask, 20_000);
    const slowTimer = setTimeout(() => setSlow(true), 8000);
    return () => {
      clearInterval(again);
      clearTimeout(slowTimer);
      lobby.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.id, config.relay, secret, account?.att.sig]);

  return (
    <div className="center-screen removed-notice" role="status">
      {account ? (
        <p>
          Joining {config.name}…{" "}
          {slow && "A teammate's computer lets you in when it's online. You can leave this open, or come back later: Atrium keeps asking."}
        </p>
      ) : (
        <p>Sign in again to join {config.name}.</p>
      )}
      <button className="btn ghost" onClick={onCancel}>
        Cancel
      </button>
    </div>
  );
}
