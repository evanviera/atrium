import { expect, test, type Browser, type Page } from "@playwright/test";

async function person(browser: Browser): Promise<Page> {
  const ctx = await browser.newContext({ permissions: ["clipboard-read", "clipboard-write"] });
  const page = await ctx.newPage();
  await page.goto("/");
  return page;
}

async function startWorkspace(page: Page, name: string) {
  await page.getByLabel("Workspace name").fill("Studio");
  await page.getByLabel("Your name").fill(name);
  await page.getByRole("button", { name: "Choose…" }).click();
  await page.getByRole("button", { name: "Start workspace" }).click();
  await expect(page.getByLabel("Connected")).toBeVisible();
}

async function copyFromSettings(page: Page, button: string): Promise<string> {
  await page.keyboard.press("Control+,");
  await page.getByRole("button", { name: button }).click();
  const text = await page.evaluate(() => navigator.clipboard.readText());
  await page.keyboard.press("Escape");
  return text;
}

async function join(page: Page, code: string, name?: string) {
  await page.getByRole("tab", { name: "Join with an invite" }).click();
  await page.getByLabel("Invite link").fill(code);
  if (name) await page.getByLabel("Your name").fill(name);
  await page.getByRole("button", { name: "Join workspace" }).click();
  await expect(page.getByRole("heading", { name: "# general" })).toBeVisible();
}

test("images post large, save to the shared folder, and reach teammates", async ({ browser }) => {
  const ann = await person(browser);
  await startWorkspace(ann, "Ann");
  const bo = await person(browser);
  await join(bo, await copyFromSettings(ann, "Copy link"), "Bo");

  await ann.getByTestId("image-input").setInputFiles("assets/icon-1024.png");
  await expect(ann.locator(".attachment img")).toBeVisible();
  await ann.getByLabel("Message #general").fill("New icon");
  await ann.getByLabel("Message #general").press("Enter");

  await expect(ann.locator(".picture img")).toBeVisible();
  // The full file is in the folder under its hash.
  const files = await ann.evaluate(() => Object.keys(localStorage).filter((k) => k.includes("\u0000files/")).length);
  expect(files).toBe(1);
  // Bo has no folder: he sees the preview that came with the message.
  const img = bo.locator(".picture img");
  await expect(img).toBeVisible();
  expect(await img.getAttribute("src")).toMatch(/^data:image\/(webp|jpeg)/);
  await img.click();
  await expect(bo.locator(".lightbox img")).toBeVisible();
  await bo.keyboard.press("Escape");
});

test("a second computer becomes the same person, and search finds old messages", async ({ browser }) => {
  const desk = await person(browser);
  await startWorkspace(desk, "Ann");
  await desk.getByLabel("Message #general").fill("Notes from the client call are in the folder");
  await desk.getByLabel("Message #general").press("Enter");

  const laptop = await person(browser);
  await join(laptop, await copyFromSettings(desk, "Add another computer"));
  await laptop.getByLabel("Message #general").fill("Sent from my laptop");
  await laptop.getByLabel("Message #general").press("Enter");

  // Both computers show one Ann.
  const fromLaptop = desk.getByTestId("message").filter({ hasText: "Sent from my laptop" });
  await expect(fromLaptop).toBeVisible();
  await expect(desk.locator(".message-author", { hasText: "Ann" })).toHaveCount(1);
  await expect(laptop.locator(".sidebar-bottom .nav-label")).toHaveText("Ann");

  // A teammate's DM reaches both of Ann's computers.
  const bo = await person(browser);
  await join(bo, await copyFromSettings(desk, "Copy link"), "Bo");
  await bo.getByRole("button", { name: "New direct message" }).click();
  await bo.getByRole("dialog").getByRole("button", { name: "Ann" }).click();
  await bo.getByLabel("Message Ann").fill("hello both of you");
  await bo.getByLabel("Message Ann").press("Enter");
  for (const p of [desk, laptop]) {
    await p.getByRole("button", { name: "Bo" }).click();
    await expect(p.getByText("hello both of you")).toBeVisible();
  }

  await laptop.keyboard.press("Control+f");
  await laptop.getByRole("textbox", { name: "Search" }).fill("client notes");
  await expect(laptop.locator(".search-hit")).toHaveCount(1);
  await laptop.locator(".search-hit").click();
  await expect(laptop.getByRole("heading", { name: "# general" })).toBeVisible();
});

test("anyone can mark up an image, before posting or as a reply in its thread", async ({ browser }) => {
  const ann = await person(browser);
  await startWorkspace(ann, "Ann");
  const bo = await person(browser);
  await join(bo, await copyFromSettings(ann, "Copy link"), "Bo");

  // Before posting: mark up the attachment, which becomes a PNG copy.
  await ann.getByTestId("image-input").setInputFiles("assets/icon-1024.png");
  await ann.getByRole("button", { name: "Mark up icon-1024.png" }).click();
  const canvas = ann.getByTestId("markup-canvas");
  await expect(canvas).toBeVisible();
  const done = ann.getByRole("button", { name: "Done" });
  await expect(done).toBeDisabled();
  const box = (await canvas.boundingBox())!;
  await ann.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.2);
  await ann.mouse.down();
  await ann.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.6, { steps: 5 });
  await ann.mouse.up();
  await ann.keyboard.press("Control+z");
  await expect(done).toBeDisabled();
  await ann.keyboard.press("Control+Shift+z");
  await done.click();
  await expect(ann.getByRole("button", { name: "Mark up icon-1024 (marked up).png" })).toBeVisible();
  await ann.getByLabel("Message #general").fill("Notes on the icon");
  await ann.getByLabel("Message #general").press("Enter");
  await expect(bo.locator(".picture img")).toBeVisible();

  // After posting: Bo marks it up with a pin and a box; the copy lands in the thread.
  await bo.locator(".picture-wrap").hover();
  await bo.getByRole("button", { name: "Mark up" }).click();
  const c2 = bo.getByTestId("markup-canvas");
  await expect(c2).toBeVisible();
  const b2 = (await c2.boundingBox())!;
  await bo.keyboard.press("n");
  await bo.mouse.click(b2.x + b2.width / 2, b2.y + b2.height / 2);
  await bo.keyboard.press("r");
  await bo.mouse.move(b2.x + 20, b2.y + 20);
  await bo.mouse.down();
  await bo.mouse.move(b2.x + 120, b2.y + 90, { steps: 4 });
  await bo.mouse.up();
  await bo.getByRole("button", { name: "Add to reply" }).click();
  await expect(bo.getByTestId("markup-canvas")).toHaveCount(0);
  const reply = bo.getByLabel("Reply…");
  await expect(bo.locator(".thread .attachment img")).toBeVisible();
  await reply.fill("Pin 1: tighten this curve");
  await reply.press("Enter");

  await ann.getByRole("button", { name: "1 reply" }).click();
  await expect(ann.locator(".thread .picture img")).toBeVisible();
  await expect(ann.locator(".thread").getByText("Pin 1: tighten this curve")).toBeVisible();
  // The original message is unchanged: still one image on it.
  await expect(ann.locator(".message:not(.reply) > .message-body > .pictures .picture")).toHaveCount(1);
});
