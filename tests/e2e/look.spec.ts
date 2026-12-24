import { expect, test } from "@playwright/test";
import { copyFromSettings, join, person, send, startWorkspace } from "./helpers";

test("a green dot shows who's online, and goes when they leave", async ({ browser }) => {
  const ann = await person(browser);
  await startWorkspace(ann, "Ann");
  const bo = await person(browser);
  await join(bo, await copyFromSettings(ann, "Copy link"), "Bo");
  await send(bo, "#general", "hello");
  await ann.getByRole("button", { name: "New direct message" }).click();
  await ann.getByRole("dialog").getByRole("button", { name: "Bo" }).click();
  const row = ann.getByRole("navigation").locator(".nav-item", { hasText: "Bo" });
  await expect(row.locator(".online-dot")).toBeVisible();
  await bo.close();
  await expect(row.locator(".online-dot")).toHaveCount(0);
});

test("the message box: mention and send with the mouse, conversation at the bottom", async ({ browser }) => {
  const ann = await person(browser);
  await startWorkspace(ann, "Ann");
  await expect(ann.getByRole("button", { name: "Send message" })).toBeDisabled();
  const bo = await person(browser);
  await join(bo, await copyFromSettings(ann, "Copy link"), "Bo");
  await ann.getByRole("button", { name: "Mention someone" }).click();
  await ann.getByRole("option", { name: "Bo" }).click();
  await ann.keyboard.type("are you in?");
  await ann.getByRole("button", { name: "Send message" }).click();
  await expect(bo.locator(".message.for-me")).toContainText("are you in?");

  // With one short message, it sits just above the box, not at the top.
  const msg = (await ann.getByTestId("message").last().boundingBox())!;
  const box = (await ann.locator(".composer-box").boundingBox())!;
  expect(box.y - (msg.y + msg.height)).toBeLessThan(60);
});

test("settings open in sections", async ({ browser }) => {
  const ann = await person(browser);
  await startWorkspace(ann, "Ann");
  await ann.keyboard.press("Control+,");
  const dialog = ann.getByRole("dialog", { name: "Settings" });
  const size = await dialog.boundingBox();
  for (const name of ["Appearance", "Notifications", "People", "Team emoji", "Limn", "Workspace", "You"]) {
    await dialog.getByRole("tab", { name }).click();
    await expect(dialog.getByRole("tab", { name })).toHaveAttribute("aria-selected", "true");
    // The window keeps its size from one section to the next.
    expect(await dialog.boundingBox()).toEqual(size);
  }
});

test("a message's menu stays put while its submenus open", async ({ browser }) => {
  const ann = await person(browser);
  await startWorkspace(ann, "Ann");
  await send(ann, "#general", "Lunch at noon");
  const msg = ann.getByTestId("message").filter({ hasText: "Lunch at noon" });
  await msg.click({ button: "right" });
  const copy = ann.getByRole("menuitem", { name: "Copy link" });
  const before = await copy.boundingBox();
  await ann.getByRole("menuitem", { name: "Remind me" }).hover();
  await expect(ann.locator(".submenu")).toBeVisible();
  expect(await copy.boundingBox()).toEqual(before);
  // All of the submenu is inside the window.
  const sub = (await ann.locator(".submenu").boundingBox())!;
  expect(sub.x + sub.width).toBeLessThanOrEqual(1280);
  expect(sub.y + sub.height).toBeLessThanOrEqual(800);
  await ann.keyboard.press("Escape");
  await expect(ann.locator(".context-menu")).toHaveCount(0);
});
