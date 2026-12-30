import { useEffect, useState } from "react";
import type { Backend } from "../ipc";
import type { WorkspaceConfig } from "../types";
import { bytesToHex, randomBytes } from "@noble/hashes/utils.js";
import { newWorkspaceKey } from "../lib/envelope.js";
import { publicKeyOf } from "../lib/events.js";
import { AGENTS_MD, manifestText, parseManifest } from "../lib/folder.js";
import { parseInvite, parseJoinLink } from "../lib/invite.js";
import { DEFAULT_RELAY } from "../lib/relayUrl.js";
import type { Account, SavedWorkspace } from "../lib/account";
import { listWorkspaces, rememberWorkspace } from "../lib/account.js";
import { SignIn } from "./SignIn.js";
import appIcon from "../../assets/icon.svg";

interface Props {
  backend: Backend;
  secret: string;
  account?: Account;
  onAccount(account: Account): void;
  /** Workspaces already on this computer. */
  known: string[];
  onDone(ws: WorkspaceConfig): void;
  onCancel?: () => void;
  /** An invite link opened from outside. */
  link?: string;
}

/** First run: sign in (and join a workspace you were invited to), start a
 *  workspace, or join one from an invite link. */
export function Welcome({ backend, secret, account, onAccount, known, onDone, onCancel, link }: Props) {
  const [mode, setMode] = useState<"signin" | "create" | "join">(link ? "join" : "signin");
  const [saved, setSaved] = useState<SavedWorkspace[] | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  useEffect(() => {
    if (!account || saved) return;
    listWorkspaces(account, secret).then(setSaved, () => setSaved([]));
  }, [account, secret, saved]);
  const open = (saved ?? []).filter((w) => !known.includes(w.id));
  const pick = open.find((w) => w.id === chosen) ?? (open.length === 1 ? open[0] : undefined);
  const [wsName, setWsName] = useState("");
  const [name, setName] = useState("");
  const [invite, setInvite] = useState(link ?? "");
  const [folder, setFolder] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const parsed = parseInvite(invite);
  // An invite for one email: sign in with it, and the link's secret gets you in.
  const personal = parseJoinLink(invite);
  const forMe = !!personal && account?.email === personal.email;
  const wrongRelay = !!personal && personal.relay !== DEFAULT_RELAY;
  const already = !!personal && known.includes(personal.id);
  const linking = mode === "join" && !!parsed?.link;
  const ready = (linking || name.trim()) && (mode === "create" ? wsName.trim() : mode === "join" ? parsed || (forMe && !wrongRelay && !already) : pick);

  const pickFolder = async () => {
    const f = await backend.pickFolder();
    if (f) setFolder(f);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    try {
      const existing = folder ? parseManifest(await backend.readText(folder, "atrium.json")) : null;
      const target = mode === "signin" ? pick : mode === "join" ? personal : null;
      if (target) {
        if (folder && existing && existing.id !== target.id) throw new Error(`This folder holds a different workspace ("${existing.name}"). Choose the folder your team shares for "${target.name}".`);
        if (folder && !existing) {
          await backend.writeText(folder, "atrium.json", manifestText({ id: target.id, name: target.name, relay: target.relay }));
          await backend.writeText(folder, "AGENTS.md", AGENTS_MD);
        }
        // No key yet: the link's secret opens a locked copy, or a teammate's computer sends it.
        onDone({ id: target.id, name: target.name, key: "", relay: target.relay, folder, relaySeq: 0, owner: target.owner, epoch: 0, setup: { name: name.trim(), createGeneral: false }, ...(mode === "join" ? { joinSecret: personal!.secret } : {}) });
      } else if (mode === "create") {
        if (existing) throw new Error(`This folder already holds the workspace "${existing.name}". Ask a teammate for an invite link to join it.`);
        const ws: WorkspaceConfig = { id: bytesToHex(randomBytes(16)), name: wsName.trim(), key: newWorkspaceKey(), relay: DEFAULT_RELAY, folder, relaySeq: 0, owner: publicKeyOf(secret), epoch: 0, setup: { name: name.trim(), createGeneral: true } };
        if (folder) {
          await backend.writeText(folder, "atrium.json", manifestText({ id: ws.id, name: ws.name, relay: ws.relay }));
          await backend.writeText(folder, "AGENTS.md", AGENTS_MD);
        }
        if (account) void rememberWorkspace(account, secret, { id: ws.id, name: ws.name, relay: ws.relay, owner: ws.owner }).catch(() => {});
        onDone(ws);
      } else if (parsed) {
        if (folder && existing && existing.id !== parsed.id) throw new Error(`This folder holds a different workspace ("${existing.name}"). Choose the folder your team shares for "${parsed.name}".`);
        if (folder && !existing) {
          await backend.writeText(folder, "atrium.json", manifestText({ id: parsed.id, name: parsed.name, relay: parsed.relay }));
          await backend.writeText(folder, "AGENTS.md", AGENTS_MD);
        }
        const setup = parsed.link ? { name: parsed.link.personName, createGeneral: false, linkTo: { person: parsed.link.person, token: parsed.link.token } } : { name: name.trim(), createGeneral: false };
        onDone({ id: parsed.id, name: parsed.name, key: parsed.key, relay: parsed.relay, folder, relaySeq: 0, owner: parsed.owner, epoch: parsed.epoch ?? 0, setup });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  return (
    <div className="welcome">
      <form className="welcome-panel" onSubmit={(e) => void submit(e)}>
        <header className="welcome-head">
          <img src={appIcon} alt="" width={64} height={64} />
          <h1>Welcome to Atrium</h1>
          <p className="muted">A calm place for your team to talk. Channels, threads and direct messages, and nothing else.</p>
        </header>
        <div className="segmented" role="tablist">
          <button type="button" role="tab" aria-selected={mode === "signin"} className={mode === "signin" ? "active" : ""} onClick={() => setMode("signin")}>
            Sign in
          </button>
          <button type="button" role="tab" aria-selected={mode === "create"} className={mode === "create" ? "active" : ""} onClick={() => setMode("create")}>
            Start a workspace
          </button>
          <button type="button" role="tab" aria-selected={mode === "join"} className={mode === "join" ? "active" : ""} onClick={() => setMode("join")}>
            Join with an invite
          </button>
        </div>
        {mode === "signin" ? (
          account ? (
            <div className="field">
              <span>Signed in as {account.email}</span>
              {saved === null ? (
                <small className="muted">Looking for your workspaces…</small>
              ) : open.length === 0 ? (
                <small className="muted">No invites waiting. Ask a teammate to invite {account.email} in Settings, or start a workspace.</small>
              ) : (
                <ul className="saved-workspaces" role="radiogroup" aria-label="Your workspaces">
                  {open.map((w) => (
                    <li key={w.id} className={pick?.id === w.id ? "chosen" : ""}>
                      <span className="ws-name">{w.name}</span>
                      {w.invitedBy && <span className="muted small">Invited by {w.invitedBy}</span>}
                      <button type="button" role="radio" aria-checked={pick?.id === w.id} className="btn small" onClick={() => setChosen(w.id)}>
                        {pick?.id === w.id ? "Chosen" : "Choose"}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : (
            <>
              <SignIn relay={DEFAULT_RELAY} secret={secret} autoFocus onSignedIn={(a, list) => (setSaved(list), onAccount(a))} />
              <small className="muted">Sign in to join a team that invited you, or to add this computer to your workspaces.</small>
            </>
          )
        ) : mode === "create" ? (
          <label className="field">
            <span>Workspace name</span>
            <input autoFocus value={wsName} onChange={(e) => setWsName(e.target.value)} placeholder="Studio" maxLength={40} />
          </label>
        ) : (
          <label className="field">
            <span>Invite link</span>
            <input autoFocus value={invite} onChange={(e) => setInvite(e.target.value)} placeholder="Paste the link you were sent" />
            {invite && !parsed && !personal && <small className="field-error">That doesn't look like an Atrium invite link.</small>}
            {parsed && <small className="muted">{parsed.link ? `Adding this computer to ${parsed.name} as ${parsed.link.personName}` : `Joining ${parsed.name}`}</small>}
            {personal &&
              (wrongRelay ? (
                <small className="field-error">This link is for a different Atrium server.</small>
              ) : already ? (
                <small className="muted">{personal.name} is already on this computer.</small>
              ) : (
                <small className="muted">
                  {forMe ? `Joining ${personal.name} as ${personal.email}` : account ? `This invite to ${personal.name} is for ${personal.email}. You're signed in as ${account.email}, so sign in with that email to use it.` : `Sign in as ${personal.email} to join ${personal.name}.`}
                </small>
              ))}
          </label>
        )}
        {mode === "join" && personal && !forMe && !wrongRelay && !already && <SignIn key={personal.email} relay={DEFAULT_RELAY} secret={secret} only={personal.email} onSignedIn={(a, list) => (setSaved(list), onAccount(a))} />}
        <label className="field" hidden={linking || (mode === "signin" && !pick) || (mode === "join" && !!personal && !forMe)}>
          <span>Your name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="How your team knows you" maxLength={60} />
        </label>
        <div className="field" hidden={(mode === "signin" && !pick) || (mode === "join" && !!personal && !forMe)}>
          <span>Shared folder</span>
          <div className="folder-row">
            <span className={folder ? "folder-path" : "muted"}>{folder ?? "None yet"}</span>
            <button type="button" className="btn" onClick={() => void pickFolder()}>
              {folder ? "Change…" : "Choose…"}
            </button>
          </div>
          <small className="muted">A Google Drive or Dropbox folder your team shares. Channel history is saved there as plain files, so it stays yours. You can add it later.</small>
        </div>
        {error && <p className="field-error">{error}</p>}
        <div className="welcome-actions">
          {(mode === "signin" ? pick : mode === "create" || !personal || forMe) && (
            <button className="btn primary" type="submit" disabled={!ready || busy}>
              {mode === "create" ? "Start workspace" : "Join workspace"}
            </button>
          )}
          {onCancel && (
            <button className="btn ghost" type="button" onClick={onCancel}>
              Cancel
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
