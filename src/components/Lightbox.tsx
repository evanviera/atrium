import { useEffect, useState } from "react";
import type { ImageRef } from "../lib/images";
import type { Mark } from "../lib/markup";
import { Icon } from "./Icon.js";
import { MarkupOverlay } from "./MarkupOverlay.js";

export interface Shot {
  img: ImageRef;
  /** The message it was posted in. */
  message: string;
  marks: Mark[];
}

interface Props {
  shots: Shot[];
  start: number;
  imageUrl(ref: ImageRef): Promise<string | null>;
  onClose(): void;
  onMarkup?(shot: Shot, src: string): void;
  /** Show the message the picture was posted in. */
  onGoTo?(shot: Shot): void;
}

/** The full-size viewer: ← and → move through the room's pictures, a click
 *  (or Z) switches between fitting the window and actual size. */
export function Lightbox({ shots, start, imageUrl, onClose, onMarkup, onGoTo }: Props) {
  const [i, setI] = useState(Math.max(0, Math.min(start, shots.length - 1)));
  const [actual, setActual] = useState(false);
  const shot = shots[i];
  const [src, setSrc] = useState(shot?.img.preview ?? "");

  useEffect(() => {
    if (!shot) return;
    let live = true;
    setSrc(shot.img.preview);
    void imageUrl(shot.img).then((u) => live && u && setSrc(u));
    return () => {
      live = false;
    };
  }, [shot, imageUrl]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight" && i < shots.length - 1) setI(i + 1);
      else if (e.key === "ArrowLeft" && i > 0) setI(i - 1);
      else if (e.key.toLowerCase() === "z") setActual((a) => !a);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [i, shots.length, onClose]);

  if (!shot) return null;
  const stop = (e: React.MouseEvent) => e.stopPropagation();
  return (
    <div className={`lightbox${actual ? " actual" : ""}`} role="dialog" aria-label="Image" onClick={onClose}>
      <div className="lightbox-bar" onClick={stop}>
        {shots.length > 1 && (
          <span className="lightbox-nav">
            <button className="icon-btn" disabled={i === 0} onClick={() => setI(i - 1)} aria-label="Previous picture" title="Previous (←)">
              <Icon name="chevron-left" />
            </button>
            <span className="muted">
              {i + 1} of {shots.length}
            </span>
            <button className="icon-btn" disabled={i === shots.length - 1} onClick={() => setI(i + 1)} aria-label="Next picture" title="Next (→)">
              <Icon name="chevron-right" />
            </button>
          </span>
        )}
        <button className="btn ghost small" onClick={() => setActual((a) => !a)} title="Z">
          {actual ? "Fit" : "Actual size"}
        </button>
        {onGoTo && (
          <button className="btn ghost small" onClick={() => onGoTo(shot)}>
            Go to message
          </button>
        )}
        {onMarkup && (
          <button className="btn" onClick={() => onMarkup(shot, src)}>
            Mark up
          </button>
        )}
        <button className="icon-btn" onClick={onClose} aria-label="Close" title="Close (Esc)">
          <Icon name="x" />
        </button>
      </div>
      <div
        className="lightbox-scroll"
        onClick={(e) => {
          e.stopPropagation();
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="lightbox-frame" onClick={(e) => (e.stopPropagation(), setActual((a) => !a))} style={actual ? { width: shot.img.width, height: shot.img.height } : undefined}>
          <img src={src} alt="" width={shot.img.width} height={shot.img.height} />
          <MarkupOverlay marks={shot.marks} width={shot.img.width} height={shot.img.height} />
        </div>
      </div>
    </div>
  );
}
