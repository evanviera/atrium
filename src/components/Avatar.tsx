/** Member colors are user content (one per person), shown unless Quiet mode is on. */
const MEMBER_COLORS = ["#5b7fbf", "#4f9a86", "#a8744f", "#8a6fb3", "#b0626e", "#6d8f4a", "#4f8aa8", "#a06a9c"]; // brand-ignore: member colors

export function memberColor(pubkey: string): string {
  return MEMBER_COLORS[parseInt(pubkey.slice(0, 4), 16) % MEMBER_COLORS.length];
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "?") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

export function Avatar({ name, pubkey, small }: { name: string; pubkey: string; small?: boolean }) {
  return (
    <span className={`avatar${small ? " small" : ""}`} style={{ "--member-color": memberColor(pubkey) } as React.CSSProperties} aria-hidden>
      {initials(name)}
    </span>
  );
}
