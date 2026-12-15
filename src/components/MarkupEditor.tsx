import { useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import type { ImageRef } from "../lib/images";
import type { Mark, MarkTool } from "../lib/markup";
import { MARK_COLORS, nextPin, thin } from "../lib/markup.js";
import { MarkView } from "./MarkupOverlay.js";

// Snapback-style markup on an image from the chat: pen, arrow, box,
// highlight, text and numbered pins. Post sends it as a reply in the image's
// thread; the image itself is never changed.

const TOOLS: { tool: MarkTool; label: string; key: string }[] = [
  { tool: "pen", label: "Pen", key: "p" },
  { tool: "arrow", label: "Arrow", key: "a" },
  { tool: "box", label: "Box", key: "b" },
  { tool: "highlight", label: "Highlight", key: "h" },
  { tool: "text", label: "Text", key: "t" },
  { tool: "pin", label: "Pin", key: "n" }
];

/** Stroke width and text size as they look on screen, in px. */
const STROKE = 4;
const TEXT = 22;

interface Props {
  img: ImageRef;
  src: string;
  /** Marks to start from (marking up someone's markup builds on it). */
  initial?: Mark[];
  onPost(marks: Mark[]): Promise<void>;
  onCancel(): void;
}

export function MarkupEditor({ img, src, initial = [], onPost, onCancel }: Props) {
  const [marks, setMarks] = useState<Mark[]>(initial);
  const [tool, setTool] = useState<MarkTool>("pen");
  const [color, setColor] = useState(MARK_COLORS[0].color);
  const [draft, setDraft] = useState<Mark | null>(null);
  const [typing, setTyping] = useState<{ x: number; y: number; sx: number; sy: number; size: number } | null>(null);
  const [text, setText] = useState("");
  const [posting, setPosting] = useState(false);
  const svgRef = useRef<SVGSVGElement>(null);
  const added = marks.length - initial.length;

  const toImage = (e: { clientX: number; clientY: number }) => {
    const r = svgRef.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) * img.width) / r.width, y: ((e.clientY - r.top) * img.height) / r.height, scale: img.width / r.width, sx: e.clientX - r.left, sy: e.clientY - r.top };
  };

  const commitText = () => {
    if (typing && text.trim()) setMarks((m) => [...m, { t: "text", c: color, s: typing.size, p: [Math.round(typing.x), Math.round(typing.y)], text: text.trim() }]);
    setTyping(null);
    setText("");
  };

  const down = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    if (typing) return commitText();
    const { x, y, scale, sx, sy } = toImage(e);
    const s = Math.round(STROKE * scale * 10) / 10;
    if (tool === "text") {
      setTyping({ x, y, sx, sy, size: Math.round(TEXT * scale) });
      return;
    }
    if (tool === "pin") {
      setMarks((m) => [...m, { t: "pin", c: color, s, p: [Math.round(x), Math.round(y)], n: nextPin(m), text: "" }]);
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    setDraft({ t: tool, c: color, s, p: [x, y, x, y] });
  };

  const move = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!draft) return;
    const { x, y } = toImage(e);
    setDraft((d) => (d ? { ...d, p: d.t === "pen" || d.t === "highlight" ? [...d.p, x, y] : [d.p[0], d.p[1], x, y] } : d));
  };

  const up = () => {
    if (!draft) return;
    const [x1, y1] = draft.p;
    const [x2, y2] = draft.p.slice(-2);
    const tiny = Math.hypot(x2 - x1, y2 - y1) < draft.s * 2;
    if (!(tiny && (draft.t === "arrow" || draft.t === "box"))) setMarks((m) => [...m, { ...draft, p: thin(draft.p, draft.s / 2) }]);
    setDraft(null);
  };

  const undo = () => setMarks((m) => (m.length > initial.length ? m.slice(0, -1) : m));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const inField = (e.target as HTMLElement | null)?.closest("input, textarea");
      if (e.key === "Escape" && !inField) onCancel();
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z" && !inField) {
        e.preventDefault();
        undo();
      }
      if (!inField && !e.metaKey && !e.ctrlKey) {
        const t = TOOLS.find((x) => x.key === e.key.toLowerCase());
        if (t) setTool(t.tool);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const pins = marks.map((m, i) => ({ m, i })).filter(({ m, i }) => m.t === "pin" && i >= initial.length);

  return (
    <div className="markup-editor" role="dialog" aria-label="Mark up image">
      <div className="markup-bar">
        <div className="markup-tools" role="radiogroup" aria-label="Tool">
          {TOOLS.map((t) => (
            <button key={t.tool} role="radio" aria-checked={tool === t.tool} className={`btn ghost small${tool === t.tool ? " active" : ""}`} onClick={() => setTool(t.tool)} title={`${t.label} (${t.key.toUpperCase()})`}>
              {t.label}
            </button>
          ))}
        </div>
        <div className="markup-colors" role="radiogroup" aria-label="Color">
          {MARK_COLORS.map((c) => (
            <button key={c.color} role="radio" aria-checked={color === c.color} aria-label={c.name} title={c.name} className={`markup-swatch${color === c.color ? " active" : ""}`} style={{ background: c.color }} onClick={() => setColor(c.color)} />
          ))}
        </div>
        <span className="spacer" />
        <button className="btn ghost small" onClick={undo} disabled={added === 0} title="Undo (⌘Z)">
          Undo
        </button>
        <button className="btn ghost" onClick={onCancel}>
          Cancel
        </button>
        <button
          className="btn primary"
          disabled={added === 0 || posting}
          onClick={() => {
            setPosting(true);
            void onPost(marks).finally(() => setPosting(false));
          }}
        >
          Post in thread
        </button>
      </div>
      <div className="markup-main">
        <div className="markup-stage">
          <img src={src} alt="" draggable={false} />
          <svg ref={svgRef} className="markup-overlay drawing" viewBox={`0 0 ${img.width} ${img.height}`} preserveAspectRatio="none" onPointerDown={down} onPointerMove={move} onPointerUp={up} data-testid="markup-canvas">
            {marks.map((m, i) => (
              <MarkView key={i} m={m} />
            ))}
            {draft && <MarkView m={draft} />}
          </svg>
          {typing && (
            <input
              className="markup-text-input"
              style={{ left: typing.sx, top: typing.sy, color }}
              autoFocus
              value={text}
              aria-label="Text"
              placeholder="Type, then Enter"
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") commitText();
                if (e.key === "Escape") {
                  setTyping(null);
                  setText("");
                }
              }}
            />
          )}
        </div>
        {pins.length > 0 && (
          <aside className="markup-pins" aria-label="Pin notes">
            {pins.map(({ m, i }) => (
              <label key={i} className="field">
                <span>Pin {m.n}</span>
                <input value={m.text ?? ""} placeholder="What should change here?" onChange={(e) => setMarks((all) => all.map((x, k) => (k === i ? { ...x, text: e.target.value } : x)))} />
              </label>
            ))}
          </aside>
        )}
      </div>
    </div>
  );
}
