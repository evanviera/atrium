import { expect, test } from "@playwright/test";
import { copyFromSettings, join, person, send, startWorkspace } from "./helpers";

test("an admin removes someone: they see nothing new, the rest move to a new key", async ({ browser }) => {
  const ann = await person(browser);
  await startWorkspace(ann, "Ann");
  const invite = await copyFromSettings(ann, "Copy link");
  const bo = await person(browser);
  await join(bo, invite, "Bo");
  const cy = await person(browser);
  await join(cy, invite, "Cy");
  await send(cy, "#general", "hi from Cy");
  await expect(ann.getByTestId("message").filter({ hasText: "hi from Cy" })).toBeVisible();

  await ann.keyboard.press("Control+,");
  await ann.getByRole("tab", { name: "People" }).click();
  const people = ann.getByRole("region", { name: "People" });
  await expect(people.getByTestId("member")).toHaveCount(3);
  await expect(people.getByTestId("member").filter({ hasText: "Ann" })).toContainText("Owner");
  await people.getByTestId("member").filter({ hasText: "Cy" }).getByRole("button", { name: "Remove…" }).click();
  await expect(ann.getByRole("alertdialog", { name: "Remove person" })).toContainText("Drive or Dropbox");
  await ann.getByRole("alertdialog", { name: "Remove person" }).getByRole("button", { name: "Remove" }).click();
  await expect(people.getByTestId("removed-member")).toHaveText(/Cy/);
  await ann.keyboard.press("Escape");

  // Cy is told, and the old invite link no longer reaches anyone.
  await expect(cy.getByText("An admin removed you from Studio.")).toBeVisible();
  await expect.poll(() => copyFromSettings(ann, "Copy link"), { timeout: 10_000 }).not.toBe(invite);

  // Ann and Bo carry on, on the new key.
  await expect(ann.getByLabel("Connected")).toBeVisible();
  await expect(bo.getByLabel("Connected")).toBeVisible();
  await send(ann, "#general", "after the change");
  await expect(bo.getByTestId("message").filter({ hasText: "after the change" })).toBeVisible();
  await send(bo, "#general", "and back");
  await expect(ann.getByTestId("message").filter({ hasText: "and back" })).toBeVisible();
  await expect(cy.getByText("after the change")).toHaveCount(0);
});

test("an admin renames the workspace for everyone, and the folder keeps its name", async ({ browser }) => {
  const ann = await person(browser);
  await startWorkspace(ann, "Ann");
  const invite = await copyFromSettings(ann, "Copy link");
  const bo = await person(browser);
  await join(bo, invite, "Bo");

  await ann.getByRole("button", { name: "Workspace: Studio" }).click();
  await ann.getByRole("menuitem", { name: "Rename Studio…" }).click();
  const dialog = ann.getByRole("dialog", { name: "Rename workspace" });
  await expect(dialog).toContainText("The shared folder keeps its own name.");
  await dialog.getByLabel("Name").fill("Two Embers");
  await dialog.getByRole("button", { name: "Rename" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(ann.getByRole("button", { name: "Workspace: Two Embers" })).toBeVisible();
  await expect(bo.getByRole("button", { name: "Workspace: Two Embers" })).toBeVisible();

  // Someone who joins later with the old invite gets the new name; only admins can change it.
  const cy = await person(browser);
  await join(cy, invite, "Cy");
  await cy.getByRole("button", { name: "Workspace: Two Embers" }).click();
  await expect(cy.getByRole("menuitem", { name: "Invite people…" })).toBeVisible();
  await expect(cy.getByRole("menuitem", { name: /Rename/ })).toHaveCount(0);

  // It stays after a restart, and the folder's own record of it follows.
  await ann.reload();
  await expect(ann.getByRole("button", { name: "Workspace: Two Embers" })).toBeVisible();
  const manifest = await ann.evaluate(() => Object.keys(localStorage).filter((k) => k.endsWith("atrium.json")).map((k) => localStorage.getItem(k)).find((t) => t?.includes('"relay"')));
  expect(JSON.parse(manifest ?? "{}").name).toBe("Two Embers");
});
