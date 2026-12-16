import { useCallback, useEffect, useState } from "react";
import type { Backend } from "./ipc";
import { getBackend } from "./ipc.js";
import type { AppConfig, WorkspaceConfig } from "./types";
import type { Prefs } from "./lib/prefs";
import { applyPrefs, loadPrefs, savePrefs } from "./lib/prefs.js";
import { Welcome } from "./components/Welcome.js";
import { WorkspaceScreen } from "./components/WorkspaceScreen.js";
import { UpdateBar } from "./components/UpdateBar.js";
import type { MessageLink } from "./lib/messageLinks";
import { parseMessageLink } from "./lib/messageLinks.js";

export default function App() {
  const [backend, setBackend] = useState<Backend | null>(null);
  const [secret, setSecret] = useState("");
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [prefs, setPrefsState] = useState<Prefs>(loadPrefs);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** A message link to open (clicked in Atrium, or opened from outside). */
  const [jump, setJump] = useState<(MessageLink & { n: number }) | null>(null);

  useEffect(() => applyPrefs(prefs), [prefs]);

  // A link to a message in a workspace on this computer opens it here.
  const openMessage = useCallback((url: string): boolean => {
    const link = parseMessageLink(url);
    if (!link) return false;
    setConfig((c) => {
      if (!c || !c.workspaces.some((w) => w.id === link.workspace)) return c;
      setJump({ ...link, n: Date.now() });
      if (c.current === link.workspace) return c;
      const next = { ...c, current: link.workspace };
      void backend?.saveConfig(next);
      return next;
    });
    return true;
  }, [backend]);

  // Links in messages open in the browser (or the Forme app they belong to), never in Atrium's window.
  useEffect(() => {
    if (!backend) return;
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a) return;
      e.preventDefault();
      const href = a.getAttribute("href")!;
      if (!openMessage(href)) void backend.openLink(href);
    };
    document.addEventListener("click", onClick);
    const off = backend.on("open-link", (url) => void openMessage(url));
    void backend.takeLink().then((url) => url && openMessage(url));
    return () => {
      document.removeEventListener("click", onClick);
      off();
    };
  }, [backend, openMessage]);

  useEffect(() => {
    void (async () => {
      try {
        const b = await getBackend();
        const [s, c] = await Promise.all([b.deviceSecret(), b.loadConfig()]);
        setBackend(b);
        setSecret(s);
        setConfig(c);
      } catch (e) {
        setError(String(e));
      }
    })();
  }, []);

  const setPrefs = useCallback((p: Prefs) => {
    savePrefs(p);
    setPrefsState(p);
  }, []);

  const save = useCallback(
    (next: AppConfig) => {
      setConfig(next);
      void backend?.saveConfig(next);
    },
    [backend]
  );

  const updateWorkspace = useCallback(
    (id: string, patch: Partial<WorkspaceConfig>) => {
      setConfig((c) => {
        if (!c) return c;
        const next = { ...c, workspaces: c.workspaces.map((w) => (w.id === id ? { ...w, ...patch } : w)) };
        void backend?.saveConfig(next);
        return next;
      });
    },
    [backend]
  );

  if (error) return <div className="center-screen">Atrium couldn't start. {error}</div>;
  if (!backend || !config) return <div className="center-screen" />;

  const current = config.workspaces.find((w) => w.id === config.current) ?? config.workspaces[0];

  const onJoined = (ws: WorkspaceConfig) => {
    const others = config.workspaces.filter((w) => w.id !== ws.id);
    save({ ...config, workspaces: [...others, ws], current: ws.id });
    setAdding(false);
  };

  return (
    <>
      {!current || adding ? (
        <Welcome backend={backend} secret={secret} account={config.account} onAccount={(account) => save({ ...config, account })} known={config.workspaces.filter((w) => w.key).map((w) => w.id)} onDone={onJoined} onCancel={current ? () => setAdding(false) : undefined} />
      ) : (
        <WorkspaceScreen
          key={current.id}
          backend={backend}
          secret={secret}
          config={current}
          account={config.account}
          onAccount={(account) => save({ ...config, account })}
          workspaces={config.workspaces}
          prefs={prefs}
          setPrefs={setPrefs}
          jump={jump?.workspace === current.id ? jump : null}
          onSwitch={(id) => save({ ...config, current: id })}
          onAddWorkspace={() => setAdding(true)}
          onUpdate={(patch) => updateWorkspace(current.id, patch)}
          onLeave={() => {
            const rest = config.workspaces.filter((w) => w.id !== current.id);
            save({ ...config, workspaces: rest, current: rest[0]?.id ?? null });
          }}
        />
      )}
      <UpdateBar backend={backend} />
    </>
  );
}
