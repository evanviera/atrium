import { useState } from "react";
import type { Account, SavedWorkspace } from "../lib/account";
import { finishSignIn, normalizeEmail, startSignIn } from "../lib/account.js";

// Sign in with an email code: type your email, get a 6-digit code, type it.

interface Props {
  relay: string;
  secret: string;
  onSignedIn(account: Account, workspaces: SavedWorkspace[]): void;
  autoFocus?: boolean;
  /** The only email that will do (an invite link names it). */
  only?: string;
}

export function SignIn({ relay, secret, onSignedIn, autoFocus, only }: Props) {
  const [email, setEmail] = useState(only ?? "");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const send = () =>
    run(async () => {
      await startSignIn(relay, normalizeEmail(email)!);
      setSent(true);
    });

  const verify = () =>
    run(async () => {
      const { account, workspaces } = await finishSignIn(relay, email, code, secret);
      onSignedIn(account, workspaces);
    });

  return (
    <div className="sign-in">
      <label className="field">
        <span>Email</span>
        <input
          type="email"
          autoFocus={autoFocus}
          value={email}
          disabled={sent || !!only}
          onChange={(e) => setEmail(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && normalizeEmail(email) && !sent) {
              e.preventDefault();
              void send();
            }
          }}
          placeholder="you@studio.com"
          autoComplete="email"
        />
      </label>
      {sent && (
        <label className="field">
          <span>Code</span>
          <input
            autoFocus
            inputMode="numeric"
            autoComplete="one-time-code"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            onKeyDown={(e) => {
              if (e.key === "Enter" && code.length === 6) {
                e.preventDefault();
                void verify();
              }
            }}
            placeholder="6 digits"
          />
          <small className="muted">
            We sent a code to {normalizeEmail(email)}. It works for 10 minutes.{" "}
            {!only && (
              <button type="button" className="link-btn" onClick={() => (setSent(false), setCode(""))}>
                Use another email
              </button>
            )}
          </small>
        </label>
      )}
      {error && <p className="field-error">{error}</p>}
      <div className="folder-row">
        {sent ? (
          <button type="button" className="btn primary" disabled={code.length !== 6 || busy} onClick={() => void verify()}>
            Sign in
          </button>
        ) : (
          <button type="button" className="btn primary" disabled={!normalizeEmail(email) || busy} onClick={() => void send()}>
            Send code
          </button>
        )}
      </div>
    </div>
  );
}
