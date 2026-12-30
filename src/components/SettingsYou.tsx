import { useState } from "react";
import type { WorkspaceConfig } from "../types";
import type { WorkspaceState } from "./useWorkspace";
import type { Account } from "../lib/account";
import { WORKSPACE_ROOM } from "../lib/events.js";
import { makeInvite } from "../lib/invite.js";
import type { Recovery } from "../lib/locks";
import { RecoveryCode } from "./RecoveryCode.js";
import { PicSetting } from "./PicSetting.js";
import { SignIn } from "./SignIn.js";
import { StatusSetting } from "./StatusSetting.js";

interface Props {
  ws: WorkspaceState;
  config: WorkspaceConfig;
  account?: Account;
  onAccount(account: Account): void;
  secret: string;
  recovery?: Recovery;
  onRecovery(r: Recovery | undefined): void;
  several: boolean;
}

/** Settings > You: name, picture, status, account and your computers. */
export function SettingsYou({ ws, config, account, onAccount, secret, recovery, onRecovery, several }: Props) {
  const [signingIn, setSigningIn] = useState(false);
  const myName = ws.view.profiles.get(ws.me)?.name ?? "";
  const [name, setName] = useState(myName);
  const [linkCode, setLinkCode] = useState<string | null>(null);
  const [linkCopied, setLinkCopied] = useState(false);
  const [unlinking, setUnlinking] = useState<string | null>(null);
  const otherDevices = (ws.view.devices.get(ws.me) ?? []).filter((d) => d !== ws.device);

  const makeLinkCode = async () => {
    if (!ws.session) return;
    const code = makeInvite({ id: config.id, name: config.name, key: config.key, relay: config.relay, owner: ws.view.members.owner ?? undefined, epoch: config.epoch ?? 0, link: { person: ws.me, personName: myName || "You", token: ws.session.newLinkToken() } });
    setLinkCode(code);
    await navigator.clipboard.writeText(code);
    setLinkCopied(true);
    setTimeout(() => setLinkCopied(false), 2000);
  };

  const saveName = () => {
    if (name.trim() && name.trim() !== myName) void ws.publish({ kind: "profile", room: WORKSPACE_ROOM, content: name.trim() });
  };

  return (
    <section>
      <h3>You</h3>
      <label className="field">
        <span>Your name</span>
        <input value={name} onChange={(e) => setName(e.target.value)} onBlur={saveName} onKeyDown={(e) => e.key === "Enter" && saveName()} maxLength={60} />
      </label>
      <PicSetting ws={ws} />
      <StatusSetting ws={ws} />
      <div className="field">
        <span>Account</span>
        {account ? (
          <span className="muted">Signed in as {account.email}. Sign in with it on another computer to use your workspaces there.</span>
        ) : signingIn ? (
          <SignIn relay={config.relay} secret={secret} autoFocus onSignedIn={(a) => (setSigningIn(false), onAccount(a))} />
        ) : (
          <div className="folder-row">
            <span className="muted">Not signed in. Sign in to invite people by email and to use your workspaces on a new computer.</span>
            <button className="btn" onClick={() => setSigningIn(true)}>
              Sign in…
            </button>
          </div>
        )}
      </div>
      {account && account.relay === config.relay && <RecoveryCode ws={ws} recovery={recovery} onRecovery={onRecovery} several={several} />}
      <div className="field">
        <span>Your computers</span>
        <div className="folder-row">
          <span className="muted">{otherDevices.length === 0 ? "This computer" : `This computer and ${otherDevices.length} more`}</span>
          <button className="btn" onClick={() => void makeLinkCode()}>
            {linkCopied ? "Copied" : "Add another computer"}
          </button>
        </div>
        {otherDevices.length > 0 && (
          <ul className="member-list">
            {otherDevices.map((d) => (
              <li key={d} data-testid="computer">
                <span className="member-name">Computer {d.slice(0, 6)}</span>
                <span className="member-actions">
                  {unlinking === d ? (
                    <>
                      <button className="btn danger small" onClick={() => void ws.session?.member([["unlink", d]]).then(() => setUnlinking(null))}>
                        Unlink
                      </button>
                      <button className="btn ghost small" onClick={() => setUnlinking(null)}>
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button className="btn ghost small" disabled={ws.status !== "live"} onClick={() => setUnlinking(d)}>
                      Unlink…
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
        {unlinking && <small className="muted">That computer stops getting anything new here, and the invite link changes. Messages already on it stay there.{ws.view.recovery.has(ws.me) && " Your recovery code stops working too, so make a new one after."}</small>}
        {linkCode && <small className="muted">Link code copied. On your other computer, open Atrium, choose Join with an invite and paste it. It works once, and only while this computer is online or next opens Atrium.</small>}
      </div>
    </section>
  );
}
