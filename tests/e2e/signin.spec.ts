import { expect, test, type Page } from "@playwright/test";
import { person, send } from "./helpers";

const RELAY = "http://127.0.0.1:8797";

async function lastMail(page: Page, to: string): Promise<{ subject: string; text: string }> {
  let mail: { subject: string; text: string }[] = [];
  await expect.poll(async () => (mail = await (await page.request.get(`${RELAY}/dev/mail?to=${encodeURIComponent(to)}`)).json()).length).toBeGreaterThan(0);
  return mail[mail.length - 1];
}

async function signIn(page: Page, email: string) {
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send code" }).click();
  await expect(page.getByLabel("Code")).toBeVisible();
  const code = /code: (\d{6})/.exec((await lastMail(page, email)).subject)![1];
  await page.getByLabel("Code").fill(code);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText(`Signed in as ${email}`)).toBeVisible();
}

test("sign in with an email code, invite by email, join, and add a second computer", async ({ browser }) => {
  const stamp = Date.now();
  const annEmail = `ann${stamp}@studio.test`;
  const boEmail = `bo${stamp}@studio.test`;

  // Ann signs in and starts a workspace.
  const ann = await person(browser);
  await signIn(ann, annEmail);
  await expect(ann.getByText("No invites waiting.")).toBeVisible();
  await ann.getByRole("tab", { name: "Start a workspace" }).click();
  await ann.getByLabel("Workspace name").fill("Studio");
  await ann.getByLabel("Your name").fill("Ann");
  await ann.getByRole("button", { name: "Start workspace" }).click();
  await expect(ann.getByLabel("Connected")).toBeVisible();

  // She invites Bo by email.
  await ann.keyboard.press("Control+,");
  await ann.getByRole("tab", { name: "People" }).click();
  await ann.getByLabel("Invite by email").fill(boEmail);
  await ann.getByRole("button", { name: "Invite", exact: true }).click();
  await expect(ann.getByTestId("invited")).toHaveText(new RegExp(boEmail));
  if (process.env.SHOTS) {
    await ann.getByRole("region", { name: "People" }).scrollIntoViewIfNeeded();
    await ann.screenshot({ path: `${process.env.SHOTS}/people.png` });
  }
  await ann.keyboard.press("Escape");
  expect((await lastMail(ann, boEmail)).subject).toBe("Ann invited you to Studio on Atrium");

  // Bo signs in, finds the invite and joins; Ann's computer lets him in.
  const bo = await person(browser);
  await signIn(bo, boEmail);
  await expect(bo.getByRole("radiogroup", { name: "Your workspaces" })).toContainText("Invited by Ann");
  await bo.getByLabel("Your name").fill("Bo");
  if (process.env.SHOTS) await bo.screenshot({ path: `${process.env.SHOTS}/signin-invite.png` });
  await bo.getByRole("button", { name: "Join workspace" }).click();
  await expect(bo.getByRole("heading", { name: "# general" })).toBeVisible();
  await send(bo, "#general", "Hi, I'm in");
  await expect(ann.getByTestId("message").filter({ hasText: "Hi, I'm in" })).toBeVisible();

  // Ann's laptop: signing in with her email makes it Ann, no link code needed.
  const laptop = await person(browser);
  await signIn(laptop, annEmail);
  await laptop.getByLabel("Your name").fill("Ann");
  await laptop.getByRole("button", { name: "Join workspace" }).click();
  await expect(laptop.getByRole("heading", { name: "# general" })).toBeVisible();
  await send(laptop, "#general", "From my laptop");
  await expect(bo.getByTestId("message").filter({ hasText: "From my laptop" })).toBeVisible();
  await expect(bo.locator(".message-author", { hasText: "Ann" })).toHaveCount(1);
});
