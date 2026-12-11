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
  /** First-run steps still to send once the workspace opens. */
  setup?: { name: string; createGeneral: boolean };
}

export interface AppConfig {
  workspaces: WorkspaceConfig[];
  current: string | null;
}

export type Theme = "dark" | "graphite" | "storm" | "ash" | "fog" | "light";

export type NotifyLevel = "mentions" | "all" | "none";
