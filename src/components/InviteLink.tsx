import { useState } from "react";
import type { WorkspaceConfig } from "../types";
import type { WorkspaceState } from "./useWorkspace";
import { makeInvite } from "../lib/invite.js";

/** The workspace's invite link, to copy and send to a teammate. */
export function InviteLink({ ws, config }: { ws: WorkspaceState; config: WorkspaceConfig }) {
  const [copied, setCopied] = useState(false);
  const invite = makeInvite({ id: config.id, name: config.name, key: config.key, relay: config.relay, owner: ws.view.members.owner ?? undefined, epoch: config.epoch ?? 0 });
  const copy = async () => {
    await navigator.clipboard.writeText(invite);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="field">
      <span>Invite link</span>
      <div className="folder-row">
        <code className="invite">{invite.slice(0, 48)}…</code>
        <button className="btn" onClick={() => void copy()}>
          {copied ? "Copied" : "Copy link"}
        </button>
      </div>
      <small className="muted">Anyone with this link can join and read this workspace. Share it only with your team, privately. An admin can reset it below.</small>
    </div>
  );
}
