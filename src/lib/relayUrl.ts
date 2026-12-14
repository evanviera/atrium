/** The relay new workspaces use. The browser build talks to the dev relay. */
export const DEFAULT_RELAY: string =
  (import.meta.env.VITE_RELAY_URL as string | undefined) ?? ("__TAURI_INTERNALS__" in window ? "wss://atrium-relay.forme.md" : "ws://127.0.0.1:8787");
