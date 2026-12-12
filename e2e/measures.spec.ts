import { expect, test } from "@playwright/test";
import { appInstalled, emptyLibrary, listOnDevice, makeMilkCake, onDevice } from "./helpers";

/**
 * A recipe shown in other measures on real data: the units the household
 * starts with know how much one of them is, so a recipe written in cups and
 * tablespoons can be read in milliliters, with an oven's other scale beside
 * it. The choice is in the address, nothing saved changes, and it works with
 * no connection.
 */
test("a recipe in metric measures, in cook mode and with no connection", async ({
  page,
  context,
  request,
}) => {
  await emptyLibrary(request);
  const recipe = await makeMilkCake(request);

  await page.goto(`/recipes/${recipe.slug}`);
  await expect(page.getByRole("heading", { level: 1, name: "Milk Cake" })).toBeVisible();
  const ingredients = page.getByRole("region", { name: "Ingredients" });
  await expect(ingredients).toContainText("2 cups milk");

  await page.getByRole("group", { name: "Measures" }).getByText("Metric").click();
  await expect(page).toHaveURL(/units=metric/);
  await expect(ingredients).toContainText("475 ml milk");
  await expect(ingredients).toContainText("2 cups");
  await expect(ingredients).toContainText("30 ml butter");
  await expect(ingredients).toContainText("3 eggs");
  await expect(page.getByText("Heat the oven to 350°F (180\u00a0°C).")).toBeVisible();

  // Cook mode opens in the same measures.
  await page.getByRole("button", { name: "Cook" }).click();
  await expect(page).toHaveURL(/\/cook\?units=metric/);
  await expect(page.getByText("Heat the oven to 350°F (180\u00a0°C).")).toBeVisible();

  // Nothing saved changed: the recipe is as it was made.
  const kept = await (await request.get(`/api/v1/recipes/${recipe.slug}`)).json();
  expect(kept.version).toBe(recipe.version);
  expect(kept.ingredientSections[0].items[0].quantity).toBe(2);

  // With no connection, the household's units come from the device too.
  await page.goto(`/recipes/${recipe.slug}`);
  await appInstalled(page);
  await onDevice(page, recipe.slug);
  await listOnDevice(page, "units");
  await context.setOffline(true);
  await page.goto(`/recipes/${recipe.slug}?units=metric`);
  await expect(page.getByRole("region", { name: "Ingredients" })).toContainText("475 ml milk");
  await context.setOffline(false);
});
