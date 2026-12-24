import { useState } from "react";
import type { Profile } from "../lib/state";
import { AvatarOnline } from "./Avatar.js";
import { Dialog } from "./Dialog.js";

export function PeoplePicker({ people, me, onPick, onClose }: { people: Profile[]; me: string; onPick(pubkey: string): void; onClose(): void }) {
  const [q, setQ] = useState("");
  const list = people.filter((p) => p.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <Dialog title="New direct message" onClose={onClose}>
      <div className="dialog-body">
        <input className="search" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find someone" aria-label="Find someone" onKeyDown={(e) => e.key === "Enter" && list[0] && onPick(list[0].pubkey)} />
        <ul className="people-list">
          {list.map((p) => (
            <li key={p.pubkey}>
              <button onClick={() => onPick(p.pubkey)}>
                <AvatarOnline name={p.name} pubkey={p.pubkey} small />
                <span>{p.pubkey === me ? `${p.name} (you)` : p.name}</span>
              </button>
            </li>
          ))}
          {list.length === 0 && <li className="muted">No one by that name yet. Share an invite link from Settings.</li>}
        </ul>
      </div>
    </Dialog>
  );
}
