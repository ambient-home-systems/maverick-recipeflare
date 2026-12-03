import { expect, type Page, test } from "@playwright/test";
import { emptyLibrary } from "./helpers";

/**
 * Video imports from end to end, with the scripted fetcher and the scripted
 * model (`FETCHER_MODE` and `AI_MODE` are `stand-in` on the end-to-end
 * server). The fetcher answers from the link alone: a post's text holds the
 * recipe, a link with "said" in it has its recipe only spoken, and one with
 * "refused" in it is turned away. Every link is invented. What a real platform
 * and a real model make of a video is seen on staging.
 */

/** Saves the review on screen, adding the foods it names when asked. */
async function save(page: Page) {
  await page.getByRole("button", { name: "Save recipe" }).click();
  const foods = page.getByRole("dialog", { name: /Add \d+ foods?\?/ });
  if (await foods.isVisible().catch(() => false)) {
    await foods.getByRole("button", { name: /^Add/ }).click();
  }
}

test("a TikTok link pasted on Add is written up from its post text and saved", async ({
  page,
  request,
}) => {
  await emptyLibrary(request);

  await page.goto("/add");
  await page
    .getByLabel("Recipe page address")
    .fill("https://www.tiktok.com/@standin_cook/video/7400000000000000101");
  await page.getByRole("button", { name: "Import", exact: true }).click();

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("list", { name: "Imports" })).toContainText("TikTok");
  await page.getByRole("button", { name: "Review" }).click({ timeout: 30_000 });

  await expect(page.getByLabel("Title")).toHaveValue("Stand-in toast");
  await expect(page.getByText(/Written up by AI from a TikTok video/)).toBeVisible();
  await expect(page.getByRole("button", { name: /^Edit 2 slices bread/ })).toBeVisible();

  await save(page);
  await expect(page).toHaveURL(/\/recipes\/stand-in-toast$/);
  await expect(page.getByText("Toast the bread until golden.")).toBeVisible();
  // The words it was written from go with it (decision 7 of the Phase 3 plan).
  await expect(page.getByRole("link", { name: /From the video\.txt/ })).toBeVisible();
  await page.goto("/");
  await expect(page.getByRole("list", { name: "Imports" })).toHaveCount(0);
});

test("a video shared from another app, its recipe only said, is listened to, marked and saved", async ({
  page,
  request,
}) => {
  await emptyLibrary(request);

  const shared = "Breakfast! https://www.youtube.com/shorts/SaidToast01";
  await page.goto(`/add/shared?text=${encodeURIComponent(shared)}`);
  await expect(page.getByRole("heading", { name: "A YouTube video" })).toBeVisible();
  await page.getByRole("button", { name: "Import", exact: true }).click();

  // It goes through every stage: the post, the download, listening, the screen, the write-up.
  await expect(page).toHaveURL(/\/$/);
  await page.getByRole("button", { name: "Review" }).click({ timeout: 45_000 });

  await expect(page.getByLabel("Title")).toHaveValue("Toast for one");
  await expect(page.getByText(/what was said in it/)).toBeVisible();
  // Lines only heard are marked for checking.
  await expect(page.getByText(/Heard in the video, not written anywhere/).first()).toBeVisible();
  await page.getByRole("radio", { name: "Original" }).check({ force: true });
  const original = page.getByRole("complementary", { name: "Original" });
  await expect(original.getByRole("heading", { name: "Said in the video" })).toBeVisible();
  await expect(original).toContainText("You need 2 slices bread and 1 tbsp butter.");
  await expect(original.getByRole("heading", { name: "Words on screen" })).toBeVisible();
  await page.getByRole("radio", { name: "Recipe" }).check({ force: true });

  await save(page);
  await expect(page).toHaveURL(/\/recipes\/toast-for-one$/);
  await expect(page.getByText("Spread the butter on it.")).toBeVisible();
  await expect(page.getByRole("link", { name: /From the video\.txt/ })).toBeVisible();
});

test("a video the platform turns away is kept as a link", async ({ page, request }) => {
  await emptyLibrary(request);

  await page.goto("/add");
  await page.getByLabel("Recipe page address").fill("https://www.instagram.com/reel/RefusedReel1/");
  await page.getByRole("button", { name: "Import", exact: true }).click();

  await page.getByRole("button", { name: "Review" }).click({ timeout: 30_000 });
  await expect(page.getByText(/turned the app away/)).toBeVisible();
  await save(page);
  await expect(page).toHaveURL(/\/recipes\//);
  await expect(page.getByRole("link", { name: /From the video\.txt/ })).toHaveCount(0);
});
