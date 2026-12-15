import type { Account } from "./lib/account";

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
}

export interface AppConfig {
  workspaces: WorkspaceConfig[];
  current: string | null;
  /** This computer's sign-in, if it has one. */
  account?: Account;
}

export type Theme = "dark" | "graphite" | "storm" | "ash" | "fog" | "light";

export type NotifyLevel = "mentions" | "all" | "none";
