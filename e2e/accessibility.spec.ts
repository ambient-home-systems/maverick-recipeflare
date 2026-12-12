import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { emptyLibrary, makeRecipe } from "./helpers";

/**
 * An automated accessibility check of the screens a cook uses. It catches
 * what a machine can: contrast, names, roles, labels. It does not replace
 * using the app with a screen reader.
 */

// A page taller than any screen here, so nothing is judged while it happens to sit half
// under the navigation bar or the action bar. An import's review is the longest: 2600 was
// not enough for it, and a row under the Save bar was reported as too small to press.
test.use({ viewport: { width: 412, height: 6000 } });

let slug = "";
/** A video import, read by the scripted fetcher and model from what was said, waiting for review. */
let videoImport = "";

test.beforeAll(async ({ request }) => {
  await emptyLibrary(request);
  slug = (await makeRecipe(request, "Tomato Stew", { attachment: "tomato-stew-card.pdf" })).slug;
  const started = await request.post("/api/v1/imports", {
    data: { kind: "url", url: "https://www.youtube.com/shorts/SaidSoup001" },
  });
  videoImport = (await started.json()).id;
  await expect
    .poll(async () => (await (await request.get(`/api/v1/imports/${videoImport}`)).json()).status, {
      timeout: 45_000,
    })
    .toBe("needs_review");
});

/** Findings that would stop someone using the screen. */
async function blocking(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  return results.violations
    .filter((violation) => violation.impact === "serious" || violation.impact === "critical")
    .map((violation) => ({
      rule: violation.id,
      help: violation.help,
      where: violation.nodes.map((node) => node.target.join(" ")).slice(0, 5),
    }));
}

