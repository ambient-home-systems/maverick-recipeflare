import { expect, test } from "@playwright/test";
import { appInstalled } from "./helpers";

/**
 * Signing in again, once the app is kept on the device. The sign-in itself is
 * Cloudflare Access's and cannot be run here. What can be shown is the part
 * the app got wrong: which page loads its service worker answers. Signing in
 * ends with a page load of an address of Cloudflare's on this site, and that
 * page load is what gives the browser its session. Answered with the app from
 * the device, it never reached Cloudflare, and nobody whose session had run
 * out could sign in again.
 */
test("page loads on the way to and from the sign-in page are left to the network", async ({
  page,
}) => {
  await page.goto("/");
  await appInstalled(page);

  // The app's own addresses are answered from the device.
  const add = await page.goto("/add");
  expect(add?.fromServiceWorker()).toBe(true);
  await expect(page.getByRole("heading", { level: 1, name: "Add a recipe" })).toBeVisible();

  // Where the sign-in page sends the browser back to is Cloudflare's.
  const back = await page.goto("/cdn-cgi/access/authorized?nonce=none");
  expect(back?.fromServiceWorker()).toBe(false);

  // Where "Sign in again" leads is the server's, which sends a signed-in browser on to the app.
  const again = await page.goto("/api/v1/auth/refresh?return=%2Fadd");
  expect(again?.request().redirectedFrom()?.response()).toBeDefined();
  await expect(page).toHaveURL(/\/add$/);
});
