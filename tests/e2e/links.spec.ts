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
  await bo.getByRole("tab", { name: "Limn" }).click();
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

test("Limn on the same computer posts card updates as you and tags the right person", async ({ browser }) => {
  const ann = await person(browser);
  await startWorkspace(ann, "Ann");
  const bo = await person(browser);
  await join(bo, await copyFromSettings(ann, "Copy link"), "Bo");

  // Atrium's pairing card names the workspace and its channels, for Limn's Settings.
  const card = await ann.waitForFunction(() => localStorage.getItem("atrium-mock:forme:apps/atrium.json"));
  const workspace = JSON.parse((await card.jsonValue()) as string).workspaces[0];
  expect(workspace.channels).toEqual([{ id: "general", name: "general" }]);

  // Play Limn on each computer: one shared vault linked to #general, plus a personal one.
  const limnCard = (me: { id: string; name: string }) =>
    JSON.stringify({
      app: "limn",
      format: 1,
      vaults: [
        { id: "vault_studio", name: "Studio", path: "/Limn/Studio", me, atrium: { workspace: workspace.id, channel: "general" } },
        { id: "", name: "Personal", path: "/Limn/Personal", me: null, atrium: null }
      ]
    });
  for (const [page, me] of [
    [ann, { id: "m_ann", name: "Ann" }],
    [bo, { id: "m_bo", name: "Robert" }]
  ] as const) {
    await page.evaluate(
      ({ text, card }) => {
        localStorage.setItem("atrium-mock:forme:apps/limn.json", text);
        localStorage.setItem("atrium-mock:file:/Limn/Studio\u0000cards/card_mbx2k9q1a7f3kd.md", card);
      },
      { text: limnCard(me), card: CARD }
    );
  }
  // Bo's Atrium tells the team "in Studio I'm Robert" without Bo doing anything.
  await expect.poll(() => ann.evaluate(() => (localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith("atrium-mock:cache:"))!) ?? "").includes('"limn","vault_studio","m_bo"'))).toBe(true);

  // Ann assigns the card to Robert in Limn: Limn leaves a note for Atrium.
  await ann.evaluate((w) => {
    const note = { format: 1, from: "limn", vault: "vault_studio", workspace: w, channel: "general", event: "assigned", card: "card_mbx2k9q1a7f3kd", title: "ignored", by: { id: "m_ann", name: "Ann" }, people: [{ id: "m_bo", name: "Robert" }], detail: "", at: Date.now() };
    localStorage.setItem("atrium-mock:forme:note:1-a.json", JSON.stringify(note));
    localStorage.setItem("atrium-mock:forme:notes", JSON.stringify(["1-a.json"]));
  }, workspace.id);

  const posted = bo.getByTestId("message").filter({ hasText: "via Limn" });
  await expect(posted).toContainText("assigned Write launch post to @Bo");
  await expect(posted.getByTestId("limn-preview")).toBeVisible();
  await expect(ann.getByTestId("message").filter({ hasText: "via Limn" })).toContainText("Ann");
  // Bo was tagged like any @mention, and the note is used up.
  await expect(posted).toHaveClass(/for-me/);
  expect(await ann.evaluate(() => localStorage.getItem("atrium-mock:forme:notes"))).toBe("[]");
  if (process.env.SHOTS) await bo.screenshot({ path: `${process.env.SHOTS}/limn-update.png` });
});

