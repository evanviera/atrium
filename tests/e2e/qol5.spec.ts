import { expect, test } from "@playwright/test";
import { copyFromSettings, join, person, send, startWorkspace } from "./helpers";

const shots = process.env.SHOTS;

test("first run shows a welcome once", async ({ browser }) => {
  const ann = await person(browser, { keepWelcome: true });
  await startWorkspace(ann, "Ann");
  const welcome = ann.getByRole("dialog", { name: "Welcome to Studio" });
  await expect(welcome).toBeVisible();
  if (shots) await ann.screenshot({ path: `${shots}/welcome.png` });
  await welcome.getByRole("button", { name: "Start talking" }).click();
  await expect(welcome).toHaveCount(0);
  await ann.reload();
  await expect(ann.getByRole("heading", { name: "# general" })).toBeVisible();
  await expect(ann.getByRole("dialog")).toHaveCount(0);
});

test("threads open in a panel, show up in Threads, and formatting keys work", async ({ browser }) => {
  const ann = await person(browser);
  await startWorkspace(ann, "Ann");
  const bo = await person(browser);
  await join(bo, await copyFromSettings(ann, "Copy link"), "Bo");

  await send(ann, "#general", "Which logo do we ship?");
  const first = bo.getByTestId("message").filter({ hasText: "Which logo" });
  await first.hover();
  await first.getByRole("button", { name: "Reply in thread" }).click();
  const panel = bo.getByRole("complementary", { name: "Thread" });
  await expect(panel).toBeVisible();
  // ⌘B / Ctrl+B wraps the selection in bold.
  const box = panel.getByLabel("Reply…");
  await box.fill("the round one");
  await box.press("Shift+Home");
  await box.press("Control+b");
  await expect(box).toHaveValue("**the round one**");
  await box.press("Enter");
  await expect(panel.locator(".thread strong")).toHaveText("the round one");

  // Ann sees a dot on the thread and finds it under Threads.
  await expect(ann.getByRole("button", { name: /1 reply/ })).toBeVisible();
  await ann.getByRole("button", { name: "Threads" }).click();
  await expect(ann.locator(".thread-row")).toHaveCount(1);
  await expect(ann.locator(".thread-row.new")).toHaveCount(1);
  await ann.locator(".thread-row").click();
  await expect(ann.getByRole("complementary", { name: "Thread" }).getByText("the round one")).toBeVisible();
  if (shots) await ann.screenshot({ path: `${shots}/thread-panel.png` });
  await ann.keyboard.press("Escape");
  await expect(ann.getByRole("complementary", { name: "Thread" })).toHaveCount(0);
});

test("status, person card, People page and a starred channel", async ({ browser }) => {
  const ann = await person(browser);
  await startWorkspace(ann, "Ann");
  const bo = await person(browser);
  await join(bo, await copyFromSettings(ann, "Copy link"), "Bo");

  // Ann sets a status in Settings.
  await ann.keyboard.press("Control+,");
  await ann.getByRole("textbox", { name: "Status" }).fill("Reviewing boards");
  await ann.getByRole("textbox", { name: "Status" }).press("Enter");
  await ann.keyboard.press("Escape");
  await send(ann, "#general", "Back after lunch");

  // Bo sees it next to her name and on her card.
  const msg = bo.getByTestId("message").filter({ hasText: "Back after lunch" });
  await expect(msg.locator(".message-status")).toHaveText("Reviewing boards");
  await msg.getByRole("button", { name: "Ann's card" }).first().click();
  const card = bo.getByRole("dialog", { name: "Ann" });
  await expect(card).toContainText("Reviewing boards");
  await expect(card).toContainText("Owner");
  if (shots) await bo.screenshot({ path: `${shots}/person-card.png` });
  await card.getByRole("button", { name: "Message" }).click();
  await expect(bo.getByLabel("Message Ann")).toBeVisible();

  // People page.
  await bo.getByRole("button", { name: "People" }).click();
  await expect(bo.locator(".people-row")).toHaveCount(2);
  await expect(bo.locator(".people-row").filter({ hasText: "Ann" })).toContainText("Reviewing boards");
  // The name sits right beside the picture, clear of the Message button.
  const row = bo.locator(".people-row").filter({ hasText: "Ann" });
  const [pic, name, button] = await Promise.all([row.locator(".avatar"), row.locator(".people-name"), row.getByRole("button", { name: "Message" })].map((l) => l.boundingBox()));
  expect(name!.x - (pic!.x + pic!.width)).toBeLessThan(24);
  expect(name!.x + name!.width).toBeLessThanOrEqual(button!.x);

  // Star a channel: it moves to Starred at the top.
  await bo.getByRole("button", { name: "general" }).click({ button: "right" });
  await bo.getByRole("menuitem", { name: "Star" }).click();
  await expect(bo.locator(".nav-section").first()).toContainText("Starred");
  if (shots) await bo.screenshot({ path: `${shots}/people-starred.png` });
});

test("send later, mark unread, the media tab and the viewer", async ({ browser }) => {
  const ann = await person(browser);
  await startWorkspace(ann, "Ann");
  const bo = await person(browser);
  await join(bo, await copyFromSettings(ann, "Copy link"), "Bo");

  // Send later: waits in a bar above the box until it's sent.
  await ann.getByLabel("Message #general").fill("Standup notes");
  await ann.getByRole("button", { name: "Send later" }).click();
  await ann.getByRole("menuitem", { name: /In 1 hour/ }).click();
  await expect(ann.locator(".scheduled-row")).toContainText("Standup notes");
  await expect(bo.getByText("Standup notes")).toHaveCount(0);
  await ann.locator(".scheduled-row").getByRole("button", { name: "Send now" }).click();
  await expect(bo.getByText("Standup notes")).toBeVisible();
  await expect(ann.locator(".scheduled-row")).toHaveCount(0);

  // Mark unread from a message: the room keeps its dot.
  const m = bo.getByTestId("message").filter({ hasText: "Standup notes" });
  await m.click({ button: "right" });
  await bo.getByRole("menuitem", { name: "Mark unread from here" }).click();
  await bo.getByRole("button", { name: "Catch up" }).click();
  await expect(bo.locator(".nav-item.unread").filter({ hasText: "general" })).toHaveCount(1);

  // Pictures and files tab, and the viewer with arrows.
  await ann.getByTestId("image-input").setInputFiles("assets/icon-1024.png");
  await ann.getByLabel("Message #general").press("Enter");
  await ann.getByTestId("image-input").setInputFiles("assets/icon-1024.png");
  await ann.getByLabel("Message #general").fill("again");
  await ann.getByLabel("Message #general").press("Enter");
  await ann.getByRole("button", { name: "Pictures and files" }).click();
  await expect(ann.locator(".media-tile")).toHaveCount(2);
  await ann.locator(".media-tile").first().click();
  // Newest first in the grid; the arrows step through the room in order.
  await expect(ann.locator(".lightbox")).toContainText("2 of 2");
  await ann.keyboard.press("ArrowLeft");
  await expect(ann.locator(".lightbox")).toContainText("1 of 2");
  await ann.keyboard.press("z");
  await expect(ann.locator(".lightbox.actual")).toHaveCount(1);
  if (shots) await ann.screenshot({ path: `${shots}/viewer.png` });
  await ann.keyboard.press("Escape");
  await expect(ann.locator(".lightbox")).toHaveCount(0);
});
