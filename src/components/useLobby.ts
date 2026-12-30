import { useEffect, useRef } from "react";
import type { WorkspaceConfig } from "../types";
import type { WorkspaceState } from "./useWorkspace";
import { joinAnswer, LobbyClient, mayJoin } from "../lib/lobby.js";

/** While a workspace is open and connected, let in computers that signed in
 *  and were invited (or belong to someone already here): answer their
 *  request in the lobby with the workspace key, sealed for them. */
export function useLobbyHost(ws: WorkspaceState, config: WorkspaceConfig, secret: string) {
  const state = useRef({ ws, config });
  state.current = { ws, config };
  const live = ws.status === "live" && !!ws.session;
  useEffect(() => {
    if (!live) return;
    const answered = new Map<string, number>();
    const lobby = new LobbyClient(config.relay, config.id, secret, (e) => {
      const { ws: w, config: c } = state.current;
      const session = w.session;
      // Removed or unlinked: this computer's key is an old one, and it isn't its place to let anyone in.
      if (!session || session.view.members.removed.has(session.person) || session.view.members.unlinked.has(session.me)) return;
      if (!mayJoin(e, session.view, session.relayKey)) return;
      // One answer per computer every few seconds is plenty, however many requests it sends.
      if (Date.now() - (answered.get(e.pubkey) ?? 0) < 5000) return;
      answered.set(e.pubkey, Date.now());
      lobby.send(joinAnswer(secret, e.pubkey, c.key, c.epoch ?? 0));
    });
    return () => lobby.stop();
  }, [live, config.relay, config.id, config.key, secret]);
}
