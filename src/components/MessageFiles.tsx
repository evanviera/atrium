import type { FileRef } from "../lib/files";
import { filePath, sizeText } from "../lib/files.js";

/** File cards under a message: name, size, Open (or Show, for anything that could run). */
export function MessageFiles({ files, onOpen }: { files: FileRef[]; onOpen(path: string, reveal?: boolean): void }) {
  return (
    <div className="message-files">
      {files.map((f) => (
        <div className="file-card" key={f.hash} data-testid="file-card">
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
      ))}
    </div>
  );
}
