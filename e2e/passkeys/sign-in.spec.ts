import { type Browser, expect, type Page, test } from "@playwright/test";
import { gradientPng, makeRecipe, onDevice, slugsOnDevice } from "../helpers";
import { blocking, SETUP_SECRET, withAuthenticator } from "./helpers";

/**
 * The app's own sign-in, from end to end (docs/sign-in-plan.md §8.3): a server that
 * signs people in with passkeys alone, and Chromium's virtual authenticator making
 * and using real ones. One story, in order, on one empty install: the owner sets it
 * up, invites a second member, signs out and in again, and signs in again from the
 * band with a photographed card on the page.
 */

test.describe.configure({ mode: "serial" });

let owner: Page;
let ownerPasskeys: () => Promise<number>;
let inviteLink = "";

/** What the server says of whoever the page is signed in as. */
const whoAmI = (page: Page) =>
  page.evaluate(async () => {
    const response = await fetch("/api/v1/me");
    return response.ok ? (await response.json()).member.displayName : null;
  });

async function newPhone(browser: Browser) {
  const context = await browser.newContext({
    ...test.info().project.use,
  });
  const page = await context.newPage();
  return { page, passkeys: await withAuthenticator(page) };
}

test.beforeAll(async ({ browser }) => {
  ({ page: owner, passkeys: ownerPasskeys } = await newPhone(browser));
});

test.afterAll(async () => {
  await owner.context().close();
});

test("an empty install opens on Sign in, and is set up with the setup secret", async () => {
  await owner.goto("/");
  // Nobody is signed in and nothing is kept: Sign in is the page to show, and it leads to setup.
  await expect(owner).toHaveURL(/\/sign-in/);
  await expect(owner.getByRole("heading", { level: 1, name: "Set up Recipeflare" })).toBeVisible();
  expect(await blocking(owner)).toEqual([]);
  await owner.getByRole("button", { name: "Set it up" }).click();
  await expect(owner).toHaveURL(/\/setup$/);

  await owner.getByLabel("Setup secret").fill("not the secret at all, but long");
  await owner.getByLabel("Your name").fill("Sam");
  await owner.getByRole("button", { name: "Make a passkey" }).click();
  await expect(owner.getByText("That is not this install's setup secret.")).toBeVisible();
  expect(await blocking(owner)).toEqual([]);
  expect(await ownerPasskeys()).toBe(0);

  await owner.getByLabel("Setup secret").fill(SETUP_SECRET);
  await owner.getByRole("button", { name: "Make a passkey" }).click();
  await expect(owner).toHaveURL(/\/$/);
  await expect(owner.getByRole("heading", { level: 1, name: "Recipes" })).toBeVisible();
  expect(await ownerPasskeys()).toBe(1);
  expect(await whoAmI(owner)).toBe("Sam");
});

