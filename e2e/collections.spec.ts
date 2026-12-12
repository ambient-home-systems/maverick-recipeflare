import { expect, test } from "@playwright/test";
import { appInstalled, emptyLibrary, favoriteOnDevice, makeRecipe, onDevice } from "./helpers";

/**
 * The household's marks and cookbooks on real data: a favorite and a rating
 * set on a recipe, the list narrowed to them and saved as a cookbook, and
 * all of it shown from the device with no connection.
 */
test("a favorite, a rating and a cookbook, and all three with no connection", async ({
  page,
  context,
  request,
}) => {
  await emptyLibrary(request);
  const books = await (await request.get("/api/v1/cookbooks")).json();
  for (const book of books.items) {
    await request.delete(`/api/v1/cookbooks/${book.id}`, {
      headers: { "Sec-Fetch-Site": "same-origin" },
    });
  }
  const chili = await makeRecipe(request, "Quick Chili");
  await makeRecipe(request, "Slow Stew");

  // The heart and the stars, by the title.
  await page.goto(`/recipes/${chili.slug}`);
  const heart = page.getByRole("button", { name: "Favorite" });
  await expect(heart).toHaveAttribute("aria-pressed", "false");
  await heart.click();
  await expect(heart).toHaveAttribute("aria-pressed", "true");
  await page
    .getByRole("radiogroup", { name: "Your rating" })
    .getByRole("radio", { name: "4 stars" })
    .click();
  await expect(page.getByTestId("household-marks")).toContainText("4 from 1 rating");

  // The list, narrowed to the member's favorites, saved as a cookbook.
  await page.goto("/?favorites=1");
  const recipes = page.getByRole("list", { name: "Recipes" });
  await expect(recipes.getByRole("link", { name: /Quick Chili/ })).toBeVisible();
  await expect(recipes.getByRole("link", { name: /Slow Stew/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Save as a cookbook" }).click();
  const sheet = page.getByRole("dialog", { name: "Save as a cookbook" });
  await sheet.getByLabel("Name").fill("Loved");
  await sheet.getByRole("button", { name: "Save cookbook" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Loved" })).toBeVisible();
  await expect(page).toHaveURL(/book=loved/);

  // From the whole list, the cookbook opens the list at its search.
  await page.goto("/");
  await expect(recipes.getByRole("link", { name: /Slow Stew/ })).toBeVisible();
  await page
    .getByRole("navigation", { name: "Cookbooks" })
    .getByRole("link", { name: "Loved" })
    .click();
  await expect(page.getByRole("heading", { level: 1, name: "Loved" })).toBeVisible();
  await expect(recipes.getByRole("link", { name: /Slow Stew/ })).toHaveCount(0);

  // With no connection, the marks and the cookbook come from the device.
  await appInstalled(page);
  await onDevice(page, chili.slug);
  await favoriteOnDevice(page, chili.slug);
  await context.setOffline(true);
  await page.goto(`/recipes/${chili.slug}`);
  await expect(heart).toHaveAttribute("aria-pressed", "true");
  await expect(heart).toBeDisabled();
  await expect(
    page.getByRole("radiogroup", { name: "Your rating" }).getByRole("radio", { name: "4 stars" }),
  ).toHaveAttribute("aria-checked", "true");

  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Cookbooks" })
    .getByRole("link", { name: "Loved" })
    .click();
  await expect(page.getByRole("heading", { level: 1, name: "Loved" })).toBeVisible();
  await expect(recipes.getByRole("link", { name: /Quick Chili/ })).toBeVisible();
  await expect(recipes.getByRole("link", { name: /Slow Stew/ })).toHaveCount(0);
  await context.setOffline(false);
});
