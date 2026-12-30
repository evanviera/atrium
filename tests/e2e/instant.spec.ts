import { expect, test, type Browser, type Page } from "@playwright/test";
import { makeJoinLink } from "../../src/lib/invite";
import { person, send } from "./helpers";

// Getting in while nobody else is online: an invite link, and a recovery code.

const RELAY = "http://127.0.0.1:8797";

async function lastMail(page: Page, to: string): Promise<{ subject: string; text: string }> {
  let mail: { subject: string; text: string }[] = [];
  await expect.poll(async () => (mail = await (await page.request.get(`${RELAY}/dev/mail?to=${encodeURIComponent(to)}`)).json()).length).toBeGreaterThan(0);
  return mail[mail.length - 1];
}

/** `typed`: false when the invite link already filled the email in. */
async function signIn(page: Page, email: string, typed = true) {
  if (typed) await page.getByLabel("Email").fill(email);
  else await expect(page.getByLabel("Email")).toHaveValue(email);
  const before = ((await (await page.request.get(`${RELAY}/dev/mail?to=${encodeURIComponent(email)}`)).json()) as unknown[]).length;
  await page.getByRole("button", { name: "Send code" }).click();
  await expect(page.getByLabel("Code")).toBeVisible();
  await expect.poll(async () => ((await (await page.request.get(`${RELAY}/dev/mail?to=${encodeURIComponent(email)}`)).json()) as unknown[]).length).toBeGreaterThan(before);
  await page.getByLabel("Code").fill(/code: (\d{6})/.exec((await lastMail(page, email)).subject)![1]);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

async function annStarts(browser: Browser, email: string): Promise<Page> {
  const ann = await person(browser);
  await signIn(ann, email);
  await expect(ann.getByText(`Signed in as ${email}`)).toBeVisible();
  await ann.getByRole("tab", { name: "Start a workspace" }).click();
  await ann.getByLabel("Workspace name").fill("Studio");
  await ann.getByLabel("Your name").fill("Ann");
  await ann.getByRole("button", { name: "Start workspace" }).click();
  await ann.waitForResponse((r) => r.url().endsWith("/auth/starter"));
  await expect(ann.getByLabel("Connected")).toBeVisible();
  return ann;
}

async function invite(page: Page, email: string): Promise<string> {
  await page.keyboard.press("Control+,");
  await page.getByRole("tab", { name: "People" }).click();
  await page.getByLabel("Invite by email").fill(email);
  await page.getByRole("button", { name: "Invite", exact: true }).click();
  await page.getByRole("button", { name: "Copy their link" }).click();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/invite-link.png` });
  await page.keyboard.press("Escape");
  return link;
}

async function makeRecoveryCode(page: Page): Promise<string> {
  await page.keyboard.press("Control+,");
  await page.getByRole("tab", { name: "You" }).click();
  const box = page.getByRole("group", { name: "Recovery code" });
  await box.getByRole("button", { name: "Make a code" }).click();
  await expect(box).toContainText("Keep it somewhere safe");
  const code = (await box.locator("code").textContent())!;
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/recovery-code.png` });
  await page.keyboard.press("Escape");
  return code;
}

const offline = (page: Page) => page.context().close();

