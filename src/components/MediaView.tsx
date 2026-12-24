import type { Message, WorkspaceView } from "../lib/state";
import { displayName } from "../lib/state.js";
import type { ImageRef } from "../lib/images";
import { filePath, sizeText } from "../lib/files.js";
import { dayLabel } from "../lib/time.js";
import { EmptyState } from "./EmptyState.js";
import { Icon } from "./Icon.js";

/** Every message in a room, replies included, oldest first. */
export function allMessages(list: Message[]): Message[] {
  const out: Message[] = [];
  for (const m of list) {
    if (!m.deleted) out.push(m);
    for (const r of m.replies) if (!r.deleted) out.push(r);
  }
  return out.sort((a, b) => a.at - b.at);
}

interface Props {
  view: WorkspaceView;
  messages: Message[];
  onOpenImage(m: Message, img: ImageRef): void;
  onOpenFile(path: string, reveal?: boolean): void;
  onGoTo(m: Message): void;
  onDragOut(path: string, preview?: string): void;
  onBack(): void;
}

/** The room's pictures and files, newest first, each linked to its message. */
export function MediaView({ view, messages, onOpenImage, onOpenFile, onGoTo, onDragOut, onBack }: Props) {
  const all = allMessages(messages).reverse();
  const pics = all.flatMap((m) => m.images.map((img) => ({ m, img })));
  const files = all.flatMap((m) => m.files.map((f) => ({ m, f })));
  return (
    <div className="messages media-view">
      <button className="btn ghost small media-back" onClick={onBack}>
        <Icon name="chevron-left" />
        Back to messages
      </button>
      {pics.length === 0 && files.length === 0 && (
        <EmptyState icon="image" title="No pictures or files yet">
          Drop one in the conversation and it shows up here too.
        </EmptyState>
      )}
      {pics.length > 0 && (
        <>
          <h2 className="media-heading">Pictures</h2>
          <div className="media-grid">
            {pics.map(({ m, img }) => (
              <button
                key={`${m.id}:${img.hash}`}
                className="media-tile"
                onClick={() => onOpenImage(m, img)}
                title={`${displayName(view, m.author)}, ${dayLabel(m.at)}`}
                draggable
                onDragStart={(e) => {
                  e.preventDefault();
                  onDragOut(filePath(img), img.preview);
                }}
              >
                <img src={img.preview} alt="" loading="lazy" draggable={false} />
              </button>
            ))}
          </div>
        </>
      )}
      {files.length > 0 && (
        <>
          <h2 className="media-heading">Files</h2>
          <div className="media-files">
            {files.map(({ m, f }) => (
              <div
                className="file-card"
                key={`${m.id}:${f.hash}`}
                draggable
                onDragStart={(e) => {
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
                  <span className="file-size">
                    {sizeText(f.size)} · {displayName(view, m.author)}, {dayLabel(m.at)}
                  </span>
                </span>
                <button className="btn small" onClick={() => onOpenFile(filePath(f))}>
                  Open
                </button>
                <button className="btn ghost small" onClick={() => onGoTo(m)}>
                  Go to message
                </button>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
