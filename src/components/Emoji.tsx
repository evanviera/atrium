import { createContext, useContext } from "react";
import type { TeamEmoji } from "../lib/state";
import { shortcodeName } from "../lib/emoji.js";

/** The workspace's team emoji, for messages, reactions and pickers. */
export const EmojiContext = createContext<Map<string, TeamEmoji>>(new Map());

/** A reaction or picker cell: a standard emoji as text, a team emoji as its picture. */
export function Emoji({ e }: { e: string }) {
  const team = useContext(EmojiContext);
  const name = shortcodeName(e);
  const t = name ? team.get(name) : undefined;
  if (t) return <img className="emoji" src={t.url} alt={e} title={e} />;
  return <span className="emoji-char">{e}</span>;
}