test("an invite link gets someone in while nobody is online, once, and only them", async ({ browser }) => {
  const stamp = Date.now();
  const boEmail = `ben${stamp}@studio.test`;
  const ann = await annStarts(browser, `ida${stamp}@studio.test`);
  const link = await invite(ann, boEmail);
  expect(link).toContain("https://forme.md/open/atrium/join#");
  const mail = (await lastMail(ann, boEmail)).text;
  expect(mail).toContain("Ann also has an invite link for you");
  expect(mail).not.toContain(link.split("#")[1]);
  await offline(ann);

  const bo = await person(browser);
  await bo.getByRole("tab", { name: "Join with an invite" }).click();
  await bo.getByLabel("Invite link").fill(link);
  await expect(bo.getByText(`Sign in as ${boEmail} to join Studio.`)).toBeVisible();
  await signIn(bo, boEmail, false);
  await bo.getByLabel("Your name").fill("Bo");
  if (process.env.SHOTS) await bo.screenshot({ path: `${process.env.SHOTS}/join-link.png` });
  await bo.getByRole("button", { name: "Join workspace" }).click();
  await expect(bo.getByRole("heading", { name: "# general" })).toBeVisible();
  await expect(bo.getByLabel("Connected")).toBeVisible();
  await send(bo, "#general", "In, and nobody was here");
  await expect(bo.getByTestId("message").filter({ hasText: "nobody was here" })).toBeVisible();
  await bo.waitForTimeout(500);
  await offline(bo);

  // The link is used up: on another computer it leaves Bo waiting, with a word on why.
  const again = await person(browser);
  await signIn(again, boEmail);
  await again.getByLabel("Your name").fill("Bo");
  await again.getByRole("button", { name: "Join workspace" }).click();
  await expect(again.getByText("seems to be online to let you in")).toBeVisible();
  await again.getByLabel("Invite link or recovery code").fill(link);
  await again.getByRole("button", { name: "Join", exact: true }).click();
  await expect(again.getByRole("alert")).toContainText("expired or was already used");
  if (process.env.SHOTS) await again.screenshot({ path: `${process.env.SHOTS}/waiting.png` });
});

test("a recovery code gets your new computer in, also after the key changed", async ({ browser }) => {
  const stamp = Date.now();
  const annEmail = `ida${stamp}@studio.test`;
  const boEmail = `ben${stamp}@studio.test`;
  const cyEmail = `cy${stamp}@studio.test`;
  const ann = await annStarts(browser, annEmail);
  const code = await makeRecoveryCode(ann);
  const boLink = await invite(ann, boEmail);
  const cyLink = await invite(ann, cyEmail);

  const bo = await person(browser);
  await bo.getByRole("tab", { name: "Join with an invite" }).click();
  await bo.getByLabel("Invite link").fill(boLink);
  await signIn(bo, boEmail, false);
  await bo.getByLabel("Your name").fill("Bo");
  await bo.getByRole("button", { name: "Join workspace" }).click();
  await expect(bo.getByRole("heading", { name: "# general" })).toBeVisible();
  await send(bo, "#general", "hello from Bo");
  await expect(ann.getByTestId("message").filter({ hasText: "hello from Bo" })).toBeVisible();

  // Removing Bo (who stays online) changes the key; the locked copies follow.
  const relocked = Promise.all([
    ann.waitForResponse((r) => r.url().endsWith("/auth/relock") && (r.request().postData() ?? "").includes('"epoch":1')),
    ann.waitForResponse((r) => r.url().endsWith("/auth/starter") && !(r.request().postData() ?? "").includes('"old":[]'))
  ]);
  await ann.keyboard.press("Control+,");
  await ann.getByRole("tab", { name: "People" }).click();
  await ann.getByTestId("member").filter({ hasText: "Bo" }).getByRole("button", { name: "Remove…" }).click();
  await ann.getByRole("alertdialog", { name: "Remove person" }).getByRole("button", { name: "Remove" }).click();
  await ann.keyboard.press("Escape");
  await relocked; // by now Ann's computer has moved to the new key
  await expect(ann.getByLabel("Connected")).toBeVisible();
  await send(ann, "#general", "after the change");
  await ann.waitForTimeout(500);
  await offline(ann);

  const laptop = await person(browser);
  await signIn(laptop, annEmail);
  await laptop.getByLabel("Your name").fill("Ann");
  await laptop.getByRole("button", { name: "Join workspace" }).click();
  await laptop.getByLabel("Invite link or recovery code").fill("AAAA-AAAA-AAAA-AAAA-AAAA");
  await laptop.getByRole("button", { name: "Join", exact: true }).click();
  await expect(laptop.getByRole("alert")).toContainText("doesn't open Studio");
  await laptop.getByLabel("Invite link or recovery code").fill(code.toLowerCase().replace(/-/g, " "));
  await laptop.getByRole("button", { name: "Join", exact: true }).click();
  await expect(laptop.getByRole("heading", { name: "# general" })).toBeVisible();
  await expect(laptop.getByTestId("message").filter({ hasText: "after the change" })).toBeVisible();
  // It knows the code too now.
  await laptop.keyboard.press("Control+,");
  await expect(laptop.getByRole("group", { name: "Recovery code" })).toContainText("You have one.");
  await laptop.keyboard.press("Escape");
  await laptop.waitForTimeout(500);
  await offline(laptop);

  // Cy was invited before the change and joins after it, with everyone away.
  const cy = await person(browser);
  await cy.getByRole("tab", { name: "Join with an invite" }).click();
  await cy.getByLabel("Invite link").fill(cyLink);
  await signIn(cy, cyEmail, false);
  await cy.getByLabel("Your name").fill("Cy");
  await cy.getByRole("button", { name: "Join workspace" }).click();
  await expect(cy.getByTestId("message").filter({ hasText: "after the change" })).toBeVisible();
});

