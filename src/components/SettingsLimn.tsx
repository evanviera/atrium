import type { Backend } from "../ipc";
import type { Prefs } from "../lib/prefs";

interface Props {
  backend: Backend;
  prefs: Prefs;
  setPrefs(p: Prefs): void;
  /** Limn folders found through Forme pairing (Limn open on this computer). */
  pairedLimn: string[];
}

/** Settings > Limn: the Limn workspaces whose cards Atrium can preview. */
export function SettingsLimn({ backend, prefs, setPrefs, pairedLimn }: Props) {
  const addLimnFolder = async () => {
    const folder = await backend.pickFolder();
    if (folder && !prefs.limnFolders.includes(folder)) setPrefs({ ...prefs, limnFolders: [...prefs.limnFolders, folder] });
  };

  return (
    <section aria-label="Limn">
      <h3>Limn</h3>
      <div className="field">
        <span>Limn workspaces on this computer</span>
        {pairedLimn.map((f) => (
          <div className="folder-row" key={f}>
            <span className="folder-path">{f}</span>
            <small className="muted">From Limn</small>
          </div>
        ))}
        {prefs.limnFolders
          .filter((f) => !pairedLimn.includes(f))
          .map((f) => (
            <div className="folder-row" key={f}>
              <span className="folder-path">{f}</span>
              <button className="btn ghost small" onClick={() => setPrefs({ ...prefs, limnFolders: prefs.limnFolders.filter((x) => x !== f) })}>
                Remove
              </button>
            </div>
          ))}
        <div className="folder-row">
          <small className="muted">
            Atrium finds the workspaces Limn has open here, so pasted card links show the card, kept up to date. Card updates post to a channel once someone picks one in that workspace's Limn Settings.
          </small>
          <button className="btn" onClick={() => void addLimnFolder()}>
            Add…
          </button>
        </div>
      </div>
    </section>
  );
}
