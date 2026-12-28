import { randomUUID } from "node:crypto";
import { test, expect, type Page } from "@playwright/test";
import { login, logout } from "./shared-steps";

const PASSWORD = "rachelrox";
const SESSION_COOKIE = "__session";
const DAY_IN_SECONDS = 60 * 60 * 24;

// The database is shared with other runs and parallel tests, so every test uses
// its own passkey name and removes it again
let passkeyName: string;

test.beforeEach(async ({ page, context }) => {
  passkeyName = `E2E ${randomUUID()}`;
  await context.credentials.install();
  await page.goto("/");
});

test.afterEach(async ({ page, context }) => {
  await context.clearCookies();
  await page.goto("/passkeys");
  await waitForHydration(page);
  await login(page);
  await waitForHydration(page);

  if ((await passkeyRow(page).count()) > 0) {
    await removePasskey(page);
    await expect(passkeyRow(page)).toHaveCount(0);
  }
});

/** Clicks before hydration are lost, so wait until every island is interactive */
async function waitForHydration(page: Page) {
  await expect(page.locator("astro-island[ssr]")).toHaveCount(0);
}

function passkeyRow(page: Page) {
  return page.getByRole("row").filter({ hasText: passkeyName });
}

function lastUsedCell(page: Page) {
  return passkeyRow(page).getByRole("cell").nth(2);
}

async function goToPasskeys(page: Page) {
  await page.getByRole("link", { name: "Passkeys" }).click();
  await expect(
    page.getByRole("heading", { name: "Passkeys", exact: true })
  ).toBeVisible();
  await waitForHydration(page);
}

async function submitNewPasskey(
  page: Page,
  name = passkeyName,
  password = PASSWORD
) {
  const form = page.getByRole("form", { name: "Add a passkey" });
  await form.getByLabel("Passkey name").fill(name);
  await form.getByLabel("Password").fill(password);
  await form.getByRole("button", { name: "Add passkey" }).click();
}

async function addPasskey(page: Page) {
  const reloaded = page.waitForEvent("load");
  await submitNewPasskey(page);
  await reloaded;
  await expect(passkeyRow(page)).toBeVisible();
  await waitForHydration(page);
}

async function submitRemoval(page: Page, password = PASSWORD) {
  await page
    .getByRole("button", { name: `Remove passkey ${passkeyName}` })
    .click();
  await page.getByLabel(`Password to remove ${passkeyName}`).fill(password);
  await page
    .getByRole("button", { name: `Confirm removing passkey ${passkeyName}` })
    .click();
}

async function removePasskey(page: Page) {
  const reloaded = page.waitForEvent("load");
  await submitRemoval(page);
  await reloaded;
  await waitForHydration(page);
}

/** Logs in with the password, adds a passkey and logs out again */
async function registerPasskeyAndLogout(page: Page) {
  await login(page);
  await goToPasskeys(page);
  await addPasskey(page);
  await logout(page);
}

async function signInWithPasskey(page: Page, { remember = false } = {}) {
  await waitForHydration(page);
  if (remember) {
    await page.getByLabel("Remember me").check();
  }
  await page.getByRole("button", { name: "Sign in with Passkey" }).click();
}

async function expectLoggedIn(page: Page, path: string) {
  await expect(page).toHaveURL(path);
  await expect(page.getByRole("button", { name: "Logout" })).toBeVisible();
  await waitForHydration(page);
}

async function sessionCookie(page: Page) {
  const cookies = await page.context().cookies();
  return cookies.find((cookie) => cookie.name === SESSION_COOKIE);
}

test("adds a passkey", async ({ page, context }) => {
  await login(page);
  await goToPasskeys(page);

  await addPasskey(page);

  await expect(lastUsedCell(page)).toHaveText("Never");
  await expect(context.credentials.get({ rpId: "localhost" })).resolves.toEqual(
    [expect.objectContaining({ rpId: "localhost" })]
  );
});

