import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import type { Backend } from "../ipc";

// Images are posted large. The full file is saved in the shared folder under
// its hash (files/<sha256>.<ext>), so every copy is identical and two people
// writing the same image never conflict. A small preview travels inside the
// signed message, so it shows the moment it arrives, before the folder syncs.

export interface ImageRef {
  hash: string;
  ext: string;
  width: number;
  height: number;
  /** data: URL, at most PREVIEW_MAX px on the long side. */
  preview: string;
}

export const IMAGE_EXTS = ["png", "jpg", "gif", "webp"] as const;
const MIME_EXT: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp" };
export const MAX_IMAGE_BYTES = 40 * 1024 * 1024;
export const MAX_IMAGES = 6;
const PREVIEW_MAX = 640;
const PREVIEW_BYTES = 70_000;

/** The biggest a picture shows in a message. */
const SHOWN_WIDTH = 560;
const SHOWN_HEIGHT = 420;

/** How big a picture shows, from the size its message carries. It never depends
 *  on the loaded file, so a picture can't change size once it's on screen. */
export function pictureSize(img: Pick<ImageRef, "width" | "height">): { width: number; height: number } {
  const scale = Math.min(1, SHOWN_WIDTH / img.width, SHOWN_HEIGHT / img.height);
  return { width: Math.max(1, Math.round(img.width * scale)), height: Math.max(1, Math.round(img.height * scale)) };
}

export function imagePath(img: Pick<ImageRef, "hash" | "ext">): string {
  return `files/${img.hash}.${img.ext}`;
}

export function isImagePath(path: string): boolean {
  return /^files\/[0-9a-f]{64}\.(png|jpg|gif|webp)$/.test(path);
}

export function imageTag(img: ImageRef): string[] {
  return ["img", img.hash, img.ext, String(img.width), String(img.height), img.preview];
}

export function parseImageTags(tags: string[][]): ImageRef[] {
  const out: ImageRef[] = [];
  for (const t of tags) {
    if (t[0] !== "img" || t.length < 6) continue;
    const [, hash, ext, w, h, preview] = t;
    if (!/^[0-9a-f]{64}$/.test(hash) || !(IMAGE_EXTS as readonly string[]).includes(ext) || !/^data:image\/(webp|jpeg|png);base64,/.test(preview)) continue;
    out.push({ hash, ext, width: Math.max(1, Number(w) || 1), height: Math.max(1, Number(h) || 1), preview });
    if (out.length >= MAX_IMAGES) break;
  }
  return out;
}

export function extOf(file: File): string | null {
  return MIME_EXT[file.type] ?? null;
}

/** Make the preview and hash for a picked, pasted or dropped image. */
export async function prepareImage(file: File): Promise<{ ref: ImageRef; bytes: Uint8Array }> {
  const ext = extOf(file);
  if (!ext) throw new Error(`${file.name || "That file"} isn't a PNG, JPEG, GIF or WebP image.`);
  if (file.size > MAX_IMAGE_BYTES) throw new Error(`${file.name || "That image"} is over 40 MB.`);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const bitmap = await createImageBitmap(new Blob([bytes], { type: file.type }));
  const { width, height } = bitmap;
  let preview = "";
  for (const [max, quality] of [
    [PREVIEW_MAX, 0.82],
    [520, 0.7],
    [400, 0.6]
  ] as const) {
    const scale = Math.min(1, max / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    preview = canvas.toDataURL("image/webp", quality);
    if (!preview.startsWith("data:image/webp")) preview = canvas.toDataURL("image/jpeg", quality);
    if (preview.length <= PREVIEW_BYTES) break;
  }
  bitmap.close();
  return { ref: { hash: bytesToHex(sha256(bytes)), ext, width, height, preview }, bytes };
}

const urls = new Map<string, Promise<string | null>>();

/** A URL for the full image if this device has it (shared folder or cache). */
export function fullImageUrl(backend: Backend, workspace: string, folder: string | null, img: ImageRef): Promise<string | null> {
  const key = `${workspace}:${img.hash}`;
  let p = urls.get(key);
  if (!p) {
    p = backend.loadFile(workspace, folder, imagePath(img)).then((bytes) => (bytes ? URL.createObjectURL(new Blob([bytes as BlobPart], { type: img.ext === "jpg" ? "image/jpeg" : `image/${img.ext}` })) : null));
    urls.set(key, p);
    // Not synced yet: let a later look try again.
    void p.then((u) => u || urls.delete(key));
  }
  return p;
}
