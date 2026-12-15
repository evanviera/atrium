import { useCallback, useEffect, useRef, useState } from "react";
import type { Mark, MarkTool, Point } from "../lib/markup";
import { constrain, defaultSize, drawMark, flatten, isMeaningful, MARK_COLORS, MARK_TOOLS, MarkHistory, nextPin, square } from "../lib/markup.js";

interface Props {
  /** Any URL the browser can load: an object URL, a data URL or a file URL. */
  src: string;
  name: string;
  /** What the finish button says, e.g. "Attach" or "Reply with markup". */
  doneLabel: string;
  onDone(file: File): void;
  onCancel(): void;
}

/** Draw over an image, Snapback-style, and hand back a flattened PNG. */
export function MarkupEditor({ src, name, doneLabel, onDone, onCancel }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [failed, setFailed] = useState(false);
  const history = useRef(new MarkHistory());
  const [, setVersion] = useState(0);
  const [tool, setTool] = useState<MarkTool>("pen");
  const [color, setColor] = useState<string>(MARK_COLORS[0].value);
  const [size, setSize] = useState(4);
  const [saving, setSaving] = useState(false);
  const drawing = useRef<Mark | null>(null);
  const bump = () => setVersion((v) => v + 1);

  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      setImage(img);
      setSize(defaultSize(img.naturalWidth, img.naturalHeight));
    };
    img.onerror = () => setFailed(true);
    img.src = src;
  }, [src]);

  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !image) return;
    const ctx = canvas.getContext("2d")!;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0);
    for (const m of history.current.marks) drawMark(ctx, m);
    if (drawing.current) drawMark(ctx, drawing.current);
  }, [image]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !image) return;
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    redraw();
  }, [image, redraw]);

  const toImage = (e: React.PointerEvent): Point => {
    const canvas = canvasRef.current!;
    const r = canvas.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * canvas.width, y: ((e.clientY - r.top) / r.height) * canvas.height };
  };

  const commit = (marks: Mark[]) => {
    history.current.commit(marks);
    bump();
    redraw();
  };

  const onDown = (e: React.PointerEvent) => {
    if (!image || e.button !== 0) return;
    const p = toImage(e);
    if (tool === "pin") {
      commit([...history.current.marks, { tool, color, size, points: [p], number: nextPin(history.current.marks) }]);
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    drawing.current = { tool, color, size, points: [p] };
    redraw();
  };

  const onMove = (e: React.PointerEvent) => {
    const m = drawing.current;
    if (!m) return;
    let p = toImage(e);
    if (m.tool === "pen" || m.tool === "highlight") m.points.push(p);
    else {
      if (e.shiftKey) p = m.tool === "arrow" ? constrain(m.points[0], p) : square(m.points[0], p);
      m.points = [m.points[0], p];
    }
    redraw();
  };

  const onUp = () => {
    const m = drawing.current;
    drawing.current = null;
    if (m && isMeaningful(m)) commit([...history.current.marks, m]);
    else redraw();
  };

  const undo = () => {
    history.current.undo();
    bump();
    redraw();
  };
  const redo = () => {
    history.current.redo();
    bump();
    redraw();
  };

  const finish = async () => {
    if (!image || saving) return;
    setSaving(true);
    try {
      onDone(await flatten(image, history.current.marks, name));
    } catch {
      setSaving(false);
      setFailed(true);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return onCancel();
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        return e.shiftKey ? redo() : undo();
      }
      if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        return redo();
      }
      if (mod && e.key === "Enter") {
        e.preventDefault();
        return void finish();
      }
      if (mod || e.altKey) return;
      const t = MARK_TOOLS.find((x) => x.key === e.key.toLowerCase());
      if (t) setTool(t.tool);
      const n = Number(e.key);
      if (n >= 1 && n <= MARK_COLORS.length) setColor(MARK_COLORS[n - 1].value);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const h = history.current;
  return (
    <div className="markup-backdrop" role="dialog" aria-modal="true" aria-label="Mark up image">
      <header className="markup-bar">
        <div className="markup-tools" role="toolbar" aria-label="Markup tools">
          {MARK_TOOLS.map((t) => (
            <button key={t.tool} className={`markup-tool${tool === t.tool ? " selected" : ""}`} aria-pressed={tool === t.tool} onClick={() => setTool(t.tool)} title={`${t.label} (${t.key.toUpperCase()})`}>
              {t.label}
            </button>
          ))}
        </div>
        <div className="markup-swatches" role="group" aria-label="Markup color">
          {MARK_COLORS.map((c, i) => (
            <button key={c.value} className={`markup-swatch${color === c.value ? " selected" : ""}`} style={{ ["--swatch" as string]: c.value }} aria-label={c.name} aria-pressed={color === c.value} title={`${c.name} (${i + 1})`} onClick={() => setColor(c.value)} />
          ))}
        </div>
        <label className="markup-size">
          Weight
          <input type="range" min={2} max={Math.max(16, size)} value={size} onChange={(e) => setSize(Number(e.target.value))} aria-label="Stroke weight" />
        </label>
        <div className="markup-history">
          <button className="btn ghost small" onClick={undo} disabled={!h.canUndo} title="Undo (Cmd/Ctrl+Z)">
            Undo
          </button>
          <button className="btn ghost small" onClick={redo} disabled={!h.canRedo} title="Redo (Shift+Cmd/Ctrl+Z)">
            Redo
          </button>
        </div>
        <div className="markup-finish">
          <button className="btn ghost small" onClick={onCancel}>
            Cancel
          </button>
          <button className="btn primary small" onClick={() => void finish()} disabled={!image || saving || h.marks.length === 0}>
            {doneLabel}
          </button>
        </div>
      </header>
      <div className="markup-stage">
        {failed ? (
          <p className="markup-note">This image couldn't be opened for markup.</p>
        ) : image ? (
          <canvas ref={canvasRef} className={`markup-canvas tool-${tool}`} data-testid="markup-canvas" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} />
        ) : (
          <p className="markup-note">Opening…</p>
        )}
      </div>
    </div>
  );
}
