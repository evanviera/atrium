import { useEffect, useState } from "react";
import type { FormeLink, LimnCard } from "../lib/formeLinks";
import { findFormeLinks } from "../lib/formeLinks.js";

// Small previews for links to other Forme apps (Limn cards for now). Live
// when this computer has the Limn folder: re-read every so often and when
// Atrium comes to the front.

export interface FormeLinkTools {
  /** The card, if one of this computer's Limn folders has it. */
  loadCard(id: string): Promise<LimnCard | null>;
  openLink(url: string): void;
}

function dueText(due: string): string {
  const d = new Date(`${due}T00:00:00`);
  if (Number.isNaN(d.getTime())) return due;
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function LimnPreview({ link, tools }: { link: FormeLink; tools: FormeLinkTools }) {
  const [card, setCard] = useState<LimnCard | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    const load = () => void tools.loadCard(link.id).then((c) => live && setCard(c));
    load();
    const timer = setInterval(load, 30_000);
    window.addEventListener("focus", load);
    return () => {
      live = false;
      clearInterval(timer);
      window.removeEventListener("focus", load);
    };
  }, [link.id, tools]);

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

export function LinkPreviews({ text, tools }: { text: string; tools: FormeLinkTools }) {
  const links = findFormeLinks(text);
  if (links.length === 0) return null;
  return (
    <div className="forme-links">
      {links.map((l) => (
        <LimnPreview key={l.id} link={l} tools={tools} />
      ))}
    </div>
  );
}
