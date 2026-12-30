import { useEffect, useMemo, useRef, useState } from "react";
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
import type { SettingsSection } from "./SettingsDialog";
import { SettingsDialog } from "./SettingsDialog.js";
import { NewChannelDialog } from "./NewChannelDialog.js";
import { PeoplePicker } from "./PeoplePicker.js";
import type { FormeLinkTools } from "./LinkPreviews";
import { limnNames, parseLimnCard } from "../lib/formeLinks.js";
import type { Account } from "../lib/account";
import { rememberWorkspace } from "../lib/account.js";
import { JoinWaiting } from "./JoinWaiting.js";
import type { Recovery } from "../lib/locks";
import { useLobbyHost } from "./useLobby.js";
import { useLocks } from "./useLocks.js";
import { usePairing } from "./usePairing.js";
import { QuickSwitcher } from "./QuickSwitcher.js";
import { RenameWorkspace } from "./RenameWorkspace.js";
import { OnlineContext, PicsContext } from "./Avatar.js";
import { EmojiContext } from "./Emoji.js";
import { SavedView } from "./SavedView.js";
import type { MessageLink } from "../lib/messageLinks";
import type { MenuAt } from "./ContextMenu";
import { ContextMenu } from "./ContextMenu.js";
import { PersonCard, PersonContext } from "./PersonCard.js";
import { ThreadsView } from "./ThreadsView.js";
import { PeopleView } from "./PeopleView.js";
import { EmptyState } from "./EmptyState.js";
import { FirstRun } from "./FirstRun.js";
import { useShell } from "./useShell.js";
import { Popups } from "./Popups.js";
import { setWelcomed, welcomed } from "../lib/personal.js";
import { isAdmin } from "../lib/members.js";

interface Props {
  backend: Backend;
  secret: string;
  config: WorkspaceConfig;
  account?: Account;
  onAccount(account: Account): void;
  recovery?: Recovery;
  onRecovery(r: Recovery | undefined): void;
  workspaces: WorkspaceConfig[];
  prefs: Prefs;
  setPrefs(p: Prefs): void;
  /** A message link to open in this workspace. */
  jump?: (MessageLink & { n: number }) | null;
  onSwitch(id: string): void;
  onAddWorkspace(): void;
  onUpdate(patch: Partial<WorkspaceConfig>): void;
  onLeave(): void;
}

export const CATCH_UP = "catch-up";
export const SEARCH = "search";
export const SAVED = "saved";
export const THREADS = "threads";
export const PEOPLE = "people";
const VIEWS = [CATCH_UP, SEARCH, SAVED, THREADS, PEOPLE];

export function WorkspaceScreen(props: Props) {
  const { config, secret, account, recovery, onRecovery, onUpdate, onLeave } = props;
  // Joined by signing in: no key yet.
  if (!config.key) return <JoinWaiting config={config} secret={secret} account={account} recovery={recovery} onRecovery={onRecovery} onKey={onUpdate} onCancel={onLeave} />;
  return <OpenWorkspace {...props} />;
}

