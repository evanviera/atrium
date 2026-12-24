import { expect, type Browser, type Page } from "@playwright/test";

export async function person(browser: Browser, opts: { keepWelcome?: boolean } = {}): Promise<Page> {
  const ctx = await browser.newContext({ permissions: ["clipboard-read", "clipboard-write"] });
  const page = await ctx.newPage();
  // The one-time welcome: close it whenever it shows up (welcome.spec checks it).
  if (!opts.keepWelcome) await page.addLocatorHandler(page.getByRole("button", { name: "Start talking" }), async (b) => b.click());
  await page.goto("/");
  return page;
}

export async function startWorkspace(page: Page, name: string) {
  await page.getByRole("tab", { name: "Start a workspace" }).click();
  await page.getByLabel("Workspace name").fill("Studio");
  await page.getByLabel("Your name").fill(name);
  await page.getByRole("button", { name: "Choose…" }).click();
  await page.getByRole("button", { name: "Start workspace" }).click();
  await expect(page.getByLabel("Connected")).toBeVisible();
}

export async function copyFromSettings(page: Page, button: string): Promise<string> {
  await page.keyboard.press("Control+,");
  await page.getByRole("tab", { name: button === "Copy link" ? "People" : "You" }).click();
  await page.getByRole("button", { name: button }).click();
  const text = await page.evaluate(() => navigator.clipboard.readText());
  await page.keyboard.press("Escape");
  return text;
}

export async function join(page: Page, code: string, name?: string) {
  await page.getByRole("tab", { name: "Join with an invite" }).click();
  await page.getByLabel("Invite link").fill(code);
  if (name) await page.getByLabel("Your name").fill(name);
  await page.getByRole("button", { name: "Join workspace" }).click();
  await expect(page.getByRole("heading", { name: "# general" })).toBeVisible();
}

export async function send(page: Page, room: string, text: string) {
  await page.getByLabel(`Message ${room}`).fill(text);
  await page.getByLabel(`Message ${room}`).press("Enter");
}
