import type { AtriumEvent } from "./events";
import { deviceId, isDm, WORKSPACE_ROOM } from "./events.js";

// The shared Drive or Dropbox folder is the team's long-term record. People
// browse the top (README.md, Chat/, Images/, Files/: see layout.ts and
// pages.ts); the signed record lives in atrium-data/. Each device writes only
// its own record files, so two people writing at once never touch the same
// file and the sync app never makes a conflicted copy:
//
//   atrium.json                                  workspace id, name, relay
//   AGENTS.md                                    the format, for AI agents
//   atrium-data/workspace/<device>.jsonl         channels and names
//   atrium-data/channels/<channel>/<YYYY-MM-DD>.<device>.jsonl  one line per event
//   atrium-data/files/<sha256>.<ext>             images from before 0.4
//
// Folders from before 0.4 kept workspace/, channels/ and files/ at the top;
// each computer moves its own files into atrium-data/ when it updates, and
// both places are read meanwhile. DMs never go in the shared folder.

export const FORMAT_VERSION = 8;

export interface FolderManifest {
  format: number;
  app: "atrium";
  id: string;
  name: string;
  relay: string;
}

export function day(at: number): string {
  const d = new Date(at);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`;
}

/** Where an event goes in the shared folder, or null if it stays on the device. */
export function folderPath(e: AtriumEvent): string | null {
  if (isDm(e.room)) return null;
  const dev = deviceId(e.pubkey);
  if (e.room === WORKSPACE_ROOM) return `atrium-data/workspace/${dev}.jsonl`;
  if (!/^[a-z0-9-]{1,40}$/.test(e.room)) return null;
  return `atrium-data/channels/${e.room}/${day(e.at)}.${dev}.jsonl`;
}

/** True for files Atrium reads history from. */
export function isHistoryFile(path: string): boolean {
  return /^(atrium-data\/)?(workspace\/[0-9a-f]{12}\.jsonl|channels\/[a-z0-9-]{1,40}\/\d{4}-\d{2}-\d{2}\.[0-9a-f]{12}\.jsonl)$/.test(path);
}

export function manifestText(m: Omit<FolderManifest, "format" | "app">): string {
  const full: FolderManifest = { format: FORMAT_VERSION, app: "atrium", ...m };
  return `${JSON.stringify(full, null, 2)}\n`;
}

export function parseManifest(text: string | null): FolderManifest | null {
  if (!text) return null;
  try {
    const v = JSON.parse(text);
    if (v && v.app === "atrium" && typeof v.id === "string" && typeof v.name === "string") return v as FolderManifest;
  } catch {
    // not ours
  }
  return null;
}

export const AGENTS_MD = `# Atrium workspace

<!-- Written by Atrium. Atrium rewrites this file when the format changes. -->

This folder holds the history of an Atrium team chat workspace. You may read
everything here. Do not edit or delete anything in \`atrium-data/\`: every
line is signed, so an edited line is ignored by Atrium and breaks the record.

## Layout

- \`README.md\`, \`Chat/<channel-id>/<YYYY>/<YYYY-MM-DD>.md\`: readable pages,
  one per channel per day, written by one computer from the record. Handy for
  reading; the record below is the truth.
- \`Images/<YYYY-MM>/<YYYY-MM-DD> <who> <hash12>.<ext>\` and
  \`Files/<YYYY-MM>/<YYYY-MM-DD> <file name> <hash12>.<ext>\`: everything
  posted in channels. \`<hash12>\` is the first 12 hex digits of the sha256 of
  the file's bytes; find a posted file by it (people may rename the rest).
- \`atrium.json\`: workspace id, name and relay address.
- \`atrium-data/workspace/<device>.jsonl\`: channel, profile and team emoji events.
- \`atrium-data/channels/<channel-id>/<YYYY-MM-DD>.<device>.jsonl\`: everything
  said in a channel on that day (UTC), one file per device that wrote that day.
- \`atrium-data/files/<sha256>.<ext>\`: images posted before Atrium 0.4.

Folders from before Atrium 0.4 kept \`workspace/\`, \`channels/\` and \`files/\`
at the top; a computer that hasn't updated yet may still write there, so read
both places. To read a channel, read every \`channels/<id>/*.jsonl\` file in
both, put the lines together, drop repeated ids and sort them by \`at\`.
Direct messages are not stored here.

## Event format

One JSON object per line:

\`\`\`json
{"id":"<sha256 hex>","pubkey":"<ed25519 public key hex>","at":1765458000000,
 "kind":"message","room":"general","tags":[["p","<pubkey>"]],"content":"Hi @Ann","sig":"<hex>"}
\`\`\`

- \`at\`: milliseconds since 1970 (UTC), from the author's clock.
- \`room\`: the channel id, or \`workspace\`.
- \`id\`: sha256 of the UTF-8 JSON array
  \`[0, pubkey, at, kind, room, tags, content]\`, hex.
- \`sig\`: Ed25519 signature of the id bytes by \`pubkey\`.

Kinds:

| kind | meaning | tags |
| --- | --- | --- |
| \`message\` | a message; \`content\` is the text (may be empty when it posts images) | \`["reply", id]\` if it answers a message (a thread), \`["p", person]\` per @mention, \`["img", sha256, ext, width, height, preview data URL]\` per image, \`["file", sha256, ext, size, name]\` per other file (see Layout for where both are), \`["markup", sha256, JSON]\` for a drawing over that image (see Markup), \`["via", "limn"]\` when Limn on the author's computer posted it for them (see Limn updates) |
| \`edit\` | new text for a message by the same author | \`["e", id]\` |
| \`delete\` | the same author removed a message; treat it as gone | \`["e", id]\` |
| \`react\` | \`content\` is one emoji, or \`:name:\` for a team emoji | \`["e", id]\`, \`["off","1"]\` when taken back |
| \`now\` | the channel's "now" line: what the team is working on | |
| \`channel\` | created or changed a channel (room \`workspace\`); \`content\` is its purpose | \`["c", id]\`, \`["name", name]\`, \`["archived","1"]\` |
| \`profile\` | a person's display name (room \`workspace\`) | \`["pic", data URL]\` their picture (\`""\` removes it; no tag keeps the last one), \`["acct", attestation JSON]\` when signed in: the account service's signature that this key belongs to an email; \`["limn", vault id, member id]\` per Limn workspace where this person is that member; \`["status", text, until]\` a short status note (\`until\` is a Unix time in ms when it ends, \`"0"\` for no end; empty text clears it; no tag keeps the last one); \`["tz", IANA zone]\` their computer's time zone, e.g. \`Europe/Berlin\` (no tag keeps the last one); \`["rk", public key, made]\` the public half of their recovery code (ignore it) |
| \`link\` | links another computer to a person (room \`workspace\`) | \`["as", person]\` from the new computer, \`["add", device]\` from one already linked |
| \`member\` | who runs the workspace and who has left it (room \`workspace\`) | \`["admin", person, "1"/"0"]\` (owner only), \`["remove", person]\`, \`["restore", person]\` (admins), \`["unlink", device]\`, \`["invite", email]\` (sometimes with a public key after it, for their invite link; ignore it), \`["uninvite", email]\` (admins), \`["name", name]\` renames the workspace (admins; the latest counts, and \`atrium.json\` follows it) |
| \`emoji\` | a team emoji (room \`workspace\`; owner and admins only, at most 50) | \`["name", name]\`, \`["pic", data URL]\`, \`["off","1"]\` removes it |
| \`key\` | a new workspace key, sealed separately for each computer (room \`workspace\`). Not readable here; ignore it | \`["epoch", n]\` |

People and computers: each computer has its own key. A person is the key of
their first computer. Another computer counts as that person only when it
sent \`link\` with \`["as", person]\` and a computer of that person sent
\`link\` with \`["add", <its key>]\`. Use the person (not the raw key) for
authors, names, mentions and permissions.

Admins: the owner (who made the workspace) and anyone the owner made admin.
A \`member\` event counts only if its author had the right at that moment.
Ignore events a removed person wrote after their \`remove\` (unless an admin
sent \`restore\` later), and events from an unlinked computer after its
\`unlink\`.

Markup: \`["markup", sha256, JSON]\` is a drawing over the image with that
hash, in the image's pixel coordinates. JSON is an array of marks
\`{"t": tool, "c": color, "s": stroke width, "p": [x0, y0, x1, y1, ...]}\`;
tools are \`pen\`, \`highlight\` (a wide see-through pen), \`arrow\` and \`box\`
(start and end point), \`text\` (\`text\` at one point, \`s\` is its size) and
\`pin\` (a numbered square, \`n\`, with a note in \`text\`). The message text
lists the pin notes.

Accounts: two computers whose profiles carry valid \`acct\` attestations for
the same email are the same person (the first one's key).

Limn updates: a message with \`["via", "limn"]\` is a card update (assigned,
completed, a step checked off, moved, or an @mention in a comment) that Limn
on the author's computer handed to Atrium, which wrote and signed it as them.
Its text ends with the card's link (\`https://limn.forme.md/open/card/<id>\`).
A person's Limn identity is the latest \`["limn", vault, member]\` profile tag
for that vault and member.

Cerno updates: a message with \`["via", "cerno"]\` was handed to Atrium the same
way by Cerno, the review app: a frame shared, a version approved, a client link
made, or client notes that came in. Its text ends with the version's link
(\`https://forme.md/open/cerno/<project>/<version>?frame=<n>\`, n counts from 0)
or the client link itself.

Names: the latest \`profile\` event from any of a person's computers.
Status notes past their \`until\` time are over; show nothing.
The latest \`edit\` wins; a \`delete\` hides the message and its edits.
`;