const screens: { name: string; open: (page: Page) => Promise<void> }[] = [
  {
    name: "the recipe list",
    open: async (page) => {
      await page.goto("/");
      await expect(page.getByRole("link", { name: /Tomato Stew/ })).toBeVisible();
    },
  },
  {
    name: "a recipe",
    open: async (page) => {
      await page.goto(`/recipes/${slug}`);
      await expect(page.getByRole("heading", { level: 1, name: "Tomato Stew" })).toBeVisible();
    },
  },
  {
    name: "the editor",
    open: async (page) => {
      await page.goto(`/recipes/${slug}/edit`);
      await expect(page.getByLabel("Title")).toHaveValue("Tomato Stew");
    },
  },
  {
    name: "the editor, with a step open",
    open: async (page) => {
      await page.goto(`/recipes/${slug}/edit`);
      await page.getByRole("button", { name: /^Edit step 1:/ }).click();
      await expect(page.getByLabel("Time", { exact: true })).toHaveValue("10 min");
      await expect(page.getByRole("button", { name: "Choose ingredients" })).toBeVisible();
    },
  },
  {
    name: "cook mode",
    open: async (page) => {
      await page.goto(`/recipes/${slug}/cook`);
      // The first step shows its time and the line it uses under its words.
      await expect(page.getByText("Soften the onions for 10 minutes.")).toBeVisible();
      await expect(page.locator("[data-step-details]").first()).toContainText("2 onions, sliced");
    },
  },
  {
    name: "the Add page",
    open: async (page) => {
      await page.goto("/add");
      await expect(page.getByRole("heading", { level: 1, name: "Add a recipe" })).toBeVisible();
    },
  },
  {
    name: "a link shared from another app",
    open: async (page) => {
      await page.goto(
        `/add/shared?text=${encodeURIComponent("Look! https://kitchen.example.com/soup")}`,
      );
      await expect(page.getByRole("button", { name: "Import" })).toBeVisible();
    },
  },
  {
    name: "a shared link the household already has",
    open: async (page) => {
      await page.goto("/mock/shared?scene=recipe");
      await expect(page.getByText(/You already have a recipe/)).toBeVisible();
    },
  },
  {
    name: "a share with no link",
    open: async (page) => {
      await page.goto("/mock/shared?scene=nothing");
      await expect(page.getByText("There is no link in what was shared")).toBeVisible();
    },
  },
  {
    name: "photographing cards, before the first card",
    open: async (page) => {
      await page.goto("/add/photos");
      await expect(page.getByRole("button", { name: "Photograph a card" })).toBeVisible();
    },
  },
  {
    // Mid-sitting with a card open, as the mock draws it: the same screen, with photos to show.
    name: "photographing cards",
    open: async (page) => {
      await page.goto("/mock/capture");
      await page.getByRole("button", { name: /^Change Card 2\b/ }).click();
      await expect(page.getByRole("button", { name: "Swap sides" })).toBeVisible();
    },
  },
  {
    name: "the manage screens",
    open: async (page) => {
      await page.goto("/manage/units");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    },
  },
  {
    name: "the manage index",
    open: async (page) => {
      await page.goto("/manage");
      await expect(page.getByRole("link", { name: /Import report/ })).toBeVisible();
    },
  },
  // What importing with AI added or changed is checked as the mock draws it:
  // the same screens, in states a library of one typed recipe does not have.
  {
    name: "the list, with photographed cards coming in",
    open: async (page) => {
      await page.goto("/mock/list?scene=cards");
      await expect(page.getByRole("list", { name: "Imports" })).toBeVisible();
    },
  },
  {
    name: "reviewing an import a model wrote up",
    open: async (page) => {
      await page.goto("/mock/review?scene=pasted");
      await expect(page.getByText(/Written up by AI/)).toBeVisible();
    },
  },
  {
    name: "reviewing an import in another language",
    open: async (page) => {
      await page.goto("/mock/review?scene=foreign");
      await expect(page.getByRole("button", { name: "Translate into English" })).toBeVisible();
    },
  },
  {
    name: "reviewing a photographed card",
    open: async (page) => {
      await page.goto("/mock/review?scene=card");
      await expect(page.getByLabel("Title")).toBeVisible();
    },
  },
  {
    name: "typing in a card that could not be read",
    open: async (page) => {
      await page.goto("/mock/review?scene=hand");
      await expect(page.getByText(/Nothing was read from/)).toBeVisible();
    },
  },
  // A video's review and its rows in the list, as the mock draws them (T3.6).
  {
    name: "the list, with videos coming in",
    open: async (page) => {
      await page.goto("/mock/list?scene=videos");
      await expect(page.getByRole("list", { name: "Imports" })).toBeVisible();
    },
  },
  {
    name: "reviewing a video written up from what was said",
    open: async (page) => {
      await page.goto("/mock/review?scene=video-heard");
      await expect(page.getByText(/Written up by AI/)).toBeVisible();
    },
  },
  {
    name: "reviewing a video import, as the app made it",
    open: async (page) => {
      await page.goto(`/imports/${videoImport}/review`);
      await expect(page.getByText(/what was said in it/)).toBeVisible();
      await expect(page.getByText(/Heard in the video/).first()).toBeVisible();
    },
  },
  {
    name: "a video import's original, as the app made it",
    open: async (page) => {
      await page.goto(`/imports/${videoImport}/review`);
      await page.getByRole("radio", { name: "Original" }).check({ force: true });
      await expect(
        page
          .getByRole("complementary", { name: "Original" })
          .getByRole("heading", { name: "Said in the video" }),
      ).toBeVisible();
    },
  },
  {
    name: "reviewing a video kept as a link, that names its website",
    open: async (page) => {
      await page.goto("/mock/review?scene=video-site");
      await expect(page.getByRole("textbox", { name: "Website" })).toBeVisible();
    },
  },
  {
    name: "the editor, with a line the rules could not read",
    open: async (page) => {
      await page.goto("/recipes/new");
      await page.getByLabel("Add an ingredient").fill("Juice of 2 lemons");
      await page.getByLabel("Add an ingredient").press("Enter");
      await page.getByRole("button", { name: /^Edit Juice of 2 lemons/ }).click();
      await expect(page.getByRole("button", { name: "Read with AI" })).toBeVisible();
    },
  },
  {
    name: "the choice of AI models",
    open: async (page) => {
      await page.goto("/manage/ai-models");
      await expect(page.getByRole("radio", { name: /In use/ })).toBeChecked();
    },
  },
  {
    name: "the AI log",
    open: async (page) => {
      await page.goto("/mock/ai-log");
      await expect(page.getByRole("list", { name: "Latest that failed" })).toBeVisible();
    },
  },
  {
    name: "the import report",
    open: async (page) => {
      await page.goto("/mock/report");
      await expect(
        page.getByRole("button", { name: "Run again with Card Reader 1", exact: true }),
      ).toBeVisible();
      await expect(page.getByText("Reading it again")).toBeVisible();
    },
  },
  // Other measures, on a recipe with cups and an oven: the library here has none.
  {
    name: "a recipe in metric measures",
    open: async (page) => {
      await page.goto("/mock/recipe/roast-chicken-with-lemon-and-thyme?units=metric");
      await expect(page.getByText(/In metric measures/)).toBeVisible();
      await expect(page.getByText("written as", { exact: false }).first()).toBeAttached();
    },
  },
  {
    name: "cook mode in metric measures",
    open: async (page) => {
      await page.goto("/mock/cook/roast-chicken-with-lemon-and-thyme?units=metric");
      await expect(page.getByText(/220\u00a0°C/)).toBeVisible();
      // On a phone the switch and the band are in the ingredients sheet.
      await page.getByRole("button", { name: /^Ingredients/ }).click();
      await expect(page.getByRole("dialog").getByText(/In metric measures/)).toBeVisible();
    },
  },
  // Phase 5's collections, as the mock draws them until T5.3 and T5.4 connect them.
  {
    name: "a recipe's marks, timeline and comments",
    open: async (page) => {
      await page.goto("/mock/recipe/sunday-beef-and-bean-chili");
      await expect(page.getByRole("radiogroup", { name: "Your rating" })).toBeVisible();
      await expect(page.getByRole("list", { name: "Times it was made" })).toBeVisible();
    },
  },
  {
    name: "a recipe's marks, refused",
    open: async (page) => {
      await page.goto("/mock/recipe/sunday-beef-and-bean-chili?scene=refused");
      await page.getByRole("button", { name: "Favorite" }).click();
      await expect(page.getByText(/That could not be saved/)).toBeVisible();
    },
  },
  {
    name: "a recipe nobody has rated, made or commented on",
    open: async (page) => {
      await page.goto("/mock/recipe/cinnamon-toast");
      await expect(page.getByText(/Nobody has marked it as made yet/)).toBeVisible();
    },
  },
  {
    name: "the made-it sheet, changing an entry with a photo",
    open: async (page) => {
      await page.goto("/mock/recipe/sunday-beef-and-bean-chili");
      await page
        .getByRole("list", { name: "Times it was made" })
        .getByRole("button", { name: /Change/ })
        .first()
        .click();
      await expect(page.getByRole("button", { name: "Remove photo" })).toBeVisible();
    },
  },
  {
    name: "the list with cookbooks and favorites",
    open: async (page) => {
      await page.goto("/mock/list");
      await expect(page.getByRole("navigation", { name: "Cookbooks" })).toBeVisible();
    },
  },
  {
    name: "a cookbook that lost a tag",
    open: async (page) => {
      await page.goto("/mock/list?book=christmas&category=dessert");
      await expect(page.getByText(/“Holiday baking” was deleted/)).toBeVisible();
    },
  },
  {
    name: "the filters, with favorites and ratings",
    open: async (page) => {
      await page.goto("/mock/list?favorites=true");
      await page.getByRole("button", { name: /^Filters/ }).click();
      await expect(page.getByRole("button", { name: "Rated 4 and up" })).toBeVisible();
    },
  },
  {
    name: "saving a cookbook",
    open: async (page) => {
      await page.goto("/mock/list?tags=weeknight&minRating=4");
      await page.getByRole("button", { name: "Save as a cookbook" }).click();
      await expect(page.getByRole("dialog", { name: "Save as a cookbook" })).toBeVisible();
    },
  },
  {
    name: "cook mode's Done, offering I made this",
    open: async (page) => {
      await page.goto("/mock/cook/pancakes");
      // The mock screen loads on demand: wait for the steps before ticking them.
      await expect(page.getByRole("checkbox", { name: /^Step 1\b/ })).toBeAttached();
      for (const box of await page.getByRole("checkbox", { name: /^Step/ }).all()) {
        // The box is hidden inside its row, which takes the press.
        await box.check({ force: true });
      }
      await page.getByRole("button", { name: "Done" }).first().click();
      await expect(page.getByRole("button", { name: "Save and close" })).toBeVisible();
    },
  },
  // The sign-in screens (sign-in plan, T6.4), drawn as mocks until T6.5 connects them.
  {
    name: "sign in, after a refused passkey",
    open: async (page) => {
      await page.goto("/mock/sign-in?scene=refused");
      await page.getByRole("button", { name: "Sign in with a passkey" }).click();
      await expect(page.getByRole("alert")).toBeVisible();
    },
  },
  {
    name: "setup, with a wrong secret",
    open: async (page) => {
      await page.goto("/mock/setup?scene=wrong");
      await page.getByLabel("Setup secret").fill("not it");
      await page.getByLabel("Your name").fill("Sam");
      await page.getByRole("button", { name: "Make a passkey" }).click();
      await expect(page.getByText(/not the setup secret/)).toBeVisible();
    },
  },
  {
    name: "an invite",
    open: async (page) => {
      await page.goto("/mock/invite");
      await expect(page.getByRole("button", { name: "Make a passkey" })).toBeVisible();
    },
  },
  {
    name: "an invite used on an iPhone",
    open: async (page) => {
      await page.goto("/mock/invite?scene=iphone");
      await page.getByRole("button", { name: "Make a passkey" }).click();
      await expect(page.getByText(/open Recipeflare from your Home Screen/)).toBeVisible();
    },
  },
  {
    name: "your sign-in",
    open: async (page) => {
      await page.goto("/mock/your-sign-in");
      await expect(page.getByRole("list", { name: "Passkeys" })).toBeVisible();
    },
  },
  {
    name: "your sign-in, a token just made",
    open: async (page) => {
      await page.goto("/mock/your-sign-in");
      await page.getByRole("button", { name: "Make a token" }).click();
      await page.getByLabel("Which phone is it for?").fill("Alex's iPhone");
      await page.getByRole("button", { name: "Make the token" }).click();
      await expect(page.getByLabel("Authorization header")).toBeVisible();
    },
  },
  {
    name: "the band's sign-in sheet",
    open: async (page) => {
      await page.goto("/mock/your-sign-in?scene=signed-out");
      await page.getByRole("button", { name: "Sign in again" }).click();
      await expect(page.getByRole("dialog", { name: "Sign in again" })).toBeVisible();
    },
  },
  {
    name: "members",
    open: async (page) => {
      await page.goto("/mock/members");
      await expect(page.getByRole("list", { name: "Members" })).toBeVisible();
    },
  },
  {
    name: "members, a refused address",
    open: async (page) => {
      await page.goto("/mock/members?scene=refused");
      await page.getByRole("button", { name: /^Alex/ }).click();
      await page.getByRole("button", { name: "Save", exact: true }).click();
      await expect(page.getByText(/Another member has that address/)).toBeVisible();
    },
  },
  {
    name: "members, an invite's link",
    open: async (page) => {
      await page.goto("/mock/members");
      await page.getByRole("button", { name: "Invite someone" }).click();
      await page.getByRole("button", { name: "Make the invite" }).click();
      await expect(page.getByLabel("Invite link")).toBeVisible();
    },
  },
];

for (const theme of ["light", "dark"] as const) {
  for (const screen of screens) {
    test(`${screen.name} has no blocking accessibility findings, ${theme}`, async ({ page }) => {
      await page.addInitScript((chosen) => {
        localStorage.setItem("recipeflare:theme", chosen);
      }, theme);
      await screen.open(page);

      expect(await blocking(page)).toEqual([]);
    });
  }
}
