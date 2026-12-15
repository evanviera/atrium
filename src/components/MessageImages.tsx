import { useEffect, useState } from "react";
import type { ImageRef } from "../lib/images";
import type { Mark, Markup } from "../lib/markup";
import { MarkupOverlay } from "./MarkupOverlay.js";

/** Images post large: the full file when this computer has it, the preview until then. */
function Picture({ img, marks, fit, imageUrl, onOpen }: { img: ImageRef; marks: Mark[]; fit: "contain" | "cover"; imageUrl(ref: ImageRef): Promise<string | null>; onOpen(src: string): void }) {
  const [src, setSrc] = useState(img.preview);
  useEffect(() => {
    let live = true;
    void imageUrl(img).then((u) => live && u && setSrc(u));
    return () => {
      live = false;
    };
  }, [img, imageUrl]);
  return (
    <button className="picture" onClick={() => onOpen(src)} style={{ aspectRatio: `${img.width} / ${img.height}` }} aria-label={marks.length ? "Open marked-up image" : "Open image"}>
      <img src={src} alt="" width={img.width} height={img.height} draggable={false} />
      {marks.length > 0 && <MarkupOverlay marks={marks} width={img.width} height={img.height} fit={fit} />}
    </button>
  );
}

interface Props {
  images: ImageRef[];
  markup?: Markup[];
  imageUrl(ref: ImageRef): Promise<string | null>;
  /** Open the markup editor on an image (with any marks already on it). */
  onMarkup?(img: ImageRef, src: string, marks: Mark[]): void;
}

export function MessageImages({ images, markup = [], imageUrl, onMarkup }: Props) {
  const [open, setOpen] = useState<{ img: ImageRef; src: string } | null>(null);
  const marksFor = (img: ImageRef) => markup.filter((m) => m.image === img.hash).flatMap((m) => m.marks);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  const fit = images.length > 1 ? "cover" : "contain";
  return (
    <div className={`pictures n${Math.min(images.length, 3)}`}>
      {images.map((img) => (
        <Picture key={img.hash} img={img} marks={marksFor(img)} fit={fit} imageUrl={imageUrl} onOpen={(src) => setOpen({ img, src })} />
      ))}
      {open && (
        <div className="lightbox" role="dialog" aria-label="Image" onClick={() => setOpen(null)}>
          {onMarkup && (
            <div className="lightbox-bar">
              <button
                className="btn"
                onClick={(e) => {
                  e.stopPropagation();
                  onMarkup(open.img, open.src, marksFor(open.img));
                  setOpen(null);
                }}
              >
                Mark up
              </button>
            </div>
          )}
          <div className="lightbox-frame">
            <img src={open.src} alt="" />
            <MarkupOverlay marks={marksFor(open.img)} width={open.img.width} height={open.img.height} />
          </div>
        </div>
      )}
    </div>
  );
}
