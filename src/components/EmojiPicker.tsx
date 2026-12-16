import { useContext, useEffect, useMemo, useRef, useState } from "react";
import type { EmojiGroup, EmojiItem } from "../lib/emoji";
import { matchEmoji, standardEmoji } from "../lib/emoji.js";
import { REACTIONS } from "../lib/state.js";
import { Emoji, EmojiContext } from "./Emoji.js";

interface Props {
  onPick(emoji: string): void;
  onClose(): void;
  /** Where it opens from: above a composer, or beside a message. */
  className?: string;
}

/** Search, the quick six, the team's own emoji, then every standard emoji by group. */
export function EmojiPicker({ onPick, onClose, className }: Props) {
  const team = useContext(EmojiContext);
  const [groups, setGroups] = useState<EmojiGroup[]>([]);
  const [q, setQ] = useState("");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    void standardEmoji().then((g) => live && setGroups(g));
    return () => {
      live = false;
    };
  }, []);

  // Click outside or Esc closes it.
  useEffect(() => {
    const down = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && onClose();
    const key = (e: KeyboardEvent) => e.key === "Escape" && (e.stopPropagation(), onClose());
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("mousedown", down);
      document.removeEventListener("keydown", key, true);
    };
  }, [onClose]);

  const teamItems = useMemo<EmojiItem[]>(() => [...team.values()].map((t) => ({ e: `:${t.name}:`, n: t.name, url: t.url })), [team]);
  const sections = useMemo(() => {
    if (q.trim()) {
      const all = [...teamItems, ...groups.flatMap((g) => g.items)];
      return [{ name: "Results", items: matchEmoji(all, q, 120) }];
    }
    const quick: EmojiGroup = { name: "Quick", items: REACTIONS.map((e): EmojiItem => ({ e, n: e })) };
    return [quick, ...(teamItems.length ? [{ name: "Team", items: teamItems }] : []), ...groups];
  }, [q, groups, teamItems]);

  const first = sections[0]?.items[0];
  return (
    <div className={`emoji-picker ${className ?? ""}`} ref={ref} role="dialog" aria-label="Emoji">
      <input
        className="emoji-search"
        autoFocus
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Find an emoji"
        aria-label="Find an emoji"
        onKeyDown={(e) => {
          if (e.key === "Enter" && first) {
            e.preventDefault();
            onPick(first.e);
          }
        }}
      />
      <div className="emoji-scroll">
        {sections.map((s) => (
          <section key={s.name}>
            <h4>{s.name}</h4>
            <div className="emoji-grid">
              {s.items.map((it) => (
                <button key={it.e} className="emoji-cell" title={it.url ? it.e : it.n} aria-label={it.url ? it.e : it.n} onClick={() => onPick(it.e)}>
                  <Emoji e={it.e} />
                </button>
              ))}
            </div>
          </section>
        ))}
        {sections.every((s) => s.items.length === 0) && <p className="muted emoji-none">No emoji called “{q}”.</p>}
      </div>
    </div>
  );
}
