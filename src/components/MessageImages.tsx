import { useEffect, useState } from "react";
import type { ImageRef } from "../lib/images";
import { MarkupEditor } from "./MarkupEditor.js";

/** Images post large: the full file when this computer has it, the preview until then. */
function Picture({ img, imageUrl, onOpen, onMarkup }: { img: ImageRef; imageUrl(ref: ImageRef): Promise<string | null>; onOpen(src: string): void; onMarkup?: (src: string) => void }) {
  const [src, setSrc] = useState(img.preview);
  useEffect(() => {
    let live = true;
    void imageUrl(img).then((u) => live && u && setSrc(u));
    return () => {
      live = false;
    };
  }, [img, imageUrl]);
  return (
    <div className="picture-wrap">
      <button className="picture" onClick={() => onOpen(src)} style={{ aspectRatio: `${img.width} / ${img.height}` }} aria-label="Open image">
        <img src={src} alt="" width={img.width} height={img.height} draggable={false} />
      </button>
      {onMarkup && img.ext !== "gif" && (
        <button className="picture-markup btn small" onClick={() => onMarkup(src)} title="Mark up and reply in the thread">
          Mark up
        </button>
      )}
    </div>
  );
}

interface Props {
  images: ImageRef[];
  imageUrl(ref: ImageRef): Promise<string | null>;
  /** Mark up an image; the flattened copy goes to the thread's composer. */
  onMarkup?: (file: File) => void;
}

export function MessageImages({ images, imageUrl, onMarkup }: Props) {
  const [open, setOpen] = useState<string | null>(null);
  const [marking, setMarking] = useState<{ src: string; img: ImageRef } | null>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  return (
    <div className={`pictures n${Math.min(images.length, 3)}`}>
      {images.map((img) => (
        <Picture key={img.hash} img={img} imageUrl={imageUrl} onOpen={setOpen} onMarkup={onMarkup && ((src) => setMarking({ src, img }))} />
      ))}
      {marking && onMarkup && (
        <MarkupEditor
          src={marking.src}
          name={`image.${marking.img.ext}`}
          doneLabel="Add to reply"
          onCancel={() => setMarking(null)}
          onDone={(file) => {
            setMarking(null);
            onMarkup(file);
          }}
        />
      )}
      {open && (
        <div className="lightbox" role="dialog" aria-label="Image" onClick={() => setOpen(null)}>
          <img src={open} alt="" />
        </div>
      )}
    </div>
  );
}
