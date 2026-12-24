import type { WorkspaceState } from "./useWorkspace";
import { liveStatus } from "../lib/state.js";
import { ago, clockIn, differentClock, myTimeZone, untilText } from "../lib/time.js";
import { AvatarOnline } from "./Avatar.js";
import { Icon } from "./Icon.js";
import { PersonButton } from "./PersonCard.js";

/** Everyone in the workspace: role, status, local time and when they were last around. */
export function PeopleView({ ws, onMessage, onInvite }: { ws: WorkspaceState; onMessage(person: string): void; onInvite(): void }) {
  const { view, me } = ws;
  const mine = myTimeZone();
  const people = [...view.profiles.values()].sort((a, b) => (a.pubkey === me ? -1 : b.pubkey === me ? 1 : a.name.localeCompare(b.name)));
  const role = (p: string) => (view.members.owner === p ? "Owner" : view.members.admins.has(p) ? "Admin" : "");
  return (
    <section className="room search-view">
      <header className="room-head">
        <div className="room-title">
          <h1>People</h1>
          <p className="room-purpose">
            {people.length} {people.length === 1 ? "person" : "people"} in this workspace.
          </p>
        </div>
        <button className="btn" onClick={onInvite}>
          <Icon name="plus" />
          Invite people
        </button>
      </header>
      <div className="messages people-page">
        {people.map((p) => {
          const status = liveStatus(p);
          const seen = view.lastSeen.get(p.pubkey);
          return (
            <div className="people-row" key={p.pubkey}>
              <PersonButton person={p.pubkey} label={`${p.name}'s card`}>
                <AvatarOnline name={p.name} pubkey={p.pubkey} />
              </PersonButton>
              <span className="people-body">
                <span className="people-name">
                  {p.name}
                  {p.pubkey === me && <span className="muted"> (you)</span>}
                  {role(p.pubkey) && <span className="people-role">{role(p.pubkey)}</span>}
                </span>
                <span className="muted">
                  {[
                    status && `${status}${p.status?.until ? ` ${untilText(p.status.until)}` : ""}`,
                    p.tz && differentClock(p.tz, mine) ? `${clockIn(p.tz)} there` : null,
                    ws.online.has(p.pubkey) ? "Online" : p.pubkey !== me && seen ? `last around ${ago(seen)}` : null
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </span>
              <button className="btn ghost small" onClick={() => onMessage(p.pubkey)}>
                Message
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}
