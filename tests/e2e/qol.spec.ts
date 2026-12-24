import { expect, test } from "@playwright/test";
import { copyFromSettings, join, person, send, startWorkspace } from "./helpers";

test("drafts stay, ⌘K jumps, channels get a description, lists render", async ({ browser }) => {
  const ann = await person(browser);
  await startWorkspace(ann, "Ann");

  // A second channel to move between.
  await ann.getByRole("button", { name: "New channel" }).click();
  await ann.getByLabel("Name").fill("design");
  await ann.getByRole("button", { name: "Create channel" }).click();
  await expect(ann.getByRole("heading", { name: "# design" })).toBeVisible();

  await ann.getByLabel("Message #design").fill("Half a thought");
  await ann.keyboard.press("Control+k");
  await ann.getByLabel("Channel or person").fill("gen");
  await ann.getByLabel("Channel or person").press("Enter");
  await expect(ann.getByRole("heading", { name: "# general" })).toBeVisible();
  await ann.keyboard.press("Control+k");
  await ann.getByRole("option", { name: "design" }).click();
  await expect(ann.getByLabel("Message #design")).toHaveValue("Half a thought");
  // It survives a restart too.
  await ann.reload();
  await expect(ann.getByLabel("Message #design")).toHaveValue("Half a thought");
  await ann.getByLabel("Message #design").press("Enter");
  await expect(ann.getByLabel("Message #design")).toHaveValue("");

  await ann.getByRole("button", { name: "Add a description" }).click();
  await ann.getByLabel("Channel description").fill("Mockups and reviews");
  await ann.getByLabel("Channel description").press("Enter");
  await expect(ann.getByRole("button", { name: "Mockups and reviews" })).toBeVisible();

  await send(ann, "#design", "Today:\n- icons\n- type scale\n\n1. first\n2. second");
  const last = ann.getByTestId("message").last();
  await expect(last.locator("ul li")).toHaveText(["icons", "type scale"]);
  await expect(last.locator("ol li")).toHaveText(["first", "second"]);
});

test("mute, save for later, message links and search filters", async ({ browser }) => {
  const ann = await person(browser);
  await startWorkspace(ann, "Ann");
  const bo = await person(browser);
  await join(bo, await copyFromSettings(ann, "Copy link"), "Bo");

  // Muted: no dot for ordinary messages.
  await bo.getByRole("button", { name: "Notifications for this channel" }).click();
  await bo.getByRole("menuitemradio", { name: "Nothing (muted)" }).click();
  await bo.getByRole("button", { name: "Notifications for this channel" }).click();
  await expect(bo.getByRole("menuitemradio", { name: "Nothing (muted)" })).toHaveAttribute("aria-checked", "true");
  await bo.keyboard.press("Escape");
  await bo.keyboard.press("Control+k");
  await bo.getByLabel("Channel or person").fill("Ann");
  await bo.getByLabel("Channel or person").press("Enter");
  await send(ann, "#general", "Lunch at noon");
  await expect(bo.locator(".nav-item.muted")).toHaveCount(1);
  await expect(bo.locator(".nav-item.unread")).toHaveCount(0);

  // Save for later.
  await bo.keyboard.press("Control+k");
  await bo.getByRole("option", { name: "general" }).click();
  const msg = bo.getByTestId("message").filter({ hasText: "Lunch at noon" });
  await msg.hover();
  await msg.getByRole("button", { name: "Save for later" }).click();
  await bo.getByRole("button", { name: "Saved", exact: true }).click();
  await expect(bo.locator(".saved-row")).toContainText("Lunch at noon");

  // A link to a message jumps to it inside Atrium.
  await ann.getByTestId("message").filter({ hasText: "Lunch at noon" }).hover();
  await ann.getByTestId("message").filter({ hasText: "Lunch at noon" }).getByRole("button", { name: "More" }).click();
  await ann.getByRole("menuitem", { name: "Copy link" }).click();
  await expect.poll(() => ann.evaluate(() => navigator.clipboard.readText())).toMatch(/^https:\/\/forme\.md\/open\/atrium\/message\/[0-9a-f]+\/[0-9a-f]{64}\?room=general$/);
  const link = await ann.evaluate(() => navigator.clipboard.readText());
  await send(ann, "#general", `See ${link}`);
  await bo.getByRole("button", { name: "general", exact: true }).click();
  await bo.getByRole("link", { name: link }).click();
  await expect(bo.locator(".message.focused")).toContainText("Lunch at noon");
  expect(await bo.evaluate(() => localStorage.getItem("atrium-mock:opened"))).toBeNull();

  // Search filters.
  await send(ann, "#general", "Lunch menu https://example.com/menu");
  await bo.keyboard.press("Control+f");
  await bo.getByRole("textbox", { name: "Search" }).fill("lunch from:Ann has:link");
  await expect(bo.locator(".search-hit")).toHaveCount(1);
  await bo.getByRole("textbox", { name: "Search" }).fill("lunch from:Bo");
  await expect(bo.locator(".search-hit")).toHaveCount(0);
  await bo.getByRole("textbox", { name: "Search" }).fill("lunch in:#general");
  await expect(bo.locator(".search-hit")).toHaveCount(2);
});

test("files that aren't images post as cards and open", async ({ browser }) => {
  const ann = await person(browser);
  await startWorkspace(ann, "Ann");
  await ann.getByTestId("image-input").setInputFiles({ name: "Brief v2.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 brief") });
  await expect(ann.locator(".attachment.file")).toContainText("Brief v2.pdf");
  await send(ann, "#general", "The brief");
  const card = ann.getByTestId("file-card");
  await expect(card).toContainText("Brief v2.pdf");
  await card.getByRole("button", { name: "Open" }).click();
  const opened = await ann.evaluate(() => JSON.parse(localStorage.getItem("atrium-mock:opened") ?? "[]"));
  expect(opened[0]).toMatch(/^open:files\/[0-9a-f]{64}\.pdf$/);
});