test("does not add a passkey with a wrong password", async ({
  page,
  context,
}) => {
  await login(page);
  await goToPasskeys(page);

  await submitNewPasskey(page, passkeyName, "not-the-password");

  await expect(page.getByRole("alert")).toHaveText("Incorrect password");
  await expect(context.credentials.get()).resolves.toEqual([]);
  await page.reload();
  await expect(passkeyRow(page)).toHaveCount(0);
});

test("does not add a second passkey on the same authenticator", async ({
  page,
  context,
}) => {
  await login(page);
  await goToPasskeys(page);
  await addPasskey(page);
  const secondName = `${passkeyName} second`;

  await submitNewPasskey(page, secondName);

  await expect(page.getByRole("alert")).toHaveText(
    "This device already has a passkey for your account."
  );
  await expect(context.credentials.get()).resolves.toHaveLength(1);
  await page.reload();
  await expect(passkeyRow(page)).toHaveCount(1);
  await expect(page.getByText(secondName)).toHaveCount(0);
});

test("logs in with a passkey for the browser session", async ({ page }) => {
  await registerPasskeyAndLogout(page);
  await page.goto("/login");

  await signInWithPasskey(page);

  await expectLoggedIn(page, "/charts");
  expect((await sessionCookie(page))?.expires).toBe(-1);
});

test("logs in with a passkey and remembers the user", async ({ page }) => {
  await registerPasskeyAndLogout(page);
  await page.goto("/login");
  const before = Date.now() / 1000;

  await signInWithPasskey(page, { remember: true });

  await expectLoggedIn(page, "/charts");
  const after = Date.now() / 1000;
  const expires = (await sessionCookie(page))?.expires;
  // iron-session lets the cookie expire 60 seconds before the 7 day session
  expect(expires).toBeGreaterThan(before + 7 * DAY_IN_SECONDS - 120);
  expect(expires).toBeLessThan(after + 7 * DAY_IN_SECONDS);
});

test("redirects to the requested page after a passkey login and shows the last use", async ({
  page,
}) => {
  await registerPasskeyAndLogout(page);
  await page.goto("/passkeys");
  await expect(page).toHaveURL("/login?redirectTo=%2Fpasskeys");
  const today = () =>
    page.evaluate(() =>
      new Date().toLocaleDateString("de-CH", { timeZone: "UTC" })
    );
  const dateBefore = await today();

  await signInWithPasskey(page);

  await expectLoggedIn(page, "/passkeys");
  // Two values in case the test runs over midnight
  expect([dateBefore, await today()]).toContain(
    await lastUsedCell(page).innerText()
  );
});

test("keeps a passkey when the removal is cancelled", async ({ page }) => {
  await login(page);
  await goToPasskeys(page);
  await addPasskey(page);

  await page
    .getByRole("button", { name: `Remove passkey ${passkeyName}` })
    .click();
  await page
    .getByRole("button", { name: `Cancel removing passkey ${passkeyName}` })
    .click();

  await expect(
    page.getByLabel(`Password to remove ${passkeyName}`)
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: `Remove passkey ${passkeyName}` })
  ).toBeVisible();
  await page.reload();
  await expect(passkeyRow(page)).toBeVisible();
});

test("does not remove a passkey with a wrong password", async ({ page }) => {
  await login(page);
  await goToPasskeys(page);
  await addPasskey(page);

  await submitRemoval(page, "not-the-password");

  await expect(page.getByRole("alert")).toHaveText("Incorrect password");
  await page.reload();
  await expect(passkeyRow(page)).toBeVisible();
});

test("removes a passkey, which can then no longer be used to log in", async ({
  page,
  context,
}) => {
  await login(page);
  await goToPasskeys(page);
  await addPasskey(page);

  await removePasskey(page);
  await expect(passkeyRow(page)).toHaveCount(0);
  await logout(page);
  await page.goto("/login");
  // The authenticator still offers it, so the server has to reject it
  await expect(context.credentials.get()).resolves.toHaveLength(1);
  await signInWithPasskey(page);

  await expect(page.getByRole("alert")).toHaveText("Passkey sign-in failed");
  await expect(page).toHaveURL("/login");
  await page.goto("/passkeys");
  await expect(page).toHaveURL("/login?redirectTo=%2Fpasskeys");
});