test("the owner invites a second member, who makes a passkey on their own phone", async ({
  browser,
}) => {
  await owner.goto("/manage");
  await owner.getByRole("link", { name: /Members/ }).click();
  await expect(owner).toHaveURL(/\/manage\/members$/);
  await expect(owner.getByRole("list", { name: "Members" })).toContainText("Sam");
  expect(await blocking(owner)).toEqual([]);

  await owner.getByRole("button", { name: "Invite someone" }).click();
  await owner.getByLabel("Their name (optional)").fill("Robin");
  await owner.getByRole("button", { name: "Make the invite" }).click();
  inviteLink = await owner.getByLabel("Invite link").inputValue();
  expect(inviteLink).toMatch(/\/invite#[^#]+$/);
  await owner.getByRole("button", { name: "Done" }).click();
  await expect(owner.getByRole("list", { name: "Open invites" })).toContainText("Robin");

  const robin = await newPhone(browser);
  await robin.page.goto(inviteLink);
  await expect(robin.page.getByRole("heading", { level: 1, name: "You’re invited" })).toBeVisible();
  await expect(robin.page.getByLabel("Your name")).toHaveValue("Robin");
  expect(await blocking(robin.page)).toEqual([]);
  await robin.page.getByRole("button", { name: "Make a passkey" }).click();
  await expect(robin.page).toHaveURL(/\/$/);
  expect(await robin.passkeys()).toBe(1);
  expect(await whoAmI(robin.page)).toBe("Robin");

  // The invite works once.
  await robin.page.goto("/");
  await robin.page.goto(inviteLink);
  await expect(
    robin.page.getByRole("heading", { level: 1, name: "This invite has ended" }),
  ).toBeVisible();
  await robin.page.context().close();

  await owner.reload();
  await expect(owner.getByRole("list", { name: "Members" })).toContainText("Robin");
  await expect(owner.getByRole("list", { name: "Open invites" })).toHaveCount(0);
});

test("signing out clears the device, and the passkey signs in again", async () => {
  // A recipe the device keeps a copy of, for reading offline.
  const { slug } = await makeRecipe(owner.request, "Plain Rice");
  await owner.goto("/");
  await onDevice(owner, slug);

  await owner.goto("/manage/sign-in");
  await expect(owner.getByRole("heading", { level: 1, name: "Your sign-in" })).toBeVisible();
  expect(await blocking(owner)).toEqual([]);

  await owner.getByRole("button", { name: "Sign out", exact: true }).click();
  await owner
    .getByRole("dialog", { name: "Sign out of this device?" })
    .getByRole("button", { name: "Sign out" })
    .click();
  await expect(owner).toHaveURL(/\/sign-in$/);
  await expect(owner.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  expect(await whoAmI(owner)).toBeNull();
  await expect.poll(() => slugsOnDevice(owner)).toEqual([]);
  expect(await blocking(owner)).toEqual([]);

  await owner.getByRole("button", { name: "Sign in with a passkey" }).click();
  await expect(owner).toHaveURL(/\/$/);
  expect(await whoAmI(owner)).toBe("Sam");
});

test("the band signs in again where the page is, and the pile of cards stays", async () => {
  await owner.goto("/add/photos");
  const [chooser] = await Promise.all([
    owner.waitForEvent("filechooser"),
    owner.getByRole("button", { name: "Photograph a card" }).click(),
  ]);
  await chooser.setFiles({
    name: "card.png",
    mimeType: "image/png",
    buffer: gradientPng(640, 480),
  });
  const pile = owner.getByRole("list", { name: "Cards" });
  await expect(pile.getByRole("button", { name: /^Change Card 1\b/ })).toBeVisible();

  // The session ends while the page is open: the next request finds it gone.
  await owner.context().clearCookies();
  await owner.getByRole("button", { name: "Import 1 card" }).click();
  const band = owner.getByRole("status").filter({ hasText: "You have been signed out" });
  await expect(band).toBeVisible();
  await expect(pile.getByRole("button", { name: /^Change Card 1\b/ })).toBeVisible();

  await band.getByRole("button", { name: "Sign in again" }).click();
  const sheet = owner.getByRole("dialog", { name: "Sign in again" });
  // Named by the device's copy where it has one; this page was loaded just after signing in.
  await expect(sheet).toContainText(/Use (Sam’s|your) passkey to carry on/);
  expect(await blocking(owner)).toEqual([]);
  await sheet.getByRole("button", { name: "Sign in with a passkey" }).click();
  await expect(band).toHaveCount(0);
  await expect(owner).toHaveURL(/\/add\/photos$/);

  // Nothing on the page was lost: the card is still there, and goes now.
  await owner.getByRole("button", { name: "Import 1 card" }).click();
  await expect(owner).toHaveURL(/\/$/, { timeout: 30_000 });
  const imports = await owner.evaluate(async () => (await fetch("/api/v1/imports")).json());
  expect(imports.items).toHaveLength(1);
});
