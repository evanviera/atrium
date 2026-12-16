import { expect, test } from "@playwright/test";
import { copyFromSettings, join, person, startWorkspace } from "./helpers";

test("mark up an image: it posts in the image's thread and teammates see the drawing", async ({ browser }) => {
  const ann = await person(browser);
  await startWorkspace(ann, "Ann");
  const bo = await person(browser);
  await join(bo, await copyFromSettings(ann, "Copy link"), "Bo");

  await ann.getByTestId("image-input").setInputFiles("assets/icon-1024.png");
  await ann.getByLabel("Message #general").press("Enter");
  await expect(bo.locator(".picture img")).toBeVisible();

  await bo.locator(".picture").click();
  await bo.getByRole("button", { name: "Mark up" }).click();
  const editor = bo.getByRole("dialog", { name: "Mark up image" });
  const canvas = editor.getByTestId("markup-canvas");
  const box = (await canvas.boundingBox())!;
  // A pen stroke, an arrow and a pin with a note.
  await bo.mouse.move(box.x + 40, box.y + 40);
  await bo.mouse.down();
  await bo.mouse.move(box.x + 120, box.y + 90, { steps: 8 });
  await bo.mouse.up();
  await editor.getByRole("radio", { name: "Arrow" }).click();
  await bo.mouse.move(box.x + 200, box.y + 200);
  await bo.mouse.down();
  await bo.mouse.move(box.x + 280, box.y + 150, { steps: 4 });
  await bo.mouse.up();
  await editor.getByRole("radio", { name: "Pin" }).click();
  await canvas.click({ position: { x: 150, y: 150 } });
  await editor.getByLabel("Pin 1").fill("Tighten this gap");
  if (process.env.SHOTS) await bo.screenshot({ path: `${process.env.SHOTS}/markup-editor.png` });
  await editor.getByRole("button", { name: "Post in thread" }).click();
  await expect(editor).toHaveCount(0);

  // Ann sees one reply with the drawing over the image.
  await ann.getByRole("button", { name: "1 reply" }).click();
  const reply = ann.locator(".thread [data-testid=message]");
  // Pin notes are a numbered list.
  await expect(reply.locator(".message-text ol li")).toHaveText("Tighten this gap");
  await expect(reply.locator(".markup-overlay path")).toHaveCount(2);
  await expect(reply.locator(".markup-overlay rect")).toHaveCount(1);
  if (process.env.SHOTS) await ann.screenshot({ path: `${process.env.SHOTS}/markup-thread.png` });
});