test("a Locus board link shows the board when this computer has it", async ({ browser }) => {
  const ann = await person(browser);
  await startWorkspace(ann, "Ann");
  const bo = await person(browser);
  await join(bo, await copyFromSettings(ann, "Copy link"), "Bo");

  // Bo has the board in Locus (Atrium reads Locus's card and its shared previews).
  const pixel = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/yQALCAABAAEBAREA/8wABgAQEAX/2gAIAQEAAD8A0s8g/9k=";
  await bo.evaluate((thumb) => {
    const id = "board_0123456789abcdef";
    localStorage.setItem(`atrium-mock:locus:${id}`, JSON.stringify({ board: "Refs", folder: null, images: 214, more: false, thumbs: [thumb, thumb] }));
    localStorage.setItem(`atrium-mock:locus:${id}/Mood board`, JSON.stringify({ board: "Refs", folder: "Mood board", images: 1, more: false, thumbs: [] }));
  }, pixel);

  await send(ann, "#general", "New refs: https://forme.md/open/locus/board/board_0123456789abcdef?folder=Mood%20board and the whole board locus://board/board_0123456789abcdef");

  // Ann doesn't have it: the folder's name and the Open button.
  await expect(ann.getByTestId("locus-preview").first()).toContainText("Mood board");
  const previews = bo.getByTestId("locus-preview");
  await expect(previews).toHaveCount(2);
  await expect(previews.nth(0)).toContainText("Locus folder");
  await expect(previews.nth(0)).toContainText("Refs · 1 image");
  await expect(previews.nth(1)).toContainText("Refs");
  await expect(previews.nth(1)).toContainText("214 images");
  await expect(previews.nth(1).locator("img")).toHaveCount(2);
  if (process.env.SHOTS) await bo.screenshot({ path: `${process.env.SHOTS}/locus-preview.png` });
  await previews.nth(0).getByRole("button", { name: "Open in Locus" }).click();
  const opened = await bo.evaluate(() => JSON.parse(localStorage.getItem("atrium-mock:opened") ?? "[]"));
  expect(opened).toEqual(["locus://board/board_0123456789abcdef?folder=Mood%20board"]);
});

test("Cerno's updates post as you, and its links show the frame", async ({ browser }) => {
  const ann = await person(browser);
  await startWorkspace(ann, "Ann");
  const bo = await person(browser);
  await join(bo, await copyFromSettings(ann, "Copy link"), "Bo");

  // "Post to Atrium" in Ann's Cerno left a note; the review folder is on her computer.
  await ann.waitForFunction(() => localStorage.getItem("atrium-mock:forme:apps/atrium.json")?.includes('"general"'));
  await ann.evaluate(() => {
    const workspace = JSON.parse(localStorage.getItem("atrium-mock:forme:apps/atrium.json") ?? "{}").workspaces[0].id;
    const project = "project_3f9c0a7e12b45d68";
    const media = "0123456789abcdef";
    const poster = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='48' height='27'%3E%3Crect width='48' height='27' fill='%23567'/%3E%3C/svg%3E";
    localStorage.setItem("atrium-mock:forme:apps/cerno.json", JSON.stringify({ app: "cerno", format: 1, projects: [{ id: project, name: "Lamplight shots", path: "/Drive/Lamplight shots" }] }));
    localStorage.setItem(`atrium-mock:cerno:${project}/${media}`, JSON.stringify({ project: "Lamplight shots", name: "sh010_anim_v003", frames: 120, poster }));
    localStorage.setItem("atrium-mock:forme:note:1-c.json", JSON.stringify({ format: 1, from: "cerno", project, workspace, channel: "general", event: "link", media, frame: 112, by: { name: "Ann" }, at: Date.now() }));
    localStorage.setItem("atrium-mock:forme:notes", JSON.stringify(["1-c.json"]));
  });

  const posted = bo.getByTestId("message").filter({ hasText: "sh010_anim_v003" });
  await expect(posted).toContainText("shared frame 113 of sh010_anim_v003", { timeout: 15_000 });
  await expect(posted).toContainText("via Cerno");
  await expect(posted.locator(".message-author")).toHaveText("Ann");
  // Bo hasn't got the folder: the frame and the button, no name or picture.
  await expect(posted.getByTestId("cerno-preview")).toContainText("A review in Cerno");
  const mine = ann.getByTestId("cerno-preview");
  await expect(mine).toContainText("sh010_anim_v003");
  await expect(mine).toContainText("Frame 113 · Lamplight shots");
  await expect(mine.locator("img")).toBeVisible();
  if (process.env.SHOTS) await ann.screenshot({ path: `${process.env.SHOTS}/cerno-update.png` });
  await mine.getByRole("button", { name: "Open in Cerno" }).click();
  expect(await ann.evaluate(() => JSON.parse(localStorage.getItem("atrium-mock:opened") ?? "[]"))).toEqual(["cerno://open/project_3f9c0a7e12b45d68/0123456789abcdef?frame=112"]);
  expect(await ann.evaluate(() => localStorage.getItem("atrium-mock:forme:notes"))).toBe("[]");
});
