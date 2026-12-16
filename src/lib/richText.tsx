import type { ReactNode } from "react";
import type { Profile } from "./state";

// A small, safe subset of Markdown for messages: **bold**, _italic_, `code`,
// ```blocks```, links and @mentions. Everything else is plain text.

const INLINE = /(\*\*[^*\n]+\*\*|_[^_\n]+_|`[^`\n]+`|(?:https?|limn|locus):\/\/[^\s<>()]+[^\s<>().,!?;:'"]|@[\p{L}\p{N}][\p{L}\p{N} ._-]{0,40})/gu;

function mentionName(raw: string, names: string[]): string | null {
  const lower = raw.slice(1).toLowerCase();
  for (const n of names) {
    const nl = n.toLowerCase();
    if (lower.startsWith(nl) && !/[\p{L}\p{N}]/u.test(lower[nl.length] ?? "")) return raw.slice(0, nl.length + 1);
  }
  return null;
}

function inline(text: string, people: Profile[], me: string, key: string): ReactNode[] {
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
    else if (raw.startsWith("http") || raw.startsWith("limn:") || raw.startsWith("locus:"))
      node = (
        <a key={`${key}-${i}`} href={raw} target="_blank" rel="noreferrer">
          {raw}
        </a>
      );
    else if (raw.startsWith("@")) {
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

export function RichText({ text, people, me }: { text: string; people: Profile[]; me: string }) {
  const parts = text.split(/```\n?([\s\S]*?)```/);
  return (
    <>
      {parts.map((part, idx) =>
        idx % 2 === 1 ? (
          <pre key={idx}>{part.replace(/\n$/, "")}</pre>
        ) : (
          <span key={idx}>{inline(part, people, me, String(idx))}</span>
        )
      )}
    </>
  );
}
