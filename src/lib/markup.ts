// Snapback-style markup drawn over an image in the chat. The image file is
// never changed: a reply carries the image again plus a "markup" tag with the
// drawing as vector JSON, in the image's own pixel coordinates.
//
//   ["markup", <image sha256>, <JSON: Mark[]>]
//
// Tools and colors follow Snapback (the suite's markup app). Colors are user
// content, not UI colors.

export type MarkTool = "pen" | "arrow" | "box" | "highlight" | "text" | "pin";

export const MARK_TOOLS: readonly MarkTool[] = ["pen", "arrow", "box", "highlight", "text", "pin"];

/** Snapback's annotation colors. */ // brand-ignore: annotation colors are user content
export const MARK_COLORS: readonly { color: string; name: string }[] = [
  { color: "#ff785a", name: "Coral" }, // brand-ignore
  { color: "#f7d774", name: "Yellow" }, // brand-ignore
  { color: "#a5d6a7", name: "Green" }, // brand-ignore
  { color: "#86bbf0", name: "Blue" }, // brand-ignore
  { color: "#c6a5e8", name: "Lavender" }, // brand-ignore
  { color: "#ffffff", name: "White" } // brand-ignore
];

export interface Mark {
  t: MarkTool;
  /** One of MARK_COLORS. */
  c: string;
  /** Stroke width in image pixels. */
  s: number;
  /** Points as [x0, y0, x1, y1, ...] in image pixels. Arrow and box: start, end. Text and pin: one point. */
  p: number[];
  /** Text marks: the words. Pins: the note. */
  text?: string;
  /** Pins: the number shown. */
  n?: number;
}

export interface Markup {
  /** sha256 of the image it's drawn on. */
  image: string;
  marks: Mark[];
}

const MAX_MARKS = 300;
const MAX_POINTS = 4000;
const MAX_JSON = 60_000;

export function markupTag(m: Markup): string[] {
  return ["markup", m.image, JSON.stringify(m.marks)];
}

function cleanMark(v: unknown): Mark | null {
  if (!v || typeof v !== "object") return null;
  const m = v as Mark;
  if (!MARK_TOOLS.includes(m.t)) return null;
  if (!MARK_COLORS.some((c) => c.color === m.c)) return null;
  if (typeof m.s !== "number" || !(m.s > 0 && m.s < 1000)) return null;
  if (!Array.isArray(m.p) || m.p.length < 2 || m.p.length % 2 || m.p.length > MAX_POINTS || !m.p.every((n) => typeof n === "number" && Number.isFinite(n))) return null;
  const out: Mark = { t: m.t, c: m.c, s: m.s, p: m.p };
  if (typeof m.text === "string") out.text = m.text.slice(0, 500);
  if (m.t === "pin") out.n = Number.isInteger(m.n) && m.n! > 0 && m.n! < 1000 ? m.n : 1;
  return out;
}

export function parseMarkupTags(tags: string[][]): Markup[] {
  const out: Markup[] = [];
  for (const t of tags) {
    if (t[0] !== "markup" || t.length < 3 || !/^[0-9a-f]{64}$/.test(t[1]) || t[2].length > MAX_JSON) continue;
    try {
      const raw = JSON.parse(t[2]);
      if (!Array.isArray(raw)) continue;
      const marks = raw.slice(0, MAX_MARKS).map(cleanMark).filter((m): m is Mark => !!m);
      if (marks.length) out.push({ image: t[1], marks });
    } catch {
      // not ours
    }
  }
  return out;
}

/** Pin notes, numbered, as the reply's text. */
export function pinNotes(marks: Mark[]): string {
  return marks
    .filter((m) => m.t === "pin")
    .sort((a, b) => (a.n ?? 0) - (b.n ?? 0))
    .map((m) => `${m.n}. ${m.text?.trim() || "Look here"}`)
    .join("\n");
}

export function nextPin(marks: Mark[]): number {
  return Math.max(0, ...marks.filter((m) => m.t === "pin").map((m) => m.n ?? 0)) + 1;
}

/** The SVG path for a freehand stroke, smoothed the way Snapback draws it. */
export function strokePath(p: number[]): string {
  if (p.length === 2) return `M${p[0]} ${p[1]}l0 0`;
  let d = `M${p[0]} ${p[1]}`;
  for (let i = 2; i < p.length - 2; i += 2) {
    const mx = (p[i] + p[i + 2]) / 2;
    const my = (p[i + 1] + p[i + 3]) / 2;
    d += `Q${p[i]} ${p[i + 1]} ${mx} ${my}`;
  }
  return `${d}L${p[p.length - 2]} ${p[p.length - 1]}`;
}

/** An arrow: the shaft and a two-line head at the end. */
export function arrowPath(p: number[], size: number): string {
  const [x1, y1, x2, y2] = [p[0], p[1], p[p.length - 2], p[p.length - 1]];
  const a = Math.atan2(y2 - y1, x2 - x1);
  const head = Math.max(14, size * 4);
  const hx = (d: number) => x2 - head * Math.cos(a + d);
  const hy = (d: number) => y2 - head * Math.sin(a + d);
  return `M${x1} ${y1}L${x2} ${y2}M${hx(-Math.PI / 6)} ${hy(-Math.PI / 6)}L${x2} ${y2}L${hx(Math.PI / 6)} ${hy(Math.PI / 6)}`;
}

/** Drop points closer than `min` to the last kept one (keeps strokes small). */
export function thin(p: number[], min: number): number[] {
  if (p.length <= 4) return p.map(Math.round);
  const out = [Math.round(p[0]), Math.round(p[1])];
  for (let i = 2; i < p.length; i += 2) {
    const last = i === p.length - 2;
    if (last || Math.hypot(p[i] - out[out.length - 2], p[i + 1] - out[out.length - 1]) >= min) out.push(Math.round(p[i]), Math.round(p[i + 1]));
  }
  return out;
}
