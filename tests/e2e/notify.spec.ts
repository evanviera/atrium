import { expect, test } from "@playwright/test";
import { copyFromSettings, join, person, send, startWorkspace } from "./helpers";

test("a DM pops up inside Atrium while you're using it, and opens the message", async ({ browser }) => {
  const ann = await person(browser);
  await startWorkspace(ann, "Ann");
  const bo = await person(browser);
  await join(bo, await copyFromSettings(ann, "Copy link"), "Bo");

  await send(ann, "#general", "Morning");
  await expect(bo.getByText("Morning")).toBeVisible();
  // Ann is in #general with Atrium in front.
  await ann.bringToFront();
  await ann.evaluate(() => (document.hasFocus = () => true));
  await bo.getByRole("button", { name: "New direct message" }).click();
  await bo.getByRole("dialog").getByRole("button", { name: "Ann" }).click();
  await send(bo, "Ann", "Got a minute for shot 12?");

  const popup = ann.getByRole("region", { name: "New messages" }).getByRole("status");
  await expect(popup).toContainText("Bo");
  await expect(popup).toContainText("Got a minute for shot 12?");
  await popup.getByRole("button", { name: /Got a minute/ }).click();
  await expect(ann.getByRole("heading", { name: "Bo" })).toBeVisible();
  await expect(popup).toHaveCount(0);

  // Messages in the room you're reading don't pop up; dismissed ones go away.
  await send(bo, "Ann", "Still here");
  await expect(ann.getByText("Still here")).toBeVisible();
  await expect(popup).toHaveCount(0);
  await ann.getByRole("navigation").getByRole("button", { name: /general/ }).click();
  await send(bo, "Ann", "One more thing");
  await expect(popup).toContainText("One more thing");
  await popup.getByRole("button", { name: "Dismiss" }).click();
  await expect(popup).toHaveCount(0);

  // Going to the chat yourself clears its pop-up.
  await send(bo, "Ann", "Last one");
  await expect(popup).toContainText("Last one");
  await ann.getByRole("navigation").getByRole("button", { name: /^Bo/ }).click();
  await expect(popup).toHaveCount(0);
});

test("away from Atrium, the system notification carries a link to the message", async ({ browser }) => {
  const ann = await person(browser);
  await startWorkspace(ann, "Ann");
  const bo = await person(browser);
  await join(bo, await copyFromSettings(ann, "Copy link"), "Bo");

  await ann.evaluate(() => (document.hasFocus = () => false));
  await send(bo, "#general", "@Ann can you check the grade?");
  await expect.poll(() => ann.evaluate(() => Object.keys(localStorage).find((k) => k.endsWith("notified-link")) ?? "")).not.toBe("");
  const link = await ann.evaluate(() => localStorage.getItem(Object.keys(localStorage).find((k) => k.endsWith("notified-link"))!));
  expect(link).toMatch(/^https:\/\/forme\.md\/open\/atrium\/message\/.+\?room=general$/);
  await expect(ann.getByRole("region", { name: "New messages" })).toHaveCount(0);
});
