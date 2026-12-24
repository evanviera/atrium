import { useState } from "react";
import type { Backend } from "../ipc";
import { QuietSettings } from "./QuietSettings.js";
import { PicSetting } from "./PicSetting.js";
import { StatusSetting } from "./StatusSetting.js";
import { TeamEmojiSettings } from "./TeamEmojiSettings.js";
import type { NotifyLevel, Theme, WorkspaceConfig } from "../types";
import type { Prefs } from "../lib/prefs";
import type { WorkspaceState } from "./useWorkspace";
import { WORKSPACE_ROOM } from "../lib/events.js";
import { AGENTS_MD, manifestText, parseManifest } from "../lib/folder.js";
import { makeInvite } from "../lib/invite.js";
import { backfillFolder } from "../lib/backfill.js";
import { Dialog } from "./Dialog.js";
import { PeopleSection } from "./PeopleSection.js";
import { SignIn } from "./SignIn.js";
import type { Account } from "../lib/account";

interface Props {
  backend: Backend;
  ws: WorkspaceState;
  config: WorkspaceConfig;
  prefs: Prefs;
  setPrefs(p: Prefs): void;
  /** Limn folders found through Forme pairing (Limn open on this computer). */
  pairedLimn: string[];
  onUpdate(patch: Partial<WorkspaceConfig>): void;
  onLeave(): void;
  onClose(): void;
  account?: Account;
  onAccount(account: Account): void;
  secret: string;
}

const THEMES: [Theme, string][] = [
  ["dark", "Dark"],
  ["graphite", "Graphite"],
  ["storm", "Storm"],
  ["ash", "Ash"],
  ["fog", "Fog"],
  ["light", "Light"]
];

const NOTIFY: [NotifyLevel, string][] = [
  ["mentions", "Direct messages and @mentions"],
  ["all", "Every message"],
  ["none", "Nothing"]
];

