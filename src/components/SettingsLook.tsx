import type { Theme } from "../types";
import type { Prefs } from "../lib/prefs";

const THEMES: [Theme, string][] = [
  ["dark", "Dark"],
  ["graphite", "Graphite"],
  ["storm", "Storm"],
  ["ash", "Ash"],
  ["fog", "Fog"],
  ["light", "Light"]
];

/** Settings > Appearance: theme, Quiet mode, density, where threads open. */
export function SettingsLook({ prefs, setPrefs }: { prefs: Prefs; setPrefs(p: Prefs): void }) {
  return (
    <section>
      <h3>Appearance</h3>
      <div className="theme-grid" role="radiogroup" aria-label="Theme">
        {THEMES.map(([id, label]) => (
          <button key={id} role="radio" aria-checked={prefs.theme === id} className={`theme-swatch t-${id}${prefs.theme === id ? " active" : ""}`} onClick={() => setPrefs({ ...prefs, theme: id })}>
            <span className="swatch" aria-hidden />
            {label}
          </button>
        ))}
      </div>
      <label className="check">
        <input type="checkbox" checked={prefs.quiet} onChange={(e) => setPrefs({ ...prefs, quiet: e.target.checked })} />
        <span>
          Quiet mode <small className="muted">Neutral avatars and no color beyond the blue dots.</small>
        </span>
      </label>
      <label className="check">
        <input type="checkbox" checked={prefs.density === "compact"} onChange={(e) => setPrefs({ ...prefs, density: e.target.checked ? "compact" : "comfortable" })} />
        <span>
          Compact <small className="muted">Tighter messages, so more fit on screen.</small>
        </span>
      </label>
      <label className="check">
        <input type="checkbox" checked={prefs.threadsInline} onChange={(e) => setPrefs({ ...prefs, threadsInline: e.target.checked })} />
        <span>
          Threads under their message <small className="muted">Instead of in a panel beside the channel.</small>
        </span>
      </label>
    </section>
  );
}
