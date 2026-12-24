import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { WorkspaceView } from "../lib/state";
import { displayName, liveStatus } from "../lib/state.js";
import { ago, clockIn, differentClock, myTimeZone, untilText } from "../lib/time.js";
import { AvatarOnline, OnlineContext } from "./Avatar.js";

/** Opens a person's card from any name or picture in the workspace. */
export const PersonContext = createContext<(person: string, at: DOMRect) => void>(() => {});

export function usePerson() {
  return useContext(PersonContext);
}

/** A clickable name or picture that opens the person's card. */
export function PersonButton({ person, className, children, label }: { person: string; className?: string; children: React.ReactNode; label: string }) {
  const open = usePerson();
  return (
    <button type="button" className={`person-btn${className ? ` ${className}` : ""}`} aria-label={label} onClick={(e) => open(person, e.currentTarget.getBoundingClientRect())}>
      {children}
    </button>
  );
}

interface Props {
  view: WorkspaceView;
  me: string;
  person: string;
  at: DOMRect;
  onMessage(person: string): void;
  onClose(): void;
}

/** Picture, name, status, their local time, email and role, and Message. */
export function PersonCard({ view, me, person, at, onMessage, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: at.left, top: at.bottom + 6 });
  const p = view.profiles.get(person);
  const name = displayName(view, person);
  const status = liveStatus(p);
  const mine = myTimeZone();
  const role = view.members.owner === person ? "Owner" : view.members.admins.has(person) ? "Admin" : null;
  const seen = view.lastSeen.get(person);
  const online = useContext(OnlineContext).has(person);

  useLayoutEffect(() => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const top = at.bottom + 6 + r.height > window.innerHeight - 8 ? Math.max(8, at.top - r.height - 6) : at.bottom + 6;
    setPos({ left: Math.max(8, Math.min(at.left, window.innerWidth - r.width - 8)), top });
  }, [at]);

  useEffect(() => {
    const down = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && onClose();
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    const t = setTimeout(() => window.addEventListener("mousedown", down), 0);
    window.addEventListener("keydown", key);
    return () => {
      clearTimeout(t);
      window.removeEventListener("mousedown", down);
      window.removeEventListener("keydown", key);
    };
  }, [onClose]);

  return (
    <div className="person-card" role="dialog" aria-label={name} ref={ref} style={pos}>
      <div className="person-card-head">
        <span className="person-card-pic">
          <AvatarOnline name={name} pubkey={person} />
        </span>
        <div>
          <div className="person-card-name">
            {name}
            {person === me && <span className="muted"> (you)</span>}
          </div>
          {(role || online) && <div className="muted">{[role, online && "Online"].filter(Boolean).join(" · ")}</div>}
        </div>
      </div>
      {status && (
        <p className="person-card-status">
          {status}
          {p?.status?.until ? <span className="muted"> · {untilText(p.status.until)}</span> : null}
        </p>
      )}
      <dl className="person-card-facts">
        {p?.tz && (
          <>
            <dt>Local time</dt>
            <dd>
              {clockIn(p.tz)}
              {differentClock(p.tz, mine) && <span className="muted"> · {p.tz.split("/").pop()!.replace(/_/g, " ")}</span>}
            </dd>
          </>
        )}
        {view.emails.get(person) && (
          <>
            <dt>Email</dt>
            <dd>{view.emails.get(person)}</dd>
          </>
        )}
        {seen && person !== me && !online && (
          <>
            <dt>Last around</dt>
            <dd>{ago(seen)}</dd>
          </>
        )}
      </dl>
      <button
        className="btn primary small"
        onClick={() => {
          onClose();
          onMessage(person);
        }}
      >
        {person === me ? "Notes to self" : "Message"}
      </button>
    </div>
  );
}
