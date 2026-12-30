import type { Account } from "./lib/account";
import type { Recovery } from "./lib/locks";

/** A workspace this device has joined. Kept on the device, never in the shared folder. */
export interface WorkspaceConfig {
  id: string;
  name: string;
  /** Workspace key, hex. Seals channel events on the relay. */
  key: string;
  relay: string;
  /** The shared folder, if this device has one for this workspace. */
  folder: string | null;
  /** Relay sequence of the last envelope received. */
  relaySeq: number;
  /** The person who made the workspace, when known (from the invite). */
  owner?: string;
  /** How many times the workspace key has changed (0 = the first key). */
  epoch?: number;
  /** First-run steps still to send once the workspace opens. */
  setup?: { name: string; createGeneral: boolean; linkTo?: { person: string; token: string } };
  /** Link codes this device has handed out and not seen used yet. */
  linkTokens?: string[];
  /** The secret from an invite link, until it has let this computer in (lib/locks.ts). */
  joinSecret?: string;
  /** The invite link's lock, once used, until the service has dropped it. */
  usedInvite?: string;
  /** Given this key by someone else, who may not have had the latest one. Off once a key is sealed for this computer. */
  givenKey?: boolean;
  /** Waiting for a workspace key at least this new. */
  minEpoch?: number;
  /** Keys from before the last change, until the locked copies hold the new one. */
  oldKeys?: string[];
}

export interface AppConfig {
  workspaces: WorkspaceConfig[];
  current: string | null;
  /** This computer's sign-in, if it has one. */
  account?: Account;
  /** Your recovery code, on the computers that know it. */
  recovery?: Recovery;
}

export type Theme = "dark" | "graphite" | "storm" | "ash" | "fog" | "light";

export type NotifyLevel = "mentions" | "all" | "none";