function OpenWorkspace({ backend, secret, config, account, onAccount, recovery, onRecovery, workspaces, prefs, setPrefs, jump, onSwitch, onAddWorkspace, onUpdate, onLeave }: Props) {
  const roomKey = `atrium:room:${config.id}`;
  const [room, setRoomState] = useState<string>(() => localStorage.getItem(roomKey) ?? "general");
  const [dialog, setDialog] = useState<"settings" | "channel" | "dm" | "switch" | "rename" | null>(null);
  const [section, setSection] = useState<SettingsSection>("you");
  const openSettings = (at: SettingsSection = "you") => {
    setSection(at);
    setDialog("settings");
  };
  const [focus, setFocus] = useState<{ id: string; threadOf?: string; n: number } | null>(null);
  const ws = useWorkspace(
    backend,
    config,
    secret,
    prefs,
    room,
    (seq) => onUpdate({ relaySeq: seq }),
    (linkTokens) => onUpdate({ linkTokens }),
    (grant) => onUpdate({ key: grant.key, epoch: grant.epoch, relaySeq: 0, givenKey: undefined, oldKeys: [...(config.oldKeys ?? []), config.key].slice(-10) })
  );
  const { view, me, publish } = ws;
  useLobbyHost(ws, config, secret);
  useLocks(ws, config, secret, account, recovery, onUpdate, onRecovery);
  // Limn on this computer: its vault folders (for previews) and the updates it posts here.
  const shell = useShell(ws, config.id, prefs, room, (r) => setRoom(r), CATCH_UP);
  const [roomMenu, setRoomMenu] = useState<MenuAt | null>(null);
  const [person, setPerson] = useState<{ id: string; at: DOMRect } | null>(null);
  const showPerson = useMemo(() => (id: string, at: DOMRect) => setPerson({ id, at }), []);
  const [firstRun, setFirstRun] = useState(() => !welcomed(config.id) && !config.setup?.linkTo);
  const pairedLimn = usePairing(backend, ws, config, workspaces);
  const limnFolders = useMemo(() => [...new Set([...pairedLimn, ...prefs.limnFolders])], [pairedLimn, prefs.limnFolders]);

  const setRoom = (r: string) => {
    localStorage.setItem(roomKey, r);
    setRoomState(r);
    setFocus(null);
  };
  const openAt = (r: string, id: string, threadOf?: string) => {
    setRoom(r);
    setFocus({ id, threadOf, n: Date.now() });
  };

  // A message link: go to its room and show it.
  useEffect(() => {
    if (jump) openAt(jump.room, jump.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jump?.n]);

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
      const acct = account && account.relay === config.relay ? [["acct", JSON.stringify(account.att)]] : [];
      if (!view.profiles.has(me) || acct.length) await publish({ kind: "profile", room: WORKSPACE_ROOM, content: setup.name || view.profiles.get(me)?.name || "Someone", tags: acct });
      if (setup.createGeneral && view.channels.length === 0)
        await publish({ kind: "channel", room: WORKSPACE_ROOM, tags: [["c", "general"], ["name", "general"]], content: "Everything that isn't somewhere else." });
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ws.loading, ws.session]);

  // Signed in: tie this computer's profile here to the email (once the relay's
  // key is known), and keep the workspace on the account's list for new computers.
  const tied = useRef(false);
  useEffect(() => {
    const s = ws.session;
    if (!account || account.relay !== config.relay || !s?.relayKey || ws.loading || config.setup || tied.current || ws.status !== "live") return;
    tied.current = true;
    if (view.emails.get(me) !== account.email) void publish({ kind: "profile", room: WORKSPACE_ROOM, content: view.profiles.get(me)?.name ?? "Someone", tags: [["acct", JSON.stringify(account.att)]] });
    void rememberWorkspace(account, secret, { id: config.id, name: config.name, relay: config.relay, owner: view.members.owner ?? undefined }).catch(() => {});
  });

  // An admin renamed the workspace: this computer's list follows, and so do
  // invites, the account's list and the card other Forme apps read.
  const renamed = view.members.name;
  useEffect(() => {
    if (!renamed || renamed === config.name) return;
    onUpdate({ name: renamed });
    if (account && account.relay === config.relay) void rememberWorkspace(account, secret, { id: config.id, name: renamed, relay: config.relay, owner: view.members.owner ?? undefined }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [renamed, config.name]);
  const rename = isAdmin(view.members, me) && !ws.loading ? () => setDialog("rename") : undefined;

  // ⌘, (Ctrl+, on Windows) opens settings; the menu has the rest.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      if (e.key === ",") {
        e.preventDefault();
        openSettings();
      }
      if (e.key.toLowerCase() === "f" && !e.shiftKey) {
        e.preventDefault();
        setRoom(SEARCH);
      }
      if (e.key.toLowerCase() === "k") {
        e.preventDefault();
        setDialog("switch");
      }
    };
    window.addEventListener("keydown", onKey);
    const offMenu = backend.on("menu", (cmd) => {
      if (cmd === "settings") openSettings();
      if (cmd === "catch-up") setRoom(CATCH_UP);
      if (cmd === "search") setRoom(SEARCH);
      if (cmd === "saved") setRoom(SAVED);
      if (cmd === "jump") setDialog("switch");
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
        for (const folder of limnFolders) {
          const card = parseLimnCard((await backend.readText(folder, `cards/${id}.md`)) ?? "");
          if (card) return { ...card, ...limnNames(card.boardId ? await backend.readText(folder, `boards/${card.boardId}.json`) : null, card.listId) };
        }
        return null;
      },
      loadBoard: (id, folder) => backend.locusBoard(id, folder),
      loadReview: (project, media) => backend.cernoItem(project, media),
      openLink: (url) => void backend.openLink(url)
    }),
    [backend, limnFolders]
  );

  const people = useMemo(() => [...view.profiles.values()].sort((a, b) => a.name.localeCompare(b.name)), [view.profiles]);
  const pics = useMemo(() => new Map([...view.profiles.values()].filter((p) => p.pic).map((p) => [p.pubkey, p.pic!])), [view.profiles]);
  const channel = view.channels.find((c) => c.id === room && !c.archived);
  const validRoom = VIEWS.includes(room) || !!channel || (isDm(room) && room.split(":").includes(me));
  const activeRoom = validRoom ? room : view.channels.find((c) => !c.archived)?.id ?? CATCH_UP;

  const title = channel ? `# ${channel.name}` : isDm(activeRoom) ? displayName(view, dmPeer(activeRoom, me)) : activeRoom === SEARCH ? "Search" : activeRoom === SAVED ? "Saved" : activeRoom === THREADS ? "Threads" : activeRoom === PEOPLE ? "People" : "Catch up";

  const createChannel = async (name: string, purpose: string) => {
    let id = slugify(name);
    for (let n = 2; view.channels.some((c) => c.id === id); n += 1) id = `${slugify(name).slice(0, 36)}-${n}`;
    await publish({ kind: "channel", room: WORKSPACE_ROOM, tags: [["c", id], ["name", name.trim()]], content: purpose.trim() });
    setRoom(id);
    setDialog(null);
  };

  return (
    <PicsContext.Provider value={pics}>
    <OnlineContext.Provider value={ws.online}>
    <PersonContext.Provider value={showPerson}>
    <EmojiContext.Provider value={view.emoji}>
    <div className="app-shell">
      <Sidebar
        ws={ws}
        config={config}
        workspaces={workspaces}
        room={activeRoom}
        onRoom={setRoom}
        onNewChannel={() => setDialog("channel")}
        onNewDm={() => setDialog("dm")}
        onSettings={() => openSettings()}
        onInvite={() => openSettings("people")}
        onFolder={() => openSettings("workspace")}
        onSwitch={onSwitch}
        onAddWorkspace={onAddWorkspace}
        onRename={rename}
        layout={shell.layout}
        onLayout={shell.setLayout}
        threads={shell.threads}
        onRoomMenu={(r, x, y) => setRoomMenu(shell.roomMenu(r, x, y))}
      />
      <main className="main" aria-label={title}>
        {view.members.removed.has(me) || view.members.unlinked.has(ws.device) ? (
          <div className="center-screen" role="status">
            <EmptyState icon="user" title={view.members.removed.has(me) ? `An admin removed you from ${config.name}.` : `This computer was unlinked from ${config.name}.`} action={{ label: "Leave workspace", onClick: onLeave }}>
              Nothing new will arrive here. What's already on this computer stays.
            </EmptyState>
          </div>
        ) : activeRoom === CATCH_UP ? (
          <CatchUp ws={ws} onOpen={setRoom} greeting={shell.greeting} />
        ) : activeRoom === SEARCH ? (
          <SearchView ws={ws} onOpen={openAt} />
        ) : activeRoom === SAVED ? (
          <SavedView ws={ws} onOpen={openAt} />
        ) : activeRoom === THREADS ? (
          <ThreadsView ws={ws} onOpen={(r, id) => openAt(r, id, id)} />
        ) : activeRoom === PEOPLE ? (
          <PeopleView ws={ws} onMessage={(p) => setRoom(dmRoom(me, p))} onInvite={() => openSettings("people")} />
        ) : (
          <RoomView key={activeRoom} ws={ws} room={activeRoom} channel={channel} people={people} title={title} focus={focus} linkTools={linkTools} threadsInline={prefs.threadsInline} starred={shell.layout.starred.includes(activeRoom)} onStar={() => shell.toggleStar(activeRoom)} onInvite={() => openSettings("people")} />
        )}
      </main>
      <Popups
        popups={ws.popups}
        view={view}
        onOpen={(p) => {
          ws.dismissPopup(p.key);
          openAt(p.room, p.id);
        }}
        onDismiss={ws.dismissPopup}
      />
      {roomMenu && <ContextMenu at={roomMenu} onClose={() => setRoomMenu(null)} />}
      {person && <PersonCard view={view} me={me} person={person.id} at={person.at} onMessage={(p) => setRoom(dmRoom(me, p))} onClose={() => setPerson(null)} />}
      {firstRun && !dialog && !ws.loading && (
        <FirstRun
          name={config.name}
          recovery={!!account && !recovery && !view.recovery.has(me)}
          onClose={() => {
            setWelcomed(config.id);
            setFirstRun(false);
          }}
        />
      )}
      {dialog === "settings" && (
        <SettingsDialog
          start={section}
          backend={backend}
          ws={ws}
          config={config}
          prefs={prefs}
          setPrefs={setPrefs}
          pairedLimn={pairedLimn}
          onUpdate={onUpdate}
          onLeave={onLeave}
          onRename={rename}
          account={account}
          onAccount={onAccount}
          recovery={recovery}
          onRecovery={onRecovery}
          several={workspaces.length > 1}
          secret={secret}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === "rename" && <RenameWorkspace name={config.name} folder={!!config.folder} onRename={async (name) => ws.session?.rename(name)} onClose={() => setDialog(null)} />}
      {dialog === "switch" && (
        <QuickSwitcher
          ws={ws}
          onPick={(r) => {
            setRoom(r);
            setDialog(null);
          }}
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
    </EmojiContext.Provider>
    </PersonContext.Provider>
    </OnlineContext.Provider>
    </PicsContext.Provider>
  );
}
