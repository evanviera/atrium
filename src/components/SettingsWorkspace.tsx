import { useState } from "react";
import type { Backend } from "../ipc";
import type { WorkspaceConfig } from "../types";
import type { WorkspaceState } from "./useWorkspace";
import { AGENTS_MD, manifestText, parseManifest } from "../lib/folder.js";
import { backfillFolder } from "../lib/backfill.js";

interface Props {
  backend: Backend;
  ws: WorkspaceState;
  config: WorkspaceConfig;
  onUpdate(patch: Partial<WorkspaceConfig>): void;
  onLeave(): void;
  /** Rename it for everyone. Only for the owner and admins. */
  onRename?(): void;
}

/** Settings > Workspace: the shared folder, the relay, and leaving. */
export function SettingsWorkspace({ backend, ws, config, onUpdate, onLeave, onRename }: Props) {
  const [note, setNote] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);

  const chooseFolder = async () => {
    const folder = await backend.pickFolder();
    if (!folder) return;
    const existing = parseManifest(await backend.readText(folder, "atrium.json"));
    if (existing && existing.id !== config.id) {
      setNote(`That folder holds a different workspace ("${existing.name}").`);
      return;
    }
    if (!existing) await backend.writeText(folder, "atrium.json", manifestText({ id: config.id, name: config.name, relay: config.relay }));
    await backend.writeText(folder, "AGENTS.md", AGENTS_MD);
    const n = ws.session ? await backfillFolder(backend, folder, ws.session.events.values(), ws.me) : 0;
    setNote(n ? `Saved ${n} of your messages to the folder.` : "Folder connected.");
    onUpdate({ folder });
  };

  return (
    <section>
      <h3>{config.name}</h3>
      <div className="field">
        <span>Name</span>
        <div className="folder-row">
          <span>{config.name}</span>
          {onRename && (
            <button className="btn" onClick={onRename}>
              Rename…
            </button>
          )}
        </div>
        {!onRename && <small className="muted">The owner and admins can rename it.</small>}
      </div>
      <div className="field">
        <span>Shared folder</span>
        <div className="folder-row">
          <span className={config.folder ? "folder-path" : "muted"}>{config.folder ?? "None. History is only on this computer."}</span>
          {config.folder && backend.native && (
            <button className="btn ghost" onClick={() => void backend.revealFolder(config.folder!)}>
              Show
            </button>
          )}
          <button className="btn" onClick={() => void chooseFolder()}>
            {config.folder ? "Change…" : "Choose…"}
          </button>
        </div>
        {note && <small className="muted">{note}</small>}
      </div>
      <div className="field">
        <span>Relay</span>
        <span className="muted small">
          {config.relay} · {ws.status === "live" ? "connected" : ws.status}
        </span>
      </div>
      {leaving ? (
        <div className="inline-confirm">
          <span>Leave {config.name} on this computer? The shared folder isn't touched; you can rejoin with an invite link.</span>
          <button className="btn danger small" onClick={onLeave}>
            Leave
          </button>
          <button className="btn ghost small" onClick={() => setLeaving(false)}>
            Cancel
          </button>
        </div>
      ) : (
        <button className="btn ghost" onClick={() => setLeaving(true)}>
          Leave workspace…
        </button>
      )}
    </section>
  );
}
