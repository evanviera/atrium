import { expect, test } from "@playwright/test";
import { copyFromSettings, join, person, send, startWorkspace } from "./helpers";

const CARD = `---
id: "card_mbx2k9q1a7f3kd"
title: "Write launch post"
boardId: "board_1"
listId: "todo"
due: "2026-02-14"
completed: false
archived: false
subtasks: [{"id":"s1","title":"Draft","completed":true,"url":"","items":[]},{"id":"s2","title":"Review","completed":false,"url":"","items":[]}]
---
Notes`;

test("a Limn card link shows a live preview and opens in Limn", async ({ browser }) => {
  const ann = await person(browser);
  await startWorkspace(ann, "Ann");
  const bo = await person(browser);
  await join(bo, await copyFromSettings(ann, "Copy link"), "Bo");

  // Bo has the Limn workspace on his computer (the mock picks "/Shared/Team chat").
  await bo.evaluate((card) => {
    const k = (p: string) => `atrium-mock:file:/Shared/Team chat\u0000${p}`;
    localStorage.setItem(k("cards/card_mbx2k9q1a7f3kd.md"), card);
    localStorage.setItem(k("boards/board_1.json"), JSON.stringify({ name: "Launch", lists: [{ id: "todo", name: "To do" }] }));
  }, CARD);
  await bo.keyboard.press("Control+,");
  await bo.getByRole("region", { name: "Limn" }).getByRole("button", { name: "Add…" }).click();
  await bo.keyboard.press("Escape");

  await send(ann, "#general", "Can you take limn://card/card_mbx2k9q1a7f3kd ?");

  // Ann has no Limn folder: just the link and the Open button.
  await expect(ann.getByTestId("limn-preview")).toContainText("A card in Limn");
  // Bo sees the card itself.
  const preview = bo.getByTestId("limn-preview");
  await expect(preview).toContainText("Write launch post");
  await expect(preview).toContainText("Launch · To do · Due Feb 14 · 1/2 steps");
  if (process.env.SHOTS) await bo.screenshot({ path: `${process.env.SHOTS}/limn-preview.png` });
  await preview.getByRole("button", { name: "Open in Limn" }).click();
  // Plain links open outside Atrium too.
  await bo.getByRole("link", { name: "limn://card/card_mbx2k9q1a7f3kd" }).click();
  const opened = await bo.evaluate(() => JSON.parse(localStorage.getItem("atrium-mock:opened") ?? "[]"));
  expect(opened).toEqual(["limn://card/card_mbx2k9q1a7f3kd", "limn://card/card_mbx2k9q1a7f3kd"]);
});
