import { useEffect, useState } from "react";
import type { ImageRef } from "../lib/images";

/** Images post large: the full file when this computer has it, the preview until then. */
function Picture({ img, imageUrl, onOpen }: { img: ImageRef; imageUrl(ref: ImageRef): Promise<string | null>; onOpen(src: string): void }) {
  const [src, setSrc] = useState(img.preview);
  useEffect(() => {
    let live = true;
    void imageUrl(img).then((u) => live && u && setSrc(u));
    return () => {
      live = false;
    };
  }, [img, imageUrl]);
  return (
    <button className="picture" onClick={() => onOpen(src)} style={{ aspectRatio: `${img.width} / ${img.height}` }} aria-label="Open image">
      <img src={src} alt="" width={img.width} height={img.height} draggable={false} />
    </button>
  );
}

export function MessageImages({ images, imageUrl }: { images: ImageRef[]; imageUrl(ref: ImageRef): Promise<string | null> }) {
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  return (
    <div className={`pictures n${Math.min(images.length, 3)}`}>
      {images.map((img) => (
        <Picture key={img.hash} img={img} imageUrl={imageUrl} onOpen={setOpen} />
      ))}
      {open && (
        <div className="lightbox" role="dialog" aria-label="Image" onClick={() => setOpen(null)}>
          <img src={open} alt="" />
        </div>
      )}
    </div>
  );
}