export function SettingsDialog({ backend, ws, config, prefs, setPrefs, pairedLimn, onUpdate, onLeave, onClose, account, onAccount, secret }: Props) {
  const [signingIn, setSigningIn] = useState(false);
  const myName = ws.view.profiles.get(ws.me)?.name ?? "";
  const [name, setName] = useState(myName);
  const [copied, setCopied] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [linkCode, setLinkCode] = useState<string | null>(null);
  const [linkCopied, setLinkCopied] = useState(false);
  const [testSent, setTestSent] = useState(false);
  const myDevices = ws.view.devices.get(ws.me) ?? [];
  const otherDevices = myDevices.filter((d) => d !== ws.device);
  const [unlinking, setUnlinking] = useState<string | null>(null);
  const keyInfo = { owner: ws.view.members.owner ?? undefined, epoch: config.epoch ?? 0 };

  const makeLinkCode = async () => {
    if (!ws.session) return;
    const code = makeInvite({ id: config.id, name: config.name, key: config.key, relay: config.relay, ...keyInfo, link: { person: ws.me, personName: myName || "You", token: ws.session.newLinkToken() } });
    setLinkCode(code);
    await navigator.clipboard.writeText(code);
    setLinkCopied(true);
    setTimeout(() => setLinkCopied(false), 2000);
  };
  const invite = makeInvite({ id: config.id, name: config.name, key: config.key, relay: config.relay, ...keyInfo });

  const saveName = () => {
    if (name.trim() && name.trim() !== myName) void ws.publish({ kind: "profile", room: WORKSPACE_ROOM, content: name.trim() });
  };

  const copy = async () => {
    await navigator.clipboard.writeText(invite);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const addLimnFolder = async () => {
    const folder = await backend.pickFolder();
    if (folder && !prefs.limnFolders.includes(folder)) setPrefs({ ...prefs, limnFolders: [...prefs.limnFolders, folder] });
  };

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
    <Dialog title="Settings" onClose={onClose} wide>
      <div className="dialog-body settings">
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
            {unlinking && <small className="muted">That computer stops getting anything new here, and the invite link changes. Messages already on it stay there.</small>}
            {linkCode && <small className="muted">Link code copied. On your other computer, open Atrium, choose Join with an invite and paste it. It works once, and only while this computer is online or next opens Atrium.</small>}
          </div>
        </section>

        <section>
          <h3>Appearance</h3>
          <div className="theme-grid" role="radiogroup" aria-label="Theme">
            {THEMES.map(([id, label]) => (
              <button key={id} role="radio" aria-checked={prefs.theme === id} className={`theme-swatch t-${id}${prefs.theme === id ? " active" : ""}`} onClick={() => setPrefs({ ...prefs, theme: id })}>
                <span className="swatch" aria-hidden />
                {label}
              </button>
            ))}
          </div>
          <label className="check">
            <input type="checkbox" checked={prefs.quiet} onChange={(e) => setPrefs({ ...prefs, quiet: e.target.checked })} />
            <span>
              Quiet mode <small className="muted">Neutral avatars and no color beyond the blue dots.</small>
            </span>
          </label>
          <label className="check">
            <input type="checkbox" checked={prefs.density === "compact"} onChange={(e) => setPrefs({ ...prefs, density: e.target.checked ? "compact" : "comfortable" })} />
            <span>
              Compact <small className="muted">Tighter messages, so more fit on screen.</small>
            </span>
          </label>
          <label className="check">
            <input type="checkbox" checked={prefs.threadsInline} onChange={(e) => setPrefs({ ...prefs, threadsInline: e.target.checked })} />
            <span>
              Threads under their message <small className="muted">Instead of in a panel beside the channel.</small>
            </span>
          </label>
        </section>

        <section>
          <h3>Notify me about</h3>
          {NOTIFY.map(([id, label]) => (
            <label key={id} className="check">
              <input type="radio" name="notify" checked={prefs.notify === id} onChange={() => setPrefs({ ...prefs, notify: id })} />
              <span>{label}</span>
            </label>
          ))}
          <QuietSettings prefs={prefs} setPrefs={setPrefs} />
          <label className="check">
            <input type="checkbox" checked={prefs.morningCatchUp} onChange={(e) => setPrefs({ ...prefs, morningCatchUp: e.target.checked })} />
            <span>
              Start each day with Catch up <small className="muted">The first time you open Atrium each day, if anything happened.</small>
            </span>
          </label>
          <div className="folder-row">
            <small className="muted">
              {testSent ? "On its way. Switch to another app to see it pop up." : "See how a notification looks on this computer."}
            </small>
            <button
              className="btn"
              disabled={testSent}
              onClick={() => {
                setTestSent(true);
                // A moment's wait: your computer only pops up notifications from apps you're not using.
                setTimeout(() => {
                  void backend.notify("Atrium", "Notifications are on. A direct message or an @mention will look like this.");
                  setTestSent(false);
                }, 5000);
              }}
            >
              Send a test
            </button>
          </div>
          <p className="muted small-note">
            Your Mac's Focus and Windows' Do not disturb hold Atrium's notifications back too. Not seeing any? Check Atrium in System Settings › Notifications (Mac) or Settings › System › Notifications (Windows).
          </p>
        </section>

        <TeamEmojiSettings ws={ws} />

        <section aria-label="Limn">
          <h3>Limn</h3>
          <div className="field">
            <span>Limn workspaces on this computer</span>
            {pairedLimn.map((f) => (
              <div className="folder-row" key={f}>
                <span className="folder-path">{f}</span>
                <small className="muted">From Limn</small>
              </div>
            ))}
            {prefs.limnFolders
              .filter((f) => !pairedLimn.includes(f))
              .map((f) => (
                <div className="folder-row" key={f}>
                  <span className="folder-path">{f}</span>
                  <button className="btn ghost small" onClick={() => setPrefs({ ...prefs, limnFolders: prefs.limnFolders.filter((x) => x !== f) })}>
                    Remove
                  </button>
                </div>
              ))}
            <div className="folder-row">
              <small className="muted">
                Atrium finds the workspaces Limn has open here, so pasted card links show the card, kept up to date. Card updates post to a channel once someone picks one in that workspace's Limn Settings.
              </small>
              <button className="btn" onClick={() => void addLimnFolder()}>
                Add…
              </button>
            </div>
          </div>
        </section>

        <PeopleSection ws={ws} config={config} account={account} secret={secret} />

        <section>
          <h3>{config.name}</h3>
          <div className="field">
            <span>Invite link</span>
            <div className="folder-row">
              <code className="invite">{invite.slice(0, 48)}…</code>
              <button className="btn" onClick={() => void copy()}>
                {copied ? "Copied" : "Copy link"}
              </button>
            </div>
            <small className="muted">Anyone with this link can join and read this workspace. Share it only with your team, privately. An admin can reset it under People.</small>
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
        <p className="muted small version">Atrium {__APP_VERSION__}</p>
      </div>
    </Dialog>
  );
}
