import { expect, test, type Page } from "@playwright/test";
import { person, send, startWorkspace } from "./helpers";

/** A PNG bigger than the preview that travels in the message. */
async function bigPng(page: Page, width: number, height: number): Promise<Buffer> {
  const url = await page.evaluate(([w, h]) => {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const g = c.getContext("2d")!;
    g.fillStyle = "#507090";
    g.fillRect(0, 0, w, h);
    return c.toDataURL("image/png");
  }, [width, height]);
  return Buffer.from(url.split(",")[1], "base64");
}

test("pictures keep their size: the box never depends on the loaded file", async ({ browser }) => {
  const ann = await person(browser);
  await startWorkspace(ann, "Ann");
  for (const [w, h] of [[2400, 1600], [900, 1800], [200, 120]]) {
    await ann.getByTestId("image-input").setInputFiles({ name: `${w}.png`, mimeType: "image/png", buffer: await bigPng(ann, w, h) });
    await expect(ann.locator(".attachment")).toHaveCount(1);
    await send(ann, "#general", `${w} wide`);
    await expect(ann.locator(".attachment")).toHaveCount(0);
  }
  const pictures = ann.locator(".picture");
  await expect(pictures).toHaveCount(3);
  const sizes = () => pictures.evaluateAll((els) => els.map((e) => [Math.round(e.getBoundingClientRect().width), Math.round(e.getBoundingClientRect().height)]));
  expect(await sizes()).toEqual([[560, 373], [210, 420], [200, 120]]);

  // Whatever the image reports (a small preview, then the full file, or nothing yet), the box stays.
  // WebKit, which the Mac app uses, grew a box that took its size from the image on every layout.
  await pictures.locator("img").evaluateAll((els) => els.forEach((e) => ((e as HTMLImageElement).src = "data:image/gif;base64,R0lGODlhAQABAAAAACw=")));
  expect(await sizes()).toEqual([[560, 373], [210, 420], [200, 120]]);
  expect(await pictures.locator("img").evaluateAll((els) => els.map((e) => getComputedStyle(e).position))).toEqual(["absolute", "absolute", "absolute"]);
});
