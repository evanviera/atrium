import { useRef, useState } from "react";
import type { WorkspaceState } from "./useWorkspace";
import { WORKSPACE_ROOM } from "../lib/events.js";
import { emojiNameFrom, isEmojiName, makeEmojiPic, MAX_TEAM_EMOJI } from "../lib/emoji.js";
import { displayName } from "../lib/state.js";

/** Settings > Team emoji: everyone sees them; the owner and admins add and remove them. */
export function TeamEmojiSettings({ ws }: { ws: WorkspaceState }) {
  const { view, me } = ws;
  const admin = me === view.members.owner || view.members.admins.has(me);
  const list = [...view.emoji.values()];
  const input = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<{ url: string; name: string } | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const add = async () => {
    if (!pending) return;
    const name = pending.name.trim().toLowerCase();
    if (!isEmojiName(name)) return setNote("Use lowercase letters, numbers, - and _ (up to 32).");
    await ws.publish({ kind: "emoji", room: WORKSPACE_ROOM, content: "", tags: [["name", name], ["pic", pending.url]] });
    setPending(null);
    setNote(view.emoji.has(name) ? `Replaced :${name}:.` : null);
  };

  return (
    <section aria-label="Team emoji">
      <h3>Team emoji</h3>
      <p className="muted small">
        {admin ? `Add up to ${MAX_TEAM_EMOJI} of your own. Everyone can use them in messages and reactions as :name:.` : "Your team's own emoji. The owner and admins add them."}
      </p>
      {list.length > 0 && (
        <div className="emoji-list">
          {list.map((t) => (
            <div className="emoji-row" key={t.name}>
              <img className="emoji" src={t.url} alt="" />
              <code>:{t.name}:</code>
              <small className="muted">{displayName(view, t.by)}</small>
              {admin && (
                <button className="btn ghost small" onClick={() => void ws.publish({ kind: "emoji", room: WORKSPACE_ROOM, content: "", tags: [["name", t.name], ["off", "1"]] })}>
                  Remove
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      {admin && pending && (
        <div className="emoji-row">
          <img className="emoji" src={pending.url} alt="" />
          <input value={pending.name} onChange={(e) => setPending({ ...pending, name: e.target.value })} aria-label="Emoji name" maxLength={32} autoFocus onKeyDown={(e) => e.key === "Enter" && void add()} />
          <button className="btn primary small" onClick={() => void add()}>
            Add
          </button>
          <button className="btn ghost small" onClick={() => setPending(null)}>
            Cancel
          </button>
        </div>
      )}
      {admin && !pending && list.length < MAX_TEAM_EMOJI && (
        <button className="btn" onClick={() => input.current?.click()}>
          Add emoji…
        </button>
      )}
      <input
        ref={input}
        type="file"
        accept="image/png,image/gif,image/jpeg,image/webp"
        hidden
        data-testid="emoji-input"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          try {
            setPending({ url: await makeEmojiPic(file), name: emojiNameFrom(file.name) });
            setNote(null);
          } catch (err) {
            setNote(err instanceof Error ? err.message : String(err));
          }
        }}
      />
      {note && <p className="muted small">{note}</p>}
    </section>
  );
}
