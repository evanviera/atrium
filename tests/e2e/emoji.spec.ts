import { expect, test } from "@playwright/test";
import { copyFromSettings, join, person, send, startWorkspace } from "./helpers";

test("profile pictures, any emoji, and team emoji that admins add", async ({ browser }) => {
  const ann = await person(browser);
  await startWorkspace(ann, "Ann");
  const bo = await person(browser);
  await join(bo, await copyFromSettings(ann, "Copy link"), "Bo");

  // Ann (the owner) sets a picture and adds a team emoji.
  await ann.keyboard.press("Control+,");
  await ann.getByTestId("pic-input").setInputFiles("assets/icon-1024.png");
  await expect(ann.locator(".pic-row img.avatar")).toBeVisible();
  await ann.getByRole("tab", { name: "Team emoji" }).click();
  await ann.getByTestId("emoji-input").setInputFiles("assets/icon-1024.png");
  await ann.getByLabel("Emoji name").fill("forme");
  await ann.getByRole("button", { name: "Add", exact: true }).click();
  await expect(ann.locator(".emoji-row code")).toHaveText(":forme:");
  await ann.keyboard.press("Escape");

  // Bo isn't an admin: he sees the emoji but can't add one.
  await bo.keyboard.press("Control+,");
  await bo.getByRole("tab", { name: "Team emoji" }).click();
  await expect(bo.locator(".emoji-row code")).toHaveText(":forme:");
  await expect(bo.getByRole("button", { name: "Add emoji…" })).toHaveCount(0);
  await bo.keyboard.press("Escape");

  // Typing ":for" suggests it; the message shows the picture.
  await bo.getByLabel("Message #general").fill("Ship it :for");
  await bo.getByRole("option", { name: ":forme:" }).click();
  await expect(bo.getByLabel("Message #general")).toHaveValue("Ship it :forme: ");
  await bo.getByLabel("Message #general").press("Enter");
  const msg = ann.getByTestId("message").filter({ hasText: "Ship it" });
  await expect(msg.locator("img.emoji")).toHaveAttribute("alt", ":forme:");
  // Ann's picture shows next to her messages on Bo's screen.
  await send(ann, "#general", "Hello");
  await expect(bo.getByTestId("message").filter({ hasText: "Hello" }).locator("img.avatar")).toBeVisible();

  // React with any emoji from the full picker, and with the team emoji.
  await msg.hover();
  await msg.getByRole("button", { name: "React" }).click();
  await msg.getByRole("menuitem", { name: "More emoji" }).click();
  await ann.getByLabel("Find an emoji").fill("rocket");
  await ann.getByLabel("Find an emoji").press("Enter");
  await msg.hover();
  await msg.getByRole("button", { name: "React" }).click();
  await msg.getByRole("menuitem", { name: "More emoji" }).click();
  if (process.env.SHOTS) await ann.screenshot({ path: `${process.env.SHOTS}/emoji-picker.png` });
  await ann.getByRole("button", { name: ":forme:" }).click();
  const reactions = bo.getByTestId("message").filter({ hasText: "Ship it" }).locator(".reaction");
  await expect(reactions).toHaveCount(2);
  await expect(reactions.first()).toContainText("🚀");
  await expect(reactions.nth(1).locator("img.emoji")).toBeVisible();
  if (process.env.SHOTS) await bo.screenshot({ path: `${process.env.SHOTS}/emoji-reactions.png` });
});
