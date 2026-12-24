import { useEffect, useState } from "react";
import type { ImageRef } from "../lib/images";
import type { Mark, Markup } from "../lib/markup";
import { pictureSize } from "../lib/images.js";
import { MarkupOverlay } from "./MarkupOverlay.js";

/** Images post large: the full file when this computer has it, the preview until then. */
function Picture({ img, marks, fit, imageUrl, onOpen, onDragOut }: { img: ImageRef; marks: Mark[]; fit: "contain" | "cover"; imageUrl(ref: ImageRef): Promise<string | null>; onOpen(): void; onDragOut?(): void }) {
  const [src, setSrc] = useState(img.preview);
  useEffect(() => {
    let live = true;
    void imageUrl(img).then((u) => live && u && setSrc(u));
    return () => {
      live = false;
    };
  }, [img, imageUrl]);
  return (
    <button
      className="picture"
      onClick={onOpen}
      draggable={!!onDragOut}
      onDragStart={(e) => {
        if (!onDragOut) return;
        e.preventDefault();
        onDragOut();
      }}
      style={{ width: pictureSize(img).width, aspectRatio: `${img.width} / ${img.height}` }}
      aria-label={marks.length ? "Open marked-up image" : "Open image"}
    >
      <img src={src} alt="" draggable={false} />
      {marks.length > 0 && <MarkupOverlay marks={marks} width={img.width} height={img.height} fit={fit} />}
    </button>
  );
}

interface Props {
  images: ImageRef[];
  markup?: Markup[];
  imageUrl(ref: ImageRef): Promise<string | null>;
  /** Open the room's viewer at this picture. */
  onOpen(img: ImageRef): void;
  /** Drag the full file out to another app. */
  onDragOut?(img: ImageRef): void;
}

export function MessageImages({ images, markup = [], imageUrl, onOpen, onDragOut }: Props) {
  const marksFor = (img: ImageRef) => markup.filter((m) => m.image === img.hash).flatMap((m) => m.marks);
  const fit = images.length > 1 ? "cover" : "contain";
  return (
    <div className={`pictures n${Math.min(images.length, 3)}`}>
      {images.map((img) => (
        <Picture key={img.hash} img={img} marks={marksFor(img)} fit={fit} imageUrl={imageUrl} onOpen={() => onOpen(img)} onDragOut={onDragOut && (() => onDragOut(img))} />
      ))}
    </div>
  );
}
