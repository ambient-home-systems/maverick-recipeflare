import { expect, test } from "@playwright/test";
import { emptyLibrary } from "./helpers";

// A page on an invented site, shared as an app shares a link: after words of its own.
const LINK = "https://kitchen.example.com/recipes/shared-soup";
const SHARED = `/add/shared?text=${encodeURIComponent(`Look at this soup! ${LINK}`)}`;

test("a shared link is imported only when Import is pressed, and says what the household has of it", async ({
  page,
  request,
}) => {
  await emptyLibrary(request);

  // Any site can open the shared page with any link. Opening it imports nothing.
  await page.goto(SHARED);
  await expect(page.getByRole("heading", { name: "A page on kitchen.example.com" })).toBeVisible();
  await expect(page.getByText(LINK)).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect((await (await request.get("/api/v1/imports")).json()).items).toEqual([]);

  // A recipe saved from the same page is named before anything is imported.
  const saved = await request.post("/api/v1/recipes", {
    headers: { "Sec-Fetch-Site": "same-origin" },
    data: { title: "Shared Soup", sourceUrl: LINK },
  });
  expect(saved.status()).toBe(201);
  await page.reload();
  await expect(page.getByText(/You already have a recipe from this page/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Shared Soup" })).toBeVisible();

  // Import makes the import, and the list shows it.
  await page.getByRole("button", { name: "Import" }).click();
  await expect(page).toHaveURL(/\/$/);
  const imports = (await (await request.get("/api/v1/imports")).json()).items;
  expect(imports).toHaveLength(1);
  expect(imports[0]).toMatchObject({ kind: "url", sourceUrl: LINK });
});
