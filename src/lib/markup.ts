// Snapback-style markup for images in chat: pen, arrows, boxes, highlights and
// numbered pins drawn over an image, then flattened into a new PNG that posts
// like any other image. The original message is never changed.

export interface Point {
  x: number;
  y: number;
}

export type MarkTool = "pen" | "arrow" | "box" | "highlight" | "pin";

export interface Mark {
  tool: MarkTool;
  color: string;
  /** Stroke weight in image pixels. */
  size: number;
  points: Point[];
  /** Pins only. */
  number?: number;
}

/** Snapback's markup colors. They are user content, not brand colors. */
export const MARK_COLORS = [
  { name: "Coral", value: "#ff785a" },
  { name: "Yellow", value: "#f7d774" },
  { name: "Green", value: "#a5d6a7" },
  { name: "Blue", value: "#86bbf0" },
  { name: "Lavender", value: "#c6a5e8" },
  { name: "White", value: "#ffffff" }
] as const;

export const MARK_TOOLS: { tool: MarkTool; label: string; key: string }[] = [
  { tool: "pen", label: "Pen", key: "b" },
  { tool: "arrow", label: "Arrow", key: "a" },
  { tool: "box", label: "Box", key: "r" },
  { tool: "highlight", label: "Highlight", key: "h" },
  { tool: "pin", label: "Numbered pin", key: "n" }
];

const MAX_UNDO = 150;

/** Undo and redo over whole lists of marks. */
export class MarkHistory {
  private past: Mark[][] = [];
  private future: Mark[][] = [];
  marks: Mark[] = [];
  get canUndo() {
    return this.past.length > 0;
  }
  get canRedo() {
    return this.future.length > 0;
  }
  commit(marks: Mark[]) {
    this.past.push(this.marks);
    if (this.past.length > MAX_UNDO) this.past.shift();
    this.marks = marks;
    this.future = [];
  }
  undo() {
    if (!this.canUndo) return;
    this.future.push(this.marks);
    this.marks = this.past.pop()!;
  }
  redo() {
    if (!this.canRedo) return;
    this.past.push(this.marks);
    this.marks = this.future.pop()!;
  }
}

/** Snap to the nearest 45° (Shift while drawing an arrow). */
export function constrain(start: Point, end: Point): Point {
  const angle = (Math.round(Math.atan2(end.y - start.y, end.x - start.x) / (Math.PI / 4)) * Math.PI) / 4;
  const d = Math.hypot(end.x - start.x, end.y - start.y);
  return { x: start.x + Math.cos(angle) * d, y: start.y + Math.sin(angle) * d };
}

/** Make a box square (Shift while drawing a box). */
export function square(start: Point, end: Point): Point {
  const s = Math.max(Math.abs(end.x - start.x), Math.abs(end.y - start.y));
  return { x: start.x + Math.sign(end.x - start.x || 1) * s, y: start.y + Math.sign(end.y - start.y || 1) * s };
}

export function nextPin(marks: Mark[]): number {
  return Math.max(0, ...marks.map((m) => m.number ?? 0)) + 1;
}

/** A stroke weight that reads the same on a phone shot and a 4K frame. */
export function defaultSize(width: number, height: number): number {
  return Math.max(3, Math.round(Math.max(width, height) / 200));
}

export function pinHalf(mark: Mark): number {
  return Math.max(14, mark.size * 4);
}

export function drawMark(ctx: CanvasRenderingContext2D, mark: Mark) {
  const [start] = mark.points;
  if (!start) return;
  const end = mark.points[mark.points.length - 1];
  ctx.save();
  ctx.strokeStyle = mark.color;
  ctx.fillStyle = mark.color;
  ctx.lineWidth = mark.size;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (mark.tool === "pen" || mark.tool === "highlight") {
    ctx.globalAlpha = mark.tool === "highlight" ? 0.32 : 1;
    ctx.lineWidth = mark.tool === "highlight" ? mark.size * 5 : mark.size;
    ctx.beginPath();
    if (mark.points.length === 1) {
      ctx.arc(start.x, start.y, ctx.lineWidth / 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.moveTo(start.x, start.y);
      for (let i = 1; i < mark.points.length - 1; i++) {
        const p = mark.points[i];
        const n = mark.points[i + 1];
        ctx.quadraticCurveTo(p.x, p.y, (p.x + n.x) / 2, (p.y + n.y) / 2);
      }
      ctx.lineTo(end.x, end.y);
      ctx.stroke();
    }
  } else if (mark.tool === "arrow") {
    const angle = Math.atan2(end.y - start.y, end.x - start.x);
    const head = Math.max(14, mark.size * 4);
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(end.x, end.y);
    ctx.moveTo(end.x - head * Math.cos(angle - Math.PI / 6), end.y - head * Math.sin(angle - Math.PI / 6));
    ctx.lineTo(end.x, end.y);
    ctx.lineTo(end.x - head * Math.cos(angle + Math.PI / 6), end.y - head * Math.sin(angle + Math.PI / 6));
    ctx.stroke();
  } else if (mark.tool === "box") {
    ctx.strokeRect(start.x, start.y, end.x - start.x, end.y - start.y);
  } else if (mark.tool === "pin") {
    const h = pinHalf(mark);
    ctx.fillRect(start.x - h, start.y - h, h * 2, h * 2);
    ctx.fillStyle = "#151719";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `bold ${h}px system-ui, sans-serif`;
    ctx.fillText(String(mark.number ?? 1), start.x, start.y + 1, h * 1.6);
  }
  ctx.restore();
}

/** A mark worth keeping: a click with the pen is a dot, but a click with a box or arrow is nothing. */
export function isMeaningful(mark: Mark): boolean {
  if (mark.tool === "pin" || mark.tool === "pen" || mark.tool === "highlight") return mark.points.length > 0;
  const [a] = mark.points;
  const b = mark.points[mark.points.length - 1];
  return !!a && Math.hypot(b.x - a.x, b.y - a.y) >= 4;
}

/** The image with its marks drawn in, at full resolution, as a PNG file. */
export async function flatten(image: CanvasImageSource & { width: number; height: number }, marks: Mark[], name: string): Promise<File> {
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(image, 0, 0);
  for (const m of marks) drawMark(ctx, m);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("Couldn't save the marked-up image.");
  return new File([blob], markedName(name), { type: "image/png" });
}

export function markedName(name: string): string {
  const base = (name || "image").replace(/\.[^.]+$/, "").replace(/ \(marked up\)$/, "");
  return `${base} (marked up).png`;
}
