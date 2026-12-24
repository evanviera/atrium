import { createContext, useContext } from "react";

/** Person -> profile picture (data: URL), for every Avatar in the workspace. */
export const PicsContext = createContext<Map<string, string>>(new Map());

/** Member colors are user content (one per person), shown unless Quiet mode is on. */
const MEMBER_COLORS = ["#5b7fbf", "#4f9a86", "#a8744f", "#8a6fb3", "#b0626e", "#6d8f4a", "#4f8aa8", "#a06a9c"]; // brand-ignore: member colors

export function memberColor(pubkey: string): string {
  return MEMBER_COLORS[parseInt(pubkey.slice(0, 4), 16) % MEMBER_COLORS.length];
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "?") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

/** People who are online, for the dots on their pictures. */
export const OnlineContext = createContext<ReadonlySet<string>>(new Set());

/** For screen readers, after the name: the dot itself is only a picture. */
export function OnlineNote({ person }: { person: string }) {
  return useContext(OnlineContext).has(person) ? <span className="sr-only">, online</span> : null;
}

/** A picture with a green dot while that person has Atrium open. */
export function AvatarOnline(props: { name: string; pubkey: string; small?: boolean }) {
  const online = useContext(OnlineContext).has(props.pubkey);
  return (
    <span className="avatar-wrap">
      <Avatar {...props} />
      {online && <span className="online-dot" title="Online" aria-hidden />}
    </span>
  );
}

export function Avatar({ name, pubkey, small, pic }: { name: string; pubkey: string; small?: boolean; pic?: string }) {
  const pics = useContext(PicsContext);
  const src = pic ?? pics.get(pubkey);
  if (src) return <img className={`avatar pic${small ? " small" : ""}`} src={src} alt="" aria-hidden />;
  return (
    <span className={`avatar${small ? " small" : ""}`} style={{ "--member-color": memberColor(pubkey) } as React.CSSProperties} aria-hidden>
      {small ? initials(name)[0] : initials(name)}
    </span>
  );
}
