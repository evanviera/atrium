// The small picture that follows the pointer when a posted image or file is
// dragged out to another app: the image's preview, or a tile with its type.

const SIZE = 96;

export async function dragIcon(preview: string | undefined, path: string): Promise<string> {
  const canvas = document.createElement("canvas");
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext("2d")!;
  let drawn = false;
  if (preview) {
    try {
      const img = new Image();
      img.src = preview;
      await img.decode();
      const k = Math.min(SIZE / img.width, SIZE / img.height);
      ctx.drawImage(img, (SIZE - img.width * k) / 2, (SIZE - img.height * k) / 2, img.width * k, img.height * k);
      drawn = true;
    } catch {
      // a plain tile instead
    }
  }
  if (!drawn) {
    ctx.fillStyle = "#3a3d42"; // brand-ignore: drag image tile, drawn outside the app's CSS
    ctx.fillRect(12, 4, SIZE - 24, SIZE - 8);
    ctx.fillStyle = "#e8eaed"; // brand-ignore: drag image tile text
    ctx.font = "600 15px -apple-system, Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText((/\.([a-z0-9]+)$/.exec(path)?.[1] ?? "file").toUpperCase().slice(0, 4), SIZE / 2, SIZE / 2 + 5);
  }
  return canvas.toDataURL("image/png");
}
