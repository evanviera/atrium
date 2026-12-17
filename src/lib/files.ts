import type { Backend } from "../ipc";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";

// Files that aren't images (PDFs, documents, zips...). Like images, the
// bytes go in the shared folder under their hash (files/<sha256>.<ext>) and
// the message carries ["file", sha256, ext, size, name]. Nothing travels
// through the relay but that tag.

export interface FileRef {
  hash: string;
  ext: string;
  size: number;
  name: string;
}

export const MAX_FILE_BYTES = 100 * 1024 * 1024;
export const MAX_FILES = 6;

export function filePath(f: Pick<FileRef, "hash" | "ext">): string {
  return `files/${f.hash}.${f.ext}`;
}

export function fileTag(f: FileRef): string[] {
  return ["file", f.hash, f.ext, String(f.size), f.name];
}

/** A file name's extension, lowercase letters and digits only ("bin" if none). */
export function extFromName(name: string): string {
  const m = /\.([A-Za-z0-9]{1,10})$/.exec(name);
  return m ? m[1].toLowerCase() : "bin";
}

/** Keep names readable and safe to show: no paths, no control characters. */
export function cleanName(name: string): string {
  return (name.split(/[\\/]/).pop() ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 120) || "File";
}

export function parseFileTags(tags: string[][]): FileRef[] {
  const out: FileRef[] = [];
  for (const t of tags) {
    if (t[0] !== "file" || t.length < 5) continue;
    const [, hash, ext, size, name] = t;
    if (!/^[0-9a-f]{64}$/.test(hash) || !/^[a-z0-9]{1,10}$/.test(ext)) continue;
    out.push({ hash, ext, size: Math.max(0, Number(size) || 0), name: cleanName(name) });
    if (out.length >= MAX_FILES) break;
  }
  return out;
}

export async function prepareFile(file: File): Promise<{ ref: FileRef; bytes: Uint8Array }> {
  if (file.size > MAX_FILE_BYTES) throw new Error(`${file.name || "That file"} is over 100 MB. Share a link to it instead.`);
  const bytes = new Uint8Array(await file.arrayBuffer());
  return { ref: { hash: bytesToHex(sha256(bytes)), ext: extFromName(file.name), size: bytes.length, name: cleanName(file.name) }, bytes };
}

export function sizeText(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`;
}

const MIME: Record<string, string> = { mp4: "video/mp4", m4v: "video/mp4", mov: "video/quicktime", webm: "video/webm", pdf: "application/pdf" };
const fileUrls = new Map<string, Promise<string | null>>();

/** A URL for a posted file's bytes if this computer has it (to play a video in place). */
export function fileBlobUrl(backend: Backend, workspace: string, folder: string | null, f: Pick<FileRef, "hash" | "ext">): Promise<string | null> {
  const key = `${workspace}:${f.hash}`;
  let p = fileUrls.get(key);
  if (!p) {
    p = backend.loadFile(workspace, folder, filePath(f)).then((bytes) => (bytes ? URL.createObjectURL(new Blob([bytes as BlobPart], { type: MIME[f.ext] ?? "application/octet-stream" })) : null));
    fileUrls.set(key, p);
    void p.then((u) => u || fileUrls.delete(key));
  }
  return p;
}
