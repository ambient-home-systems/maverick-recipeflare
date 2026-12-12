import { expect, test } from "@playwright/test";
import { emptyLibrary, gradientPng, makeRecipe } from "./helpers";

/**
 * Comments and the made-it timeline on real data: a comment posted, changed
 * and deleted; the recipe marked as made with a photo from the recipe, and
 * again from cook mode's Done; and the list sorted by when it was last made.
 */
test("comments, and the times a recipe was made, from the recipe and from cook mode", async ({
  page,
  request,
}) => {
  await emptyLibrary(request);
  const beans = await makeRecipe(request, "Zesty Beans");
  const soup = await makeRecipe(request, "Alpha Soup");
  // Made weeks ago, through the API, so the sort has something to put after today's.
  const earlier = await request.post(`/api/v1/recipes/${soup.id}/made`, {
    headers: { "Sec-Fetch-Site": "same-origin" },
    data: { madeOn: "2026-11-01", note: "", photoId: null },
  });
  expect(earlier.status()).toBe(201);

  await page.goto(`/recipes/${beans.slug}`);
  const comments = page.getByRole("region", { name: "Comments" });
  await expect(comments).toContainText("No comments yet");

  // A comment, posted, changed and deleted by the member who wrote it.
  await comments.getByLabel("Add a comment").fill("Less lemon next time.");
  await comments.getByRole("button", { name: "Post comment" }).click();
  await expect(comments.getByText("Less lemon next time.")).toBeVisible();
  await comments.getByRole("button", { name: "Change your comment" }).click();
  const change = page.getByRole("dialog", { name: "Change your comment" });
  await change.getByLabel("Comment").fill("Half the lemon.");
  await change.getByRole("button", { name: "Save" }).click();
  await expect(comments.getByText("Half the lemon.")).toBeVisible();
  await comments.getByRole("button", { name: "Change your comment" }).click();
  await change.getByRole("button", { name: "Delete" }).click();
  await page
    .getByRole("dialog", { name: "Delete this comment?" })
    .getByRole("button", { name: "Delete comment" })
    .click();
  await expect(comments).toContainText("No comments yet");

  // "I made this" from the recipe, with a note and a photo of the dish.
  const timeline = page.getByRole("region", { name: "Made it" });
  await expect(timeline).toContainText("Nobody has marked it as made yet");
  await timeline.getByRole("button", { name: "I made this" }).click();
  const sheet = page.getByRole("dialog", { name: "I made this" });
  await sheet.getByLabel("Note").fill("With spinach.");
  await sheet.locator('input[type="file"]').setInputFiles({
    name: "dish.png",
    mimeType: "image/png",
    buffer: gradientPng(400, 300),
  });
  await expect(sheet.getByRole("img", { name: "The dish, for this entry" })).toBeVisible();
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toBeHidden();
  await expect(timeline.getByText("With spinach.")).toBeVisible();
  await expect(timeline.getByRole("img", { name: "The dish, Today" })).toBeVisible();
  await expect(page.getByTestId("household-marks")).toContainText("Last made today");

  // Again from cook mode: Done after the last step offers it, and Save adds the entry.
  await page.goto(`/recipes/${beans.slug}/cook`);
  for (const step of ["Soften the onions", "Add the tomatoes and simmer.", "Season and serve."]) {
    await page.getByText(step).click();
  }
  await expect(page.getByRole("checkbox", { name: /^Step \d+\./, checked: true })).toHaveCount(3);
  await page.getByRole("button", { name: "Done" }).last().click();
  const done = page.getByRole("dialog", { name: "I made this" });
  await done.getByLabel("Note").fill("For the neighbors.");
  await done.getByRole("button", { name: "Save and close" }).click();
  await expect(page).toHaveURL(new RegExp(`/recipes/${beans.slug}$`));
  await expect(timeline.getByRole("listitem")).toHaveCount(2);
  await expect(timeline.getByText("For the neighbors.")).toBeVisible();

  // The list sorted by when each was last made puts today's first, though it sorts after by title.
  await page.goto("/?sort=lastMade");
  const rows = page.getByRole("list", { name: "Recipes" }).getByRole("link");
  await expect(rows.first()).toContainText("Zesty Beans");
  await expect(rows.nth(1)).toContainText("Alpha Soup");
});
