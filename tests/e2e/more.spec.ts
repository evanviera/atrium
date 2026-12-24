import { expect, test, type Browser, type Page } from "@playwright/test";

async function person(browser: Browser): Promise<Page> {
  const ctx = await browser.newContext({ permissions: ["clipboard-read", "clipboard-write"] });
  const page = await ctx.newPage();
  await page.addLocatorHandler(page.getByRole("button", { name: "Start talking" }), async (b) => b.click());
  await page.goto("/");
  return page;
}

async function startWorkspace(page: Page, name: string) {
  await page.getByRole("tab", { name: "Start a workspace" }).click();
  await page.getByLabel("Workspace name").fill("Studio");
  await page.getByLabel("Your name").fill(name);
  await page.getByRole("button", { name: "Choose…" }).click();
  await page.getByRole("button", { name: "Start workspace" }).click();
  await expect(page.getByLabel("Connected")).toBeVisible();
}

async function copyFromSettings(page: Page, button: string): Promise<string> {
  await page.keyboard.press("Control+,");
  await page.getByRole("tab", { name: button === "Copy link" ? "People" : "You" }).click();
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
  // The full file is in the folder's Images/<month>/, named by day and who posted it.
  const files = await ann.evaluate(() => Object.keys(localStorage).filter((k) => /\u0000Images\/\d{4}-\d{2}\/\d{4}-\d{2}-\d{2} Ann [0-9a-f]{12}\.(webp|jpg|png)$/.test(k)));
  expect(files).toHaveLength(1);
  // Ann owns the workspace, so her computer writes today's readable page and the README.
  await expect.poll(() => ann.evaluate(() => Object.keys(localStorage).filter((k) => /\u0000(README\.md|Chat\/general\/\d{4}\/\d{4}-\d{2}-\d{2}\.md)$/.test(k)).length), { timeout: 10_000 }).toBe(2);
  const pageText = await ann.evaluate(() => localStorage.getItem(Object.keys(localStorage).find((k) => /\u0000Chat\/general\//.test(k))!));
  expect(pageText).toContain("**Ann**");
  expect(pageText).toContain("New icon");
  expect(pageText).toContain("*Picture:");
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
    await p.getByRole("navigation").getByRole("button", { name: "Bo" }).click();
    await expect(p.getByText("hello both of you")).toBeVisible();
  }

  await laptop.keyboard.press("Control+f");
  await laptop.getByRole("textbox", { name: "Search" }).fill("client notes");
  await expect(laptop.locator(".search-hit")).toHaveCount(1);
  await laptop.locator(".search-hit").click();
  await expect(laptop.getByRole("heading", { name: "# general" })).toBeVisible();
});
