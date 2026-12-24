import { useState } from "react";
import type { WorkspaceState } from "./useWorkspace";
import { displayName } from "../lib/state.js";
import { isAdmin } from "../lib/members.js";
import { Avatar } from "./Avatar.js";
import { InviteLink } from "./InviteLink.js";
import type { WorkspaceConfig } from "../types";
import type { Account } from "../lib/account";
import { inviteByEmail, normalizeEmail } from "../lib/account.js";

// Settings > People: who's here, who runs it, removing someone (which also
// changes the workspace key) and resetting the invite link.

interface Props {
  ws: WorkspaceState;
  config: WorkspaceConfig;
  account?: Account;
  secret: string;
}

type Confirm = { kind: "remove"; person: string } | { kind: "reset" } | null;

export function PeopleSection({ ws, config, account, secret }: Props) {
  const workspaceName = config.name;
  const { view, me } = ws;
  const [email, setEmail] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const memberEmails = new Set(view.emails.values());
  const pending = [...view.members.invited].filter((e) => !memberEmails.has(e)).sort();

  const invite = async () => {
    const to = normalizeEmail(email);
    if (!to || !account || !ws.session) return;
    setNote(null);
    await ws.session.member([["invite", to]]);
    try {
      await inviteByEmail(account, secret, to, { id: config.id, name: config.name, relay: config.relay, owner: view.members.owner ?? undefined }, view.profiles.get(me)?.name ?? account.email);
      setNote(`Invited ${to}. They get an email; when they sign in to Atrium with it, they're let in.`);
      setEmail("");
    } catch (e) {
      setNote(`Saved the invite, but the email didn't go out: ${e instanceof Error ? e.message : e} Tell ${to} to sign in to Atrium with that address.`);
    }
  };
  const { members } = view;
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [busy, setBusy] = useState(false);
  const iAmAdmin = isAdmin(members, me);
  const iAmOwner = members.owner === me;
  const live = ws.status === "live";
  const people = [...view.profiles.values()].sort((a, b) => (a.pubkey === me ? -1 : b.pubkey === me ? 1 : a.name.localeCompare(b.name)));

  const run = async (fn: () => Promise<void> | undefined) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  };

  const role = (p: string) => (p === members.owner ? "Owner" : members.admins.has(p) ? "Admin" : "");

  return (
    <section aria-label="People">
      <h3>People</h3>
      <ul className="member-list">
        {people.map((p) => (
          <li key={p.pubkey} data-testid="member">
            <Avatar name={p.name} pubkey={p.pubkey} small />
            <span className="member-name">
              {p.name}
              {p.pubkey === me && <span className="muted"> (you)</span>}
            </span>
            <span className="muted small">{role(p.pubkey)}</span>
            <span className="member-actions">
              {iAmOwner && p.pubkey !== me && (
                <button className="btn ghost small" disabled={!live || busy} onClick={() => void run(() => ws.session?.member([["admin", p.pubkey, members.admins.has(p.pubkey) ? "0" : "1"]]))}>
                  {members.admins.has(p.pubkey) ? "Remove admin" : "Make admin"}
                </button>
              )}
              {iAmAdmin && p.pubkey !== me && p.pubkey !== members.owner && (
                <button className="btn ghost small" disabled={!live || busy} onClick={() => setConfirm({ kind: "remove", person: p.pubkey })}>
                  Remove…
                </button>
              )}
            </span>
          </li>
        ))}
      </ul>
      <InviteLink ws={ws} config={config} />
      {iAmAdmin &&
        (account ? (
          <div className="field">
            <span>Invite by email</span>
            <div className="folder-row">
              <input type="email" aria-label="Invite by email" value={email} onChange={(e) => setEmail(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void run(invite)} placeholder="teammate@studio.com" />
              <button className="btn" disabled={!normalizeEmail(email) || !live || busy} onClick={() => void run(invite)}>
                Invite
              </button>
            </div>
            {note && <small className="muted">{note}</small>}
            {pending.length > 0 && (
              <ul className="member-list">
                {pending.map((p) => (
                  <li key={p} data-testid="invited">
                    <span className="member-name muted">{p}</span>
                    <span className="muted small">Invited</span>
                    <span className="member-actions">
                      <button className="btn ghost small" disabled={!live || busy} onClick={() => void run(() => ws.session?.member([["uninvite", p]]))}>
                        Cancel invite
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <small className="muted">Sign in (under You) to invite people by email.</small>
        ))}
      {confirm?.kind === "remove" && (
        <div className="inline-confirm" role="alertdialog" aria-label="Remove person">
          <span>
            Remove {displayName(view, confirm.person)} from {workspaceName}? They won't see anything new here, and everyone moves to a new invite link on their own. Atrium can't take back the shared folder, so also remove them from it in Drive or Dropbox.
          </span>
          <button className="btn danger small" disabled={busy} onClick={() => void run(() => ws.session?.member([["remove", confirm.person]]))}>
            Remove
          </button>
          <button className="btn ghost small" onClick={() => setConfirm(null)}>
            Cancel
          </button>
        </div>
      )}
      {view.removedProfiles.length > 0 && (
        <div className="field">
          <span>Removed</span>
          <ul className="member-list">
            {view.removedProfiles.map((p) => (
              <li key={p.pubkey} data-testid="removed-member">
                <Avatar name={p.name} pubkey={p.pubkey} small />
                <span className="member-name muted">{p.name}</span>
                <span className="member-actions">
                  {iAmAdmin && (
                    <button className="btn ghost small" disabled={!live || busy} onClick={() => void run(() => ws.session?.member([["restore", p.pubkey]]))}>
                      Add back
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
          {iAmAdmin && <small className="muted">To add someone back, also send them a new invite link.</small>}
        </div>
      )}
      {iAmAdmin &&
        (confirm?.kind === "reset" ? (
          <div className="inline-confirm" role="alertdialog" aria-label="Reset invite link">
            <span>Make a new invite link? The old one stops working. Everyone here moves over on their own.</span>
            <button className="btn small" disabled={busy} onClick={() => void run(() => ws.session?.changeKey())}>
              Reset
            </button>
            <button className="btn ghost small" onClick={() => setConfirm(null)}>
              Cancel
            </button>
          </div>
        ) : (
          <div className="folder-row">
            <small className="muted">{live ? "If an invite link was shared by mistake, reset it." : "Connect to the relay to change who's here."}</small>
            <button className="btn ghost" disabled={!live || busy} onClick={() => setConfirm({ kind: "reset" })}>
              Reset invite link…
            </button>
          </div>
        ))}
    </section>
  );
}
