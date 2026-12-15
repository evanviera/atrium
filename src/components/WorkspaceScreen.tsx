import { useEffect, useMemo, useState } from "react";
import type { Backend } from "../ipc";
import type { WorkspaceConfig } from "../types";
import type { Prefs } from "../lib/prefs";
import { dmPeer, dmRoom, isDm, WORKSPACE_ROOM } from "../lib/events.js";
import { displayName, slugify } from "../lib/state.js";
import { useWorkspace } from "./useWorkspace.js";
import { Sidebar } from "./Sidebar.js";
import { RoomView } from "./RoomView.js";
import { CatchUp } from "./CatchUp.js";
import { SearchView } from "./SearchView.js";
import { SettingsDialog } from "./SettingsDialog.js";
import { NewChannelDialog } from "./NewChannelDialog.js";
import { PeoplePicker } from "./PeoplePicker.js";
import type { FormeLinkTools } from "./LinkPreviews";
import { limnNames, parseLimnCard } from "../lib/formeLinks.js";

interface Props {
  backend: Backend;
  secret: string;
  config: WorkspaceConfig;
  workspaces: WorkspaceConfig[];
  prefs: Prefs;
  setPrefs(p: Prefs): void;
  onSwitch(id: string): void;
  onAddWorkspace(): void;
  onUpdate(patch: Partial<WorkspaceConfig>): void;
  onLeave(): void;
}

export const CATCH_UP = "catch-up";
export const SEARCH = "search";

