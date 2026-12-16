import { useRef, useState } from "react";
import type { WorkspaceState } from "./useWorkspace";
import { WORKSPACE_ROOM } from "../lib/events.js";
import { makePic } from "../lib/pic.js";
import { Avatar } from "./Avatar.js";

/** Settings > You: your picture, or your initials on your color. */
export function PicSetting({ ws }: { ws: WorkspaceState }) {
  const me = ws.view.profiles.get(ws.me);
  const name = me?.name ?? "You";
  const input = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState<string | null>(null);
  const set = (pic: string) => void ws.publish({ kind: "profile", room: WORKSPACE_ROOM, content: name, tags: [["pic", pic]] });
  return (
    <div className="field">
      <span>Picture</span>
      <div className="folder-row pic-row">
        <Avatar name={name} pubkey={ws.me} />
        <button className="btn" onClick={() => input.current?.click()}>
          {me?.pic ? "Change…" : "Choose…"}
        </button>
        {me?.pic && (
          <button className="btn ghost" onClick={() => set("")}>
            Remove
          </button>
        )}
        <input
          ref={input}
          type="file"
          accept="image/png,image/jpeg,image/gif,image/webp"
          hidden
          data-testid="pic-input"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            try {
              set(await makePic(file));
              setNote(null);
            } catch (err) {
              setNote(err instanceof Error ? err.message : String(err));
            }
          }}
        />
      </div>
      {note && <small className="muted">{note}</small>}
    </div>
  );
}
