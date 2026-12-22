import { useEffect, useState } from "react";
import type { ReviewItem } from "../lib/cerno";
import type { FormeLink, LimnCard, LocusBoard } from "../lib/formeLinks";
import { findFormeLinks } from "../lib/formeLinks.js";

// Small previews for links to other Forme apps: Limn cards, Locus boards and
// Cerno reviews. Live when this computer has the folder it's about: re-read
// every so often and when Atrium comes to the front.

export interface FormeLinkTools {
  /** The card, if one of this computer's Limn folders has it. */
  loadCard(id: string): Promise<LimnCard | null>;
  /** The board (or a folder in it), if Locus has it on this computer. */
  loadBoard(id: string, folder: string): Promise<LocusBoard | null>;
  /** The version, if Cerno has its review folder on this computer. */
  loadReview(project: string, media: string): Promise<ReviewItem | null>;
  openLink(url: string): void;
}

function dueText(due: string): string {
  const d = new Date(`${due}T00:00:00`);
  if (Number.isNaN(d.getTime())) return due;
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/** Load now, every 30 seconds and when Atrium comes to the front. `undefined` while loading. */
function useLive<T>(load: () => Promise<T | null>, deps: unknown[]): T | null | undefined {
  const [value, setValue] = useState<T | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    const run = () => void load().then((v) => live && setValue(v));
    run();
    const timer = setInterval(run, 30_000);
    window.addEventListener("focus", run);
    return () => {
      live = false;
      clearInterval(timer);
      window.removeEventListener("focus", run);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return value;
}

function LimnPreview({ link, tools }: { link: FormeLink; tools: FormeLinkTools }) {
  const card = useLive(() => tools.loadCard(link.id), [link.id, tools]);

  const meta = card ? [card.board, card.list, card.due && `Due ${dueText(card.due)}`, card.steps.total > 0 && `${card.steps.done}/${card.steps.total} steps`].filter(Boolean) : [];
  return (
    <div className="forme-link" data-testid="limn-preview">
      <div className="forme-link-body">
        <span className="forme-link-app">Limn card</span>
        <span className={`forme-link-title${card?.completed ? " done" : ""}`}>{card ? card.title : card === null ? "A card in Limn" : "…"}</span>
        {card && (meta.length > 0 || card.completed || card.archived) && (
          <span className="forme-link-meta">
            {card.completed && <span className="status-dot done" aria-hidden />}
            {[...(card.completed ? ["Done"] : []), ...(card.archived ? ["Archived"] : []), ...meta].join(" · ")}
          </span>
        )}
      </div>
      <button className="btn small" onClick={() => tools.openLink(link.open)}>
        Open in Limn
      </button>
    </div>
  );
}

function LocusPreview({ link, tools }: { link: FormeLink; tools: FormeLinkTools }) {
  const board = useLive(() => tools.loadBoard(link.id, link.folder), [link.id, link.folder, tools]);
  const fallback = link.folder ? link.folder.split("/").pop() : "A board in Locus";
  const count = board ? `${board.images.toLocaleString()}${board.more ? "+" : ""} ${board.images === 1 && !board.more ? "image" : "images"}` : "";
  return (
    <div className="forme-link" data-testid="locus-preview">
      {board && board.thumbs.length > 0 && (
        <div className="forme-link-thumbs" aria-hidden>
          {board.thumbs.map((src, i) => (
            <img key={i} src={src} alt="" />
          ))}
        </div>
      )}
      <div className="forme-link-body">
        <span className="forme-link-app">{link.folder ? "Locus folder" : "Locus board"}</span>
        <span className="forme-link-title">{board ? board.folder ?? board.board : board === null ? fallback : "…"}</span>
        {board && <span className="forme-link-meta">{[board.folder ? board.board : null, count].filter(Boolean).join(" · ")}</span>}
      </div>
      <button className="btn small" onClick={() => tools.openLink(link.open)}>
        Open in Locus
      </button>
    </div>
  );
}

function CernoPreview({ link, tools }: { link: FormeLink; tools: FormeLinkTools }) {
  const item = useLive(() => tools.loadReview(link.project!, link.id), [link.project, link.id, tools]);
  const frame = link.frame !== undefined && item?.frames !== 1 ? `Frame ${(link.frame + 1).toLocaleString()}` : null;
  const meta = [frame, item?.project].filter(Boolean).join(" · ");
  return (
    <div className="forme-link" data-testid="cerno-preview">
      {item?.poster && <img className="forme-link-poster" src={item.poster} alt="" />}
      <div className="forme-link-body">
        <span className="forme-link-app">Cerno review</span>
        <span className="forme-link-title">{item ? item.name : item === null ? "A review in Cerno" : "…"}</span>
        {meta && <span className="forme-link-meta">{meta}</span>}
      </div>
      <button className="btn small" onClick={() => tools.openLink(link.open)}>
        Open in Cerno
      </button>
    </div>
  );
}

export function LinkPreviews({ text, tools }: { text: string; tools: FormeLinkTools }) {
  const links = findFormeLinks(text);
  if (links.length === 0) return null;
  return (
    <div className="forme-links">
      {links.map((l) => {
        if (l.app === "locus") return <LocusPreview key={`locus:${l.id}/${l.folder}`} link={l} tools={tools} />;
        if (l.app === "cerno") return <CernoPreview key={`cerno:${l.id}/${l.frame}`} link={l} tools={tools} />;
        return <LimnPreview key={`limn:${l.id}`} link={l} tools={tools} />;
      })}
    </div>
  );
}
