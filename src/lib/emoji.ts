// Emoji: any standard emoji in messages and reactions, plus the team's own
// emoji (":name:"), which admins add. A team emoji is a small picture that
// rides inside its signed "emoji" event, so it shows everywhere at once.

export interface EmojiItem {
  /** The emoji itself, or ":name:" for a team emoji. */
  e: string;
  /** Words to search by. */
  n: string;
  /** Team emoji only: the picture. */
  url?: string;
}

export interface EmojiGroup {
  name: string;
  items: EmojiItem[];
}

export const MAX_TEAM_EMOJI = 50;
export const MAX_EMOJI_PIC_CHARS = 24_000;
const NAME = /^[a-z0-9_-]{1,32}$/;
const SHORTCODE = /^:([a-z0-9_-]{1,32}):$/;

export function isEmojiName(name: string): boolean {
  return NAME.test(name);
}

/** ":party_parrot:" -> "party_parrot". */
export function shortcodeName(s: string): string | null {
  return SHORTCODE.exec(s)?.[1] ?? null;
}

/** One standard emoji (with its modifiers and joiners), nothing else. */
export function isUnicodeEmoji(s: string): boolean {
  if (!s || s.length > 32 || /\s/.test(s)) return false;
  return /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|[#*0-9]️?⃣)/u.test(s) && /^[\p{Extended_Pictographic}\p{Emoji_Component}\p{Emoji_Modifier}‍️⃣\p{Regional_Indicator}]+$/u.test(s);
}

/** What a reaction may be: a standard emoji, or a team emoji's ":name:". */
export function isReaction(s: string): boolean {
  return isUnicodeEmoji(s) || shortcodeName(s) !== null;
}

export function isEmojiPic(url: string): boolean {
  return url.length <= MAX_EMOJI_PIC_CHARS && /^data:image\/(webp|png|gif|jpeg);base64,[A-Za-z0-9+/=]+$/.test(url);
}

let groups: Promise<EmojiGroup[]> | null = null;

/** The standard set, grouped (loaded the first time a picker opens). */
export function standardEmoji(): Promise<EmojiGroup[]> {
  groups ??= import("unicode-emoji-json/data-by-group.json").then((m) => {
    const data = (m.default ?? m) as { name: string; emojis: { emoji: string; name: string }[] }[];
    return data.filter((g) => g.name !== "Component").map((g) => ({ name: g.name, items: g.emojis.map((x) => ({ e: x.emoji, n: x.name })) }));
  });
  return groups;
}

/** Items whose name has a word starting with each word of the query. */
export function matchEmoji(items: EmojiItem[], query: string, limit = Infinity): EmojiItem[] {
  const words = query.toLowerCase().replace(/[:_]/g, " ").split(/\s+/).filter(Boolean);
  if (!words.length) return items.slice(0, limit);
  const out: EmojiItem[] = [];
  for (const it of items) {
    const name = it.n.toLowerCase().replace(/[_-]/g, " ").split(/\s+/);
    if (words.every((w) => name.some((p) => p.startsWith(w)))) out.push(it);
    if (out.length >= limit) break;
  }
  return out;
}

/** Make a team emoji's picture: fit in 64px, transparent kept (PNG/WebP). */
export async function makeEmojiPic(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("Pick a PNG, GIF, JPEG or WebP picture.");
  const bitmap = await createImageBitmap(file);
  try {
    for (const size of [64, 48, 32]) {
      const scale = Math.min(1, size / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      let url = canvas.toDataURL("image/webp", 0.9);
      if (!url.startsWith("data:image/webp")) url = canvas.toDataURL("image/png");
      if (url.length <= MAX_EMOJI_PIC_CHARS) return url;
    }
  } finally {
    bitmap.close();
  }
  throw new Error("That picture is too big for an emoji. Try a simpler one.");
}

/** A name from a file name: "Party Parrot.gif" -> "party_parrot". */
export function emojiNameFrom(fileName: string): string {
  return fileName.replace(/\.[^.]*$/, "").toLowerCase().replace(/[^a-z0-9_-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 32);
}
