import { expect, test } from "@playwright/test";
import { emptyLibrary, makeMilkCake } from "./helpers";

/**
 * A recipe on paper: one column, no controls, at the scale and in the measures
 * on screen and saying so, and ink on white in either theme. Chromium prints it
 * here; Safari is checked by hand.
 */
for (const theme of ["light", "dark"] as const) {
  test(`a recipe prints as ink on white, doubled and in metric, ${theme}`, async ({
    page,
    request,
  }) => {
    await emptyLibrary(request);
    const recipe = await makeMilkCake(request);
    await page.addInitScript((choice) => {
      window.localStorage.setItem("recipeflare:theme", choice);
    }, theme);

    await page.goto(`/recipes/${recipe.slug}?scale=2&units=metric`);
    await expect(page.getByRole("heading", { level: 1, name: "Milk Cake" })).toBeVisible();
    await expect(page.getByText("In metric measures.")).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await expect(page.getByRole("button", { name: "Print" })).toBeVisible();

    await page.emulateMedia({ media: "print" });

    // No controls, and none of the app around the recipe.
    await expect(page.locator("button:visible, input:visible, select:visible")).toHaveCount(0);
    await expect(page.locator("nav:visible, header:visible")).toHaveCount(0);
    // The household's own marks are not printed.
    await expect(page.getByRole("radiogroup", { name: "Your rating" })).toBeHidden();

    // It says how it is shown, and shows it so.
    await expect(page.getByText("Doubled.")).toBeVisible();
    await expect(page.getByText("In metric measures.")).toBeVisible();
    const ingredients = page.getByRole("region", { name: "Ingredients" });
    await expect(ingredients).toContainText("945 ml milk");
    await expect(ingredients).toContainText("6 eggs");
    await expect(page.getByText("Heat the oven to 350°F (180 °C).")).toBeVisible();

    // One column: the steps start under the ingredients.
    const ingredientsBox = await ingredients.boundingBox();
    const stepsBox = await page.getByRole("region", { name: "Steps" }).boundingBox();
    expect(stepsBox?.y).toBeGreaterThanOrEqual(
      (ingredientsBox?.y ?? 0) + (ingredientsBox?.height ?? 0) - 1,
    );

    // Ink on white, whatever the theme on screen.
    const colors = await page.evaluate(() => {
      const card = document.querySelector("main section") as HTMLElement;
      return {
        page: getComputedStyle(document.documentElement).backgroundColor,
        card: getComputedStyle(card).backgroundColor,
        ink: getComputedStyle(document.body).color,
      };
    });
    expect(colors).toEqual({
      page: "rgb(255, 255, 255)",
      card: "rgb(255, 255, 255)",
      ink: "rgb(20, 38, 63)",
    });

    // And it prints.
    const pdf = await page.pdf({ format: "Letter" });
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
  });
}
