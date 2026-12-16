import { MAX_PIC_CHARS } from "./state.js";

// Profile pictures: cropped to a centered square and made small enough to
// travel inside the signed profile event, so they show up everywhere at once
// with no file to sync.

const SIZES: [number, number][] = [
  [192, 0.85],
  [160, 0.8],
  [128, 0.75],
  [96, 0.7]
];

export async function makePic(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("Pick a PNG, JPEG, GIF or WebP picture.");
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const sx = (bitmap.width - side) / 2;
  const sy = (bitmap.height - side) / 2;
  try {
    for (const [size, quality] of SIZES) {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = size;
      canvas.getContext("2d")!.drawImage(bitmap, sx, sy, side, side, 0, 0, size, size);
      let url = canvas.toDataURL("image/webp", quality);
      if (!url.startsWith("data:image/webp")) url = canvas.toDataURL("image/jpeg", quality);
      if (url.length <= MAX_PIC_CHARS) return url;
    }
  } finally {
    bitmap.close();
  }
  throw new Error("That picture is too detailed to use. Try another one.");
}