export function WorkspaceScreen({ backend, secret, config, workspaces, prefs, setPrefs, onSwitch, onAddWorkspace, onUpdate, onLeave }: Props) {
  const roomKey = `atrium:room:${config.id}`;
  const [room, setRoomState] = useState<string>(() => localStorage.getItem(roomKey) ?? "general");
  const [dialog, setDialog] = useState<"settings" | "channel" | "dm" | null>(null);
  const [focus, setFocus] = useState<{ id: string; threadOf?: string; n: number } | null>(null);
  const ws = useWorkspace(
    backend,
    config,
    secret,
    prefs.notify,
    room,
    (seq) => onUpdate({ relaySeq: seq }),
    (linkTokens) => onUpdate({ linkTokens }),
    (grant) => onUpdate({ key: grant.key, epoch: grant.epoch, relaySeq: 0 })
  );
  const { view, me, publish } = ws;

  const setRoom = (r: string) => {
    localStorage.setItem(roomKey, r);
    setRoomState(r);
    setFocus(null);
  };

  // First run: send your name, and in a new workspace make #general.
  useEffect(() => {
    if (ws.loading || !ws.session || !config.setup) return;
    const setup = config.setup;
    onUpdate({ setup: undefined });
    void (async () => {
      // Another computer of someone already here: ask to be them (their computer confirms).
      if (setup.linkTo) {
        await publish({ kind: "link", room: WORKSPACE_ROOM, content: "", tags: [["as", setup.linkTo.person], ["t", setup.linkTo.token]] });
        return;
      }
      if (!view.profiles.has(me)) await publish({ kind: "profile", room: WORKSPACE_ROOM, content: setup.name });
      if (setup.createGeneral && view.channels.length === 0)
        await publish({ kind: "channel", room: WORKSPACE_ROOM, tags: [["c", "general"], ["name", "general"]], content: "Everything that isn't somewhere else." });
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ws.loading, ws.session]);

  // ⌘, (Ctrl+, on Windows) opens settings; the menu has the rest.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      if (e.key === ",") {
        e.preventDefault();
        setDialog("settings");
      }
      if (e.key.toLowerCase() === "f" && !e.shiftKey) {
        e.preventDefault();
        setRoom(SEARCH);
      }
    };
    window.addEventListener("keydown", onKey);
    const offMenu = backend.on("menu", (cmd) => {
      if (cmd === "settings") setDialog("settings");
      if (cmd === "catch-up") setRoom(CATCH_UP);
      if (cmd === "search") setRoom(SEARCH);
      if (cmd === "new-channel") setDialog("channel");
      if (cmd === "new-dm") setDialog("dm");
    });
    return () => {
      window.removeEventListener("keydown", onKey);
      offMenu();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [backend]);

  const linkTools = useMemo<FormeLinkTools>(
    () => ({
      async loadCard(id) {
        for (const folder of prefs.limnFolders) {
          const card = parseLimnCard((await backend.readText(folder, `cards/${id}.md`)) ?? "");
          if (card) return { ...card, ...limnNames(card.boardId ? await backend.readText(folder, `boards/${card.boardId}.json`) : null, card.listId) };
        }
        return null;
      },
      openLink: (url) => void backend.openLink(url)
    }),
    [backend, prefs.limnFolders]
  );

  const people = useMemo(() => [...view.profiles.values()].sort((a, b) => a.name.localeCompare(b.name)), [view.profiles]);
  const channel = view.channels.find((c) => c.id === room && !c.archived);
  const validRoom = room === CATCH_UP || room === SEARCH || !!channel || (isDm(room) && room.split(":").includes(me));
  const activeRoom = validRoom ? room : view.channels.find((c) => !c.archived)?.id ?? CATCH_UP;

  const title = channel ? `# ${channel.name}` : isDm(activeRoom) ? displayName(view, dmPeer(activeRoom, me)) : activeRoom === SEARCH ? "Search" : "Catch up";

  const createChannel = async (name: string, purpose: string) => {
    let id = slugify(name);
    for (let n = 2; view.channels.some((c) => c.id === id); n += 1) id = `${slugify(name).slice(0, 36)}-${n}`;
    await publish({ kind: "channel", room: WORKSPACE_ROOM, tags: [["c", id], ["name", name.trim()]], content: purpose.trim() });
    setRoom(id);
    setDialog(null);
  };

  return (
    <div className="app-shell">
      <Sidebar
        ws={ws}
        config={config}
        workspaces={workspaces}
        room={activeRoom}
        onRoom={setRoom}
        onNewChannel={() => setDialog("channel")}
        onNewDm={() => setDialog("dm")}
        onSettings={() => setDialog("settings")}
        onSwitch={onSwitch}
        onAddWorkspace={onAddWorkspace}
      />
      <main className="main" aria-label={title}>
        {view.members.removed.has(me) || view.members.unlinked.has(ws.device) ? (
          <div className="center-screen removed-notice" role="status">
            <p>{view.members.removed.has(me) ? `An admin removed you from ${config.name}.` : `This computer was unlinked from ${config.name}.`} Nothing new will arrive here. What's already on this computer stays.</p>
            <button className="btn" onClick={onLeave}>
              Leave workspace
            </button>
          </div>
        ) : activeRoom === CATCH_UP ? (
          <CatchUp ws={ws} onOpen={setRoom} />
        ) : activeRoom === SEARCH ? (
          <SearchView
            ws={ws}
            onOpen={(r, id, threadOf) => {
              setRoom(r);
              setFocus({ id, threadOf, n: Date.now() });
            }}
          />
        ) : (
          <RoomView key={activeRoom} ws={ws} room={activeRoom} channel={channel} people={people} title={title} focus={focus} linkTools={linkTools} />
        )}
      </main>
      {dialog === "settings" && (
        <SettingsDialog
          backend={backend}
          ws={ws}
          config={config}
          prefs={prefs}
          setPrefs={setPrefs}
          onUpdate={onUpdate}
          onLeave={onLeave}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === "channel" && <NewChannelDialog count={view.channels.filter((c) => !c.archived).length} onCreate={createChannel} onClose={() => setDialog(null)} />}
      {dialog === "dm" && (
        <PeoplePicker
          people={people}
          me={me}
          onPick={(p) => {
            setRoom(dmRoom(me, p));
            setDialog(null);
          }}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}
