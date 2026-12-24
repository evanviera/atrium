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
  await expect(page.getByRole("heading", { name: "# general" })).toBeVisible();
  await expect(page.getByLabel("Connected")).toBeVisible();
}

async function inviteFrom(page: Page): Promise<string> {
  await page.keyboard.press("Control+,");
  await page.getByRole("tab", { name: "People" }).click();
  await page.getByRole("button", { name: "Copy link" }).click();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  await page.keyboard.press("Escape");
  return link;
}

async function join(page: Page, invite: string, name: string) {
  await page.getByRole("tab", { name: "Join with an invite" }).click();
  await page.getByLabel("Invite link").fill(invite);
  await page.getByLabel("Your name").fill(name);
  await page.getByRole("button", { name: "Join workspace" }).click();
  await expect(page.getByRole("heading", { name: "# general" })).toBeVisible();
}

test("two people talk in a channel, in a thread and in a DM", async ({ browser }) => {
  const ann = await person(browser);
  await startWorkspace(ann, "Ann");
  await ann.getByLabel("Message #general").fill("Morning! First message here.");
  await ann.getByLabel("Message #general").press("Enter");

  const bo = await person(browser);
  await join(bo, await inviteFrom(ann), "Bo");
  // Bo gets Ann's earlier message from the relay's buffer.
  await expect(bo.getByText("Morning! First message here.")).toBeVisible();

  // Live both ways, with a mention.
  await bo.getByLabel("Message #general").fill("Hi @Ann, glad to be here");
  await bo.getByLabel("Message #general").press("Enter");
  await expect(ann.getByText("glad to be here")).toBeVisible();
  await expect(ann.locator(".mention.me")).toHaveText("@Ann");

  // A thread opens in a panel beside the channel.
  const first = ann.getByTestId("message").filter({ hasText: "First message" });
  await first.hover();
  await first.getByRole("button", { name: "Reply in thread" }).click();
  await ann.getByLabel("Reply…").fill("Replying in the thread");
  await ann.getByLabel("Reply…").press("Enter");
  await expect(bo.getByRole("button", { name: /1 reply/ })).toBeVisible();
  await bo.getByRole("button", { name: /1 reply/ }).click();
  await expect(bo.getByText("Replying in the thread")).toBeVisible();

  // Reactions from the fixed set.
  const hi = bo.getByTestId("message").filter({ hasText: "glad to be here" }).first();
  await hi.hover();
  await hi.getByRole("button", { name: "React" }).click();
  await bo.getByRole("menuitem", { name: "🎉" }).click();
  await expect(ann.getByRole("button", { name: /🎉\s*1/ })).toBeVisible();

  // Now line.
  await ann.getByRole("button", { name: /Set what the team is working on/ }).click();
  await ann.getByLabel("Now line").fill("Shipping Atrium 0.1");
  await ann.getByLabel("Now line").press("Enter");
  await expect(bo.locator(".now-text")).toHaveText("Shipping Atrium 0.1");

  // DM.
  await bo.getByRole("button", { name: "New direct message" }).click();
  await bo.getByRole("dialog").getByRole("button", { name: "Ann" }).click();
  await bo.getByLabel("Message Ann").fill("psst, a private note");
  await bo.getByLabel("Message Ann").press("Enter");
  await expect(ann.getByRole("navigation").getByRole("button", { name: /^Bo/ })).toBeVisible();
  await ann.getByRole("navigation").getByRole("button", { name: /^Bo/ }).click();
  await expect(ann.getByText("psst, a private note")).toBeVisible();

  // Edits and deletes travel too.
  const mine = bo.getByTestId("message").filter({ hasText: "psst" });
  await mine.hover();
  await mine.getByRole("button", { name: "Edit" }).click();
  await bo.getByLabel("Edit message").fill("psst, an edited note");
  await bo.getByLabel("Edit message").press("Enter");
  await expect(ann.getByText("psst, an edited note")).toBeVisible();
  await expect(ann.getByText("(edited)")).toBeVisible();
});

test("channels are capped, history lands in the shared folder, catch up lists what you missed", async ({ browser }) => {
  const ann = await person(browser);
  await startWorkspace(ann, "Ann");
  await ann.getByRole("button", { name: "New channel" }).click();
  await ann.getByLabel("Name").fill("Design reviews");
  await ann.getByRole("button", { name: "Create channel" }).click();
  await expect(ann.getByRole("heading", { name: "# Design reviews" })).toBeVisible();
  await ann.getByLabel("Message #Design reviews").fill("Board v2 is up");
  await ann.getByLabel("Message #Design reviews").press("Enter");

  const files = await ann.evaluate(() => Object.keys(localStorage).filter((k) => k.includes("file:")).map((k) => k.split("\u0000")[1]));
  expect(files).toEqual(expect.arrayContaining(["atrium.json", "AGENTS.md"]));
  expect(files.some((f) => /^atrium-data\/channels\/design-reviews\/\d{4}-\d{2}-\d{2}\.[0-9a-f]{12}\.jsonl$/.test(f))).toBe(true);
  expect(files.some((f) => /^atrium-data\/workspace\/[0-9a-f]{12}\.jsonl$/.test(f))).toBe(true);

  const bo = await person(browser);
  await join(bo, await inviteFrom(ann), "Bo");
  await bo.getByRole("button", { name: "Catch up" }).click();
  await expect(bo.getByRole("button", { name: "# Design reviews" })).toBeVisible();
  await bo.getByRole("button", { name: "Mark all read" }).click();
  await expect(bo.getByText("You're all caught up")).toBeVisible();
});
