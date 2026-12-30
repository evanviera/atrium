import { useState } from "react";
import type { WorkspaceState } from "./useWorkspace";
import { displayName } from "../lib/state.js";
import { isAdmin } from "../lib/members.js";
import { Avatar } from "./Avatar.js";
import { InviteLink } from "./InviteLink.js";
import type { WorkspaceConfig } from "../types";
import type { Backend } from "../ipc";
import type { Account } from "../lib/account";
import { inviteByEmail, normalizeEmail } from "../lib/account.js";
import { makeJoinLink } from "../lib/invite.js";
import { dropLocks, INVITE_DAYS, lockPub, newInviteSecret, putLock } from "../lib/locks.js";

// Settings > People: who's here, who runs it, removing someone (which also
// changes the workspace key) and resetting the invite link.

interface Props {
  backend: Backend;
  ws: WorkspaceState;
  config: WorkspaceConfig;
  account?: Account;
  secret: string;
}

type Confirm = { kind: "remove"; person: string } | { kind: "reset" } | null;

export function PeopleSection({ backend, ws, config, account, secret }: Props) {
  const workspaceName = config.name;
  const { view, me } = ws;
  const [email, setEmail] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const memberEmails = new Set(view.emails.values());
  const pending = [...view.members.invited].filter((e) => !memberEmails.has(e)).sort();

  /** The link for the invite just made. Only its public half is kept, so it can't be shown again later. */
  const [link, setLink] = useState<{ email: string; url: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const owner = view.members.owner ?? undefined;

  const copy = async (url: string) => {
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  /** Invite an email, with a link that gets them in even when nobody is
   *  online. The link's secret goes only through this computer and the admin's
   *  own message, never our server. Null when the server couldn't keep the lock. */
  const inviteWithLink = async (to: string): Promise<string | null> => {
    const lockedWith = newInviteSecret();
    const pub = lockPub("invite", config.id, lockedWith);
    const kept = account!.relay === config.relay && (await putLock(account!, secret, { pub, key: config.key, epoch: config.epoch ?? 0, email: to }).catch(() => false));
    const before = members.inviteLocks.get(to);
    await ws.session!.member([kept ? ["invite", to, pub] : ["invite", to]]);
    if (before) void dropLocks(config.relay, config.key, [before]).catch(() => {});
    return kept ? makeJoinLink({ id: config.id, name: config.name, relay: config.relay, owner, email: to, secret: lockedWith }) : null;
  };

  const invite = async () => {
    const to = normalizeEmail(email);
    if (!to || !account || !ws.session) return;
    setNote(null);
    setLink(null);
    const url = await inviteWithLink(to);
    if (url) setLink({ email: to, url });
    try {
      await inviteByEmail(account, secret, to, { id: config.id, name: config.name, relay: config.relay, owner }, view.profiles.get(me)?.name ?? account.email, !!url);
      setNote(url ? null : `Invited ${to}. They get an email; when they sign in to Atrium with it, a teammate's computer lets them in once one is online.`);
      setEmail("");
    } catch (e) {
      setNote(`Saved the invite, but the email didn't go out: ${e instanceof Error ? e.message : e} ${url ? "Send them the link yourself." : `Tell ${to} to sign in to Atrium with that address.`}`);
    }
  };

  const newLink = async (to: string) => {
    setNote(null);
    const url = await inviteWithLink(to);
    if (url) setLink({ email: to, url });
    else setNote("Couldn't make a link. Check your connection and try again.");
  };

  const cancelInvite = async (to: string) => {
    const pub = members.inviteLocks.get(to);
    if (link?.email === to) setLink(null);
    await ws.session?.member([["uninvite", to]]);
    if (pub) await dropLocks(config.relay, config.key, [pub]).catch(() => {});
  };

  const mail = (l: { email: string; url: string }) =>
    backend.openLink(`mailto:${encodeURIComponent(l.email)}?subject=${encodeURIComponent(`Join ${config.name} on Atrium`)}&body=${encodeURIComponent(`Get Atrium at https://forme.md, then open this link to join ${config.name}:\n\n${l.url}\n`)}`);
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
            {link && (
              <div className="invite-ready" role="group" aria-label={`Invite link for ${link.email}`}>
                <span>Send {link.email} this link</span>
                <div className="folder-row">
                  <code className="invite">{link.url}</code>
                  <button className="btn primary" onClick={() => void copy(link.url)}>
                    {copied ? "Copied" : "Copy their link"}
                  </button>
                  <button className="btn" onClick={() => void mail(link)}>
                    Email it
                  </button>
                </div>
                <small className="muted">
                  It gets them in right away, even when nobody is online. It works once, only for {link.email}, for {INVITE_DAYS} days. We emailed them the invite without it, because Atrium's server never sees the link.
                </small>
              </div>
            )}
            {pending.length > 0 && (
              <ul className="member-list">
                {pending.map((p) => (
                  <li key={p} data-testid="invited">
                    <span className="member-name muted">{p}</span>
                    <span className="muted small">Invited</span>
                    <span className="member-actions">
                      <button className="btn ghost small" disabled={!live || busy} title="Any link you sent them before stops working" onClick={() => void run(() => newLink(p))}>
                        New link
                      </button>
                      <button className="btn ghost small" disabled={!live || busy} onClick={() => void run(() => cancelInvite(p))}>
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
