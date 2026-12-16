// The shared folder's readable layout (Atrium 0.4, format 4). People browse
// the top of the folder; Atrium's signed record lives in atrium-data/:
//
//   README.md                                   what this folder is
//   Chat/<channel>/<YYYY>/<YYYY-MM-DD>.md       each day, readable (pages.ts)
//   Images/<YYYY-MM>/<YYYY-MM-DD> <who> <hash12>.<ext>
//   Files/<YYYY-MM>/<YYYY-MM-DD> <file name> <hash12>.<ext>
//   atrium-data/                                the record (history, older images)
//
// A posted file is found again by the first 12 hex digits of its hash, so
// people may rename the readable part without breaking anything. The native
// side (src-tauri/src/layout.rs) checks these names; keep the two in step.

export const DATA = "atrium-data/";

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/** Local date, YYYY-MM-DD. */
export function localDay(at: number): string {
  const d = new Date(at);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** A name that's safe inside a file name on every system and sync app. */
export function cleanLabel(s: string, fallback: string): string {
  let out = Array.from(s.normalize("NFC"))
    .map((c) => (/[\u0000-\u001f\u007f/\\:*?"<>|]/.test(c) ? " " : c))
    .join("")
    .replace(/\s+/g, " ")
    .trim();
  out = Array.from(out).slice(0, 60).join("");
  out = out.replace(/^[.\s]+/, "").replace(/[.\s]+$/, "");
  return out || fallback;
}

/** Where a posted image or file goes in the shared folder. */
export function mediaPath(kind: "image" | "file", at: number, label: string, hash: string, ext: string): string {
  const date = localDay(at);
  const top = kind === "image" ? "Images" : "Files";
  const name = cleanLabel(label, kind === "image" ? "Image" : "File");
  return `${top}/${date.slice(0, 7)}/${date} ${name} ${hash.slice(0, 12)}.${ext}`;
}
