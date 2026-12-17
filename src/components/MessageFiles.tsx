import { useEffect, useState } from "react";
import type { FileRef } from "../lib/files";
import { filePath, sizeText } from "../lib/files.js";

/** Videos up to this size play in the message; bigger ones open in their app. */
const MAX_PLAY_BYTES = 80 * 1024 * 1024;
const VIDEO = new Set(["mp4", "m4v", "mov", "webm"]);

export function isVideo(f: Pick<FileRef, "ext" | "size">): boolean {
  return VIDEO.has(f.ext) && f.size <= MAX_PLAY_BYTES;
}

/** A short video, muted until you play it. Loads only when it scrolls into view. */
function Video({ f, fileUrl }: { f: FileRef; fileUrl(f: FileRef): Promise<string | null> }) {
  const [src, setSrc] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!el) return;
    let live = true;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      void fileUrl(f).then((u) => live && (u ? setSrc(u) : setMissing(true)));
    });
    io.observe(el);
    return () => {
      live = false;
      io.disconnect();
    };
  }, [el, f, fileUrl]);
  return (
    <div className="video" ref={setEl}>
      {src ? <video src={src} controls muted loop playsInline preload="metadata" aria-label={f.name} /> : <span className="muted">{missing ? "This video isn't on this computer yet." : "Loading video…"}</span>}
    </div>
  );
}

interface Props {
  files: FileRef[];
  onOpen(path: string, reveal?: boolean): void;
  onDragOut?(path: string): void;
  fileUrl?(f: FileRef): Promise<string | null>;
}

/** File cards under a message: name, size, Open (or Show, for anything that could run). Short videos play in place. */
export function MessageFiles({ files, onOpen, onDragOut, fileUrl }: Props) {
  return (
    <div className="message-files">
      {files.map((f) => (
        <div key={f.hash}>
          {fileUrl && isVideo(f) && <Video f={f} fileUrl={fileUrl} />}
          <div
            className="file-card"
            data-testid="file-card"
            draggable={!!onDragOut}
            onDragStart={(e) => {
              if (!onDragOut) return;
              e.preventDefault();
              onDragOut(filePath(f));
            }}
          >
            <span className="file-ext" aria-hidden>
              {f.ext.slice(0, 4).toUpperCase()}
            </span>
            <span className="file-body">
              <span className="file-name" title={f.name}>
                {f.name}
              </span>
              <span className="file-size">{sizeText(f.size)}</span>
            </span>
            <button className="btn small" onClick={() => onOpen(filePath(f))}>
              Open
            </button>
            <button className="btn ghost small" onClick={() => onOpen(filePath(f), true)} title="Show in the shared folder">
              Show
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
