import { useState } from "react";
import type { WorkspaceState } from "./useWorkspace";
import type { Recovery } from "../lib/locks";
import { lockPub, newRecoveryCode } from "../lib/locks.js";

interface Props {
  ws: WorkspaceState;
  recovery?: Recovery;
  onRecovery(r: Recovery): void;
  /** More than one workspace on this computer. */
  several: boolean;
}

/** Settings > You: the code that lets you in on a new computer when nobody else is online. */
export function RecoveryCode({ ws, recovery, onRecovery, several }: Props) {
  const [shown, setShown] = useState(false);
  const [copied, setCopied] = useState(false);
  const [replacing, setReplacing] = useState(false);
  const current = ws.view.recovery.get(ws.me);
  const saved = !!recovery && current?.pub === lockPub("recovery", ws.id, recovery.code);

  const make = () => {
    onRecovery({ code: newRecoveryCode(), made: Math.max(Date.now(), (current?.made ?? 0) + 1) });
    setShown(true);
    setReplacing(false);
  };
  const copy = async () => {
    await navigator.clipboard.writeText(recovery!.code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="field" role="group" aria-label="Recovery code">
      <span>Recovery code</span>
      {recovery ? (
        <div className="folder-row">
          {shown ? <code className="recovery-code">{recovery.code}</code> : <span className="muted">You have one.</span>}
          {shown ? (
            <button className="btn" onClick={() => void copy()}>
              {copied ? "Copied" : "Copy code"}
            </button>
          ) : (
            <button className="btn" onClick={() => setShown(true)}>
              Show code
            </button>
          )}
        </div>
      ) : (
        <div className="folder-row">
          <span className="muted">{current ? "You made one on another computer." : "Gets you in on a new computer right away, even when nobody else is online."}</span>
          {!current && (
            <button className="btn" onClick={make}>
              Make a code
            </button>
          )}
        </div>
      )}
      {recovery && shown && (
        <small className="muted">
          {saved ? "Keep it somewhere safe, like a password manager. On a new computer, sign in with your email and type it when Atrium asks." : ws.status === "live" ? "Setting it up…" : "It starts working once you're connected."}
          {saved && several && " It covers each of your workspaces once you've opened it on this computer."}
        </small>
      )}
      {(recovery || current) &&
        (replacing ? (
          <div className="inline-confirm" role="alertdialog" aria-label="Replace recovery code">
            <span>Make a new code? The one you have now stops working.</span>
            <button className="btn small" onClick={make}>
              Make a new code
            </button>
            <button className="btn ghost small" onClick={() => setReplacing(false)}>
              Cancel
            </button>
          </div>
        ) : (
          (shown || !recovery) && (
            <button className="btn ghost small start" onClick={() => setReplacing(true)}>
              Make a new one…
            </button>
          )
        ))}
    </div>
  );
}
