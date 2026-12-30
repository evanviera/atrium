import { useState } from "react";
import type { Backend } from "../ipc";
import type { WorkspaceConfig } from "../types";
import type { Prefs } from "../lib/prefs";
import type { WorkspaceState } from "./useWorkspace";
import type { Account } from "../lib/account";
import type { Recovery } from "../lib/locks";
import { Dialog } from "./Dialog.js";
import type { IconName } from "./Icon";
import { Icon } from "./Icon.js";
import { PeopleSection } from "./PeopleSection.js";
import { SettingsLimn } from "./SettingsLimn.js";
import { SettingsLook } from "./SettingsLook.js";
import { SettingsNotify } from "./SettingsNotify.js";
import { SettingsWorkspace } from "./SettingsWorkspace.js";
import { SettingsYou } from "./SettingsYou.js";
import { TeamEmojiSettings } from "./TeamEmojiSettings.js";

export type SettingsSection = "you" | "look" | "notify" | "people" | "emoji" | "limn" | "workspace";

const SECTIONS: { id: SettingsSection; label: string; icon: IconName }[] = [
  { id: "you", label: "You", icon: "user" },
  { id: "look", label: "Appearance", icon: "sun" },
  { id: "notify", label: "Notifications", icon: "bell" },
  { id: "people", label: "People", icon: "users" },
  { id: "emoji", label: "Team emoji", icon: "smile" },
  { id: "limn", label: "Limn", icon: "layers" },
  { id: "workspace", label: "Workspace", icon: "folder" }
];

interface Props {
  /** The section it opens at. */
  start: SettingsSection;
  backend: Backend;
  ws: WorkspaceState;
  config: WorkspaceConfig;
  prefs: Prefs;
  setPrefs(p: Prefs): void;
  pairedLimn: string[];
  onUpdate(patch: Partial<WorkspaceConfig>): void;
  onLeave(): void;
  onRename?(): void;
  onClose(): void;
  account?: Account;
  onAccount(account: Account): void;
  recovery?: Recovery;
  onRecovery(r: Recovery | undefined): void;
  several: boolean;
  secret: string;
}

/** Settings: a list of sections, and the one you picked beside it. */
export function SettingsDialog({ start, backend, ws, config, prefs, setPrefs, pairedLimn, onUpdate, onLeave, onRename, onClose, account, onAccount, recovery, onRecovery, several, secret }: Props) {
  const [at, setAt] = useState(start);
  const move = (e: React.KeyboardEvent) => {
    const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? SECTIONS.length - 1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = SECTIONS[(SECTIONS.findIndex((s) => s.id === at) + step) % SECTIONS.length].id;
    setAt(next);
    e.currentTarget.querySelector<HTMLElement>(`[data-section="${next}"]`)?.focus();
  };

  return (
    <Dialog title="Settings" onClose={onClose} className="settings-dialog">
      <div className="settings-split">
        <div className="settings-nav" role="tablist" aria-label="Settings sections" aria-orientation="vertical" onKeyDown={move}>
          {SECTIONS.map((s) => (
            <button key={s.id} role="tab" data-section={s.id} aria-selected={at === s.id} tabIndex={at === s.id ? 0 : -1} className={`settings-tab${at === s.id ? " active" : ""}`} onClick={() => setAt(s.id)}>
              <Icon name={s.icon} />
              {s.label}
            </button>
          ))}
          <p className="version">Atrium {__APP_VERSION__}</p>
        </div>
        <div className="settings" role="tabpanel" aria-label={SECTIONS.find((s) => s.id === at)!.label} key={at}>
          {at === "you" && <SettingsYou ws={ws} config={config} account={account} onAccount={onAccount} recovery={recovery} onRecovery={onRecovery} several={several} secret={secret} />}
          {at === "look" && <SettingsLook prefs={prefs} setPrefs={setPrefs} />}
          {at === "notify" && <SettingsNotify backend={backend} prefs={prefs} setPrefs={setPrefs} />}
          {at === "people" && <PeopleSection backend={backend} ws={ws} config={config} account={account} secret={secret} />}
          {at === "emoji" && <TeamEmojiSettings ws={ws} />}
          {at === "limn" && <SettingsLimn backend={backend} prefs={prefs} setPrefs={setPrefs} pairedLimn={pairedLimn} />}
          {at === "workspace" && <SettingsWorkspace backend={backend} ws={ws} config={config} onUpdate={onUpdate} onLeave={onLeave} onRename={onRename} />}
        </div>
      </div>
    </Dialog>
  );
}
