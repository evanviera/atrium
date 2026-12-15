import { useCallback, useEffect, useState } from "react";
import type { Backend } from "./ipc";
import { getBackend } from "./ipc.js";
import type { AppConfig, WorkspaceConfig } from "./types";
import type { Prefs } from "./lib/prefs";
import { applyPrefs, loadPrefs, savePrefs } from "./lib/prefs.js";
import { Welcome } from "./components/Welcome.js";
import { WorkspaceScreen } from "./components/WorkspaceScreen.js";
import { UpdateBar } from "./components/UpdateBar.js";

export default function App() {
  const [backend, setBackend] = useState<Backend | null>(null);
  const [secret, setSecret] = useState("");
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [prefs, setPrefsState] = useState<Prefs>(loadPrefs);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => applyPrefs(prefs), [prefs]);

  // Links in messages open in the browser (or the Forme app they belong to), never in Atrium's window.
  useEffect(() => {
    if (!backend) return;
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a) return;
      e.preventDefault();
      void backend.openLink(a.getAttribute("href")!);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [backend]);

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