test("someone let in with a key that just changed gets the new one", async ({ browser }) => {
  const stamp = Date.now();
  const ann = await annStarts(browser, `eva${stamp}@studio.test`);
  const cyEmail = `cleo${stamp}@studio.test`;
  const link = await invite(ann, cyEmail);
  // The key changes, but Ann's computer can't tell the service and goes offline.
  await ann.context().route("**/auth/relock", (r) => r.abort());
  const tried = ann.waitForEvent("requestfailed", (r) => r.url().endsWith("/auth/relock"));
  await ann.keyboard.press("Control+,");
  await ann.getByRole("tab", { name: "People" }).click();
  await ann.getByRole("button", { name: "Reset invite link…" }).click();
  await ann.getByRole("alertdialog", { name: "Reset invite link" }).getByRole("button", { name: "Reset" }).click();
  await tried;
  const context = ann.context();
  await ann.close();

  const cy = await person(browser, { keepWelcome: true });
  await cy.getByRole("tab", { name: "Join with an invite" }).click();
  await cy.getByLabel("Invite link").fill(link);
  await signIn(cy, cyEmail, false);
  await cy.getByLabel("Your name").fill("Cleo");
  await cy.getByRole("button", { name: "Join workspace" }).click();
  // The link opened the old key, which leads nowhere now: Atrium notices and keeps asking.
  await expect(cy.getByText("seems to be online to let you in")).toBeVisible({ timeout: 15_000 });

  const back = await context.newPage();
  await back.goto("/");
  await expect(back.getByLabel("Connected")).toBeVisible();
  await expect(cy.getByRole("heading", { name: "# general" })).toBeVisible({ timeout: 30_000 });
  await send(back, "#general", "welcome, Cleo");
  await expect(cy.getByTestId("message").filter({ hasText: "welcome, Cleo" })).toBeVisible();
});

test("an invite link clicked in Atrium opens the join screen, filled in", async ({ browser }) => {
  const dan = await annStarts(browser, `dan${Date.now()}@studio.test`);
  const link = makeJoinLink({ id: "a".repeat(32), name: "Other team", relay: "ws://127.0.0.1:8797", email: "dan@other.test", secret: "s".repeat(22) });
  await send(dan, "#general", link);
  await dan.getByTestId("message").getByRole("link").first().click();
  await expect(dan.getByLabel("Invite link")).toHaveValue(link);
  await expect(dan.getByText("This invite to Other team is for dan@other.test.")).toBeVisible();
  await expect(dan.getByLabel("Email", { exact: true })).toHaveValue("dan@other.test");
  await dan.getByRole("button", { name: "Cancel" }).click();
  await expect(dan.getByRole("heading", { name: "# general" })).toBeVisible();
});
