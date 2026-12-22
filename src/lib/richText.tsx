import type { ReactNode } from "react";
import { useContext } from "react";
import type { Profile, TeamEmoji } from "./state";
import { EmojiContext } from "../components/Emoji.js";

// A small, safe subset of Markdown for messages: **bold**, _italic_, `code`,
// ```blocks```, "- " and "1. " lists, links and @mentions. Everything else is
// plain text.

const INLINE = /(\*\*[^*\n]+\*\*|_[^_\n]+_|`[^`\n]+`|(?:https?|limn|locus|cerno|atrium):\/\/[^\s<>()]+[^\s<>().,!?;:'"]|@[\p{L}\p{N}][\p{L}\p{N} ._-]{0,40}|:[a-z0-9_-]{1,32}:)/gu;

function mentionName(raw: string, names: string[]): string | null {
  const lower = raw.slice(1).toLowerCase();
  for (const n of names) {
    const nl = n.toLowerCase();
    if (lower.startsWith(nl) && !/[\p{L}\p{N}]/u.test(lower[nl.length] ?? "")) return raw.slice(0, nl.length + 1);
  }
  return null;
}

type Team = Map<string, TeamEmoji>;

function inline(text: string, people: Profile[], me: string, key: string, team: Team): ReactNode[] {
  const names = people.map((p) => p.name).sort((a, b) => b.length - a.length);
  const out: ReactNode[] = [];
  let last = 0;
  let i = 0;
  for (const m of text.matchAll(INLINE)) {
    const raw = m[0];
    const start = m.index!;
    let node: ReactNode = null;
    let used = raw;
    if (raw.startsWith("**")) node = <strong key={`${key}-${i}`}>{raw.slice(2, -2)}</strong>;
    else if (raw.startsWith("_")) node = <em key={`${key}-${i}`}>{raw.slice(1, -1)}</em>;
    else if (raw.startsWith("`")) node = <code key={`${key}-${i}`}>{raw.slice(1, -1)}</code>;
    else if (raw.startsWith("http") || raw.startsWith("limn:") || raw.startsWith("locus:") || raw.startsWith("cerno:") || raw.startsWith("atrium:"))
      node = (
        <a key={`${key}-${i}`} href={raw} target="_blank" rel="noreferrer">
          {raw}
        </a>
      );
    else if (raw.startsWith(":") && raw.endsWith(":") && raw.length > 2) {
      const t = team.get(raw.slice(1, -1));
      if (t) node = <img key={`${key}-${i}`} className="emoji" src={t.url} alt={raw} title={raw} />;
    } else if (raw.startsWith("@")) {
      const name = mentionName(raw, names);
      if (name) {
        used = name;
        const person = people.find((p) => p.name.toLowerCase() === name.slice(1).toLowerCase());
        node = (
          <span key={`${key}-${i}`} className={`mention${person?.pubkey === me ? " me" : ""}`}>
            {name}
          </span>
        );
      }
    }
    if (!node) continue;
    if (start > last) out.push(text.slice(last, start));
    out.push(node);
    last = start + used.length;
    // matchAll can't rewind; text after a shortened mention is kept as plain text.
    if (used.length < raw.length) {
      out.push(text.slice(last, start + raw.length));
      last = start + raw.length;
    }
    i += 1;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const BULLET = /^\s*[-*•]\s+(.*)$/;
const NUMBER = /^\s*(\d{1,3})[.)]\s+(.*)$/;

/** Plain text with lists: runs of "- item" or "1. item" lines become lists. */
function blocks(text: string, people: Profile[], me: string, key: string, team: Team): ReactNode[] {
  const lines = text.split("\n");
  const out: ReactNode[] = [];
  let plain: string[] = [];
  const flush = () => {
    if (!plain.length) return;
    const t = plain.join("\n");
    out.push(<span key={`${key}-t${out.length}`}>{inline(t, people, me, `${key}-${out.length}`, team)}</span>);
    plain = [];
  };
  for (let i = 0; i < lines.length; ) {
    const numbered = NUMBER.exec(lines[i]);
    const bullet = !numbered && BULLET.exec(lines[i]);
    if (!numbered && !bullet) {
      plain.push(lines[i]);
      i += 1;
      continue;
    }
    // The line break before a list belongs to the list.
    if (plain.length && plain[plain.length - 1] === "") plain.pop();
    flush();
    const items: string[] = [];
    const start = numbered ? Number(numbered[1]) : 1;
    while (i < lines.length) {
      const m = numbered ? NUMBER.exec(lines[i]) : BULLET.exec(lines[i]);
      if (!m) break;
      items.push(numbered ? m[2] : m[1]);
      i += 1;
    }
    const lis = items.map((it, k) => <li key={k}>{inline(it, people, me, `${key}-l${out.length}-${k}`, team)}</li>);
    out.push(numbered ? <ol key={`${key}-o${out.length}`} start={start}>{lis}</ol> : <ul key={`${key}-u${out.length}`}>{lis}</ul>);
    // Skip the line break that ended the list.
    if (i < lines.length && lines[i] === "" && i + 1 < lines.length) i += 1;
  }
  flush();
  return out;
}

export function RichText({ text, people, me }: { text: string; people: Profile[]; me: string }) {
  const team = useContext(EmojiContext);
  const parts = text.split(/```\n?([\s\S]*?)```/);
  return (
    <>
      {parts.map((part, idx) =>
        idx % 2 === 1 ? (
          <pre key={idx}>{part.replace(/\n$/, "")}</pre>
        ) : (
          <span key={idx}>{blocks(part, people, me, String(idx), team)}</span>
        )
      )}
    </>
  );
}
