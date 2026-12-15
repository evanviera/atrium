import { useState } from "react";
import type { Backend } from "../ipc";
import type { WorkspaceConfig } from "../types";
import { bytesToHex, randomBytes } from "@noble/hashes/utils.js";
import { newWorkspaceKey } from "../lib/envelope.js";
import { publicKeyOf } from "../lib/events.js";
import { AGENTS_MD, manifestText, parseManifest } from "../lib/folder.js";
import { parseInvite } from "../lib/invite.js";
import { DEFAULT_RELAY } from "../lib/relayUrl.js";

interface Props {
  backend: Backend;
  secret: string;
  onDone(ws: WorkspaceConfig): void;
  onCancel?: () => void;
}

/** First run: start a workspace or join one from an invite link. */
export function Welcome({ backend, secret, onDone, onCancel }: Props) {
  const [mode, setMode] = useState<"create" | "join">("create");
  const [wsName, setWsName] = useState("");
  const [name, setName] = useState("");
  const [invite, setInvite] = useState("");
  const [folder, setFolder] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const parsed = parseInvite(invite);
  const linking = mode === "join" && !!parsed?.link;
  const ready = (linking || name.trim()) && (mode === "create" ? wsName.trim() : parsed);

  const pick = async () => {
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
      if (mode === "create") {
        if (existing) throw new Error(`This folder already holds the workspace "${existing.name}". Ask a teammate for an invite link to join it.`);
        const ws: WorkspaceConfig = { id: bytesToHex(randomBytes(16)), name: wsName.trim(), key: newWorkspaceKey(), relay: DEFAULT_RELAY, folder, relaySeq: 0, owner: publicKeyOf(secret), epoch: 0, setup: { name: name.trim(), createGeneral: true } };
        if (folder) {
          await backend.writeText(folder, "atrium.json", manifestText({ id: ws.id, name: ws.name, relay: ws.relay }));
          await backend.writeText(folder, "AGENTS.md", AGENTS_MD);
        }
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
        <h1>Atrium</h1>
        <p className="muted">A calm place for your team to talk. Channels, threads and direct messages, and nothing else.</p>
        <div className="segmented" role="tablist">
          <button type="button" role="tab" aria-selected={mode === "create"} className={mode === "create" ? "active" : ""} onClick={() => setMode("create")}>
            Start a workspace
          </button>
          <button type="button" role="tab" aria-selected={mode === "join"} className={mode === "join" ? "active" : ""} onClick={() => setMode("join")}>
            Join with an invite
          </button>
        </div>
        {mode === "create" ? (
          <label className="field">
            <span>Workspace name</span>
            <input autoFocus value={wsName} onChange={(e) => setWsName(e.target.value)} placeholder="Studio" maxLength={40} />
          </label>
        ) : (
          <label className="field">
            <span>Invite link</span>
            <input autoFocus value={invite} onChange={(e) => setInvite(e.target.value)} placeholder="atrium:join/… or atrium:link/…" />
            {invite && !parsed && <small className="field-error">That doesn't look like an Atrium invite link.</small>}
            {parsed && <small className="muted">{parsed.link ? `Adding this computer to ${parsed.name} as ${parsed.link.personName}` : `Joining ${parsed.name}`}</small>}
          </label>
        )}
        <label className="field" hidden={linking}>
          <span>Your name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="How your team knows you" maxLength={60} />
        </label>
        <div className="field">
          <span>Shared folder</span>
          <div className="folder-row">
            <span className={folder ? "folder-path" : "muted"}>{folder ?? "None yet"}</span>
            <button type="button" className="btn" onClick={() => void pick()}>
              {folder ? "Change…" : "Choose…"}
            </button>
          </div>
          <small className="muted">A Google Drive or Dropbox folder your team shares. Channel history is saved there as plain files, so it stays yours. You can add it later.</small>
        </div>
        {error && <p className="field-error">{error}</p>}
        <div className="welcome-actions">
          <button className="btn primary" type="submit" disabled={!ready || busy}>
            {mode === "create" ? "Start workspace" : "Join workspace"}
          </button>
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
