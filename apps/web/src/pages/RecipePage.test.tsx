import type { Asset, MadeIt, RecipeComment } from "@recipeflare/schema";
import { fixtureOrganizers, fixtureRecipes, fixtureUnits } from "@recipeflare/schema/fixtures";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderAt } from "../test-utils";
import { localDay } from "./recipe/household";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

const bySlug = (slug: string) => {
  const found = fixtureRecipes.find((recipe) => recipe.slug === slug);
  if (!found) {
    throw new Error(`no fixture recipe "${slug}"`);
  }
  return found;
};
const LENTIL = bySlug("lemony-red-lentil-soup");
const TOAST = bySlug("cinnamon-toast");
const CHICKEN = bySlug("roast-chicken-with-lemon-and-thyme");

const refusal = (status: number, code: string) =>
  Response.json({ error: { code, message: code } }, { status });

type Answer = Response | Error | (() => Response);

/**
 * The API as the page sees it. `recipe` answers a read of one recipe and
 * `remove` a delete; both can be changed between requests.
 */
function stubApi(
  recipe: Answer,
  remove: Answer = () => new Response(null, { status: 204 }),
  mine: Answer = refusal(500, "unexpected"),
) {
  const state = { recipe, remove, mine };
  const give = (answer: Answer) => {
    if (answer instanceof Error) {
      throw answer;
    }
    return typeof answer === "function" ? answer() : answer.clone();
  };
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), "http://localhost");
    if (url.pathname.endsWith("/organizers")) {
      return Response.json({
        items: fixtureOrganizers.map((entry) => ({ ...entry, recipeCount: 1 })),
      });
    }
    if (url.pathname.endsWith("/foods")) {
      return Response.json({ items: [] });
    }
    if (url.pathname.endsWith("/units")) {
      return Response.json({ items: fixtureUnits.map((entry) => ({ ...entry, recipeCount: 1 })) });
    }
    if (url.pathname.endsWith("/recipes")) {
      return Response.json({ items: [], page: 1, perPage: 30, total: 0, libraryTotal: 0 });
    }
    if (url.pathname.endsWith("/mine")) {
      return give(state.mine);
    }
    return give(init?.method === "DELETE" ? state.remove : state.recipe);
  });
  vi.stubGlobal("fetch", fetchMock);
  const bodies = (path: string) =>
    fetchMock.mock.calls
      .filter(([input]) => new URL(String(input), "http://localhost").pathname.endsWith(path))
      .map(([, init]) => JSON.parse(String(init?.body)));
  const requests = (method: string) =>
    fetchMock.mock.calls
      .filter(([, init]) => (init?.method ?? "GET") === method)
      .map(([input]) => new URL(String(input), "http://localhost").pathname);
  return { state, requests, bodies };
}

const ingredients = () => within(screen.getByRole("region", { name: "Ingredients" }));
const lines = () =>
  ingredients()
    .getAllByRole("listitem")
    .map((item) => item.textContent);

describe("a recipe on the household's own data", () => {
  it("fetches the recipe the address names and shows it", async () => {
    const api = stubApi(Response.json(LENTIL));
    await renderAt(`/recipes/${LENTIL.slug}`);

    expect(await screen.findByRole("heading", { level: 1, name: LENTIL.title })).toBeTruthy();
    expect(api.requests("GET")).toContain(`/api/v1/recipes/${LENTIL.slug}`);
    expect(lines()).toContain("2 tbsp olive oil");
    expect(lines()).toContain("6 cups water or vegetable stock");
  });

  it("stands the recipe behind its category's divider, which leads back to the list at that category", async () => {
    stubApi(Response.json(LENTIL));
    await renderAt(`/recipes/${LENTIL.slug}`);
    await screen.findByRole("heading", { level: 1, name: LENTIL.title });

    const category = LENTIL.categories[0];
    const back = within(screen.getByRole("navigation", { name: "Filed under" }));
    expect(back.getByRole("link", { name: "All recipes" }).getAttribute("href")).toBe("/");
    expect(back.getByRole("link", { name: category?.name }).getAttribute("href")).toBe(
      `/?category=${category?.slug}`,
    );
  });

  it("scales the amounts it read and leaves a line kept as written alone, saying so", async () => {
    stubApi(Response.json(LENTIL));
    const { router } = await renderAt(`/recipes/${LENTIL.slug}`);
    await screen.findByRole("heading", { level: 1, name: LENTIL.title });
    expect(ingredients().queryByText("not doubled")).toBeNull();

    fireEvent.click(screen.getByRole("radio", { name: "Double" }));

    await waitFor(() => expect(lines()).toContain("4 tbsp olive oil"));
    // The scale is in the address, so a reload keeps it.
    expect(router.state.location.search).toEqual({ scale: 2 });
    // The line as written still says 6 cups, and is marked.
    expect(lines()).toContain("6 cups water or vegetable stocknot doubled");
    expect(ingredients().getAllByText("not doubled")).toHaveLength(3);
  });

  it("opens already scaled when the address says so", async () => {
    stubApi(Response.json(LENTIL));
    await renderAt(`/recipes/${LENTIL.slug}?scale=0.5`);
    await screen.findByRole("heading", { level: 1, name: LENTIL.title });

    expect((screen.getByRole("radio", { name: "Half" }) as HTMLInputElement).checked).toBe(true);
    expect(lines()).toContain("1 tbsp olive oil");
  });

  it("shows a recipe that is only a title", async () => {
    stubApi(Response.json(TOAST));
    await renderAt(`/recipes/${TOAST.slug}`);

    expect(await screen.findByRole("heading", { name: "Only a title so far" })).toBeTruthy();
  });

  it("offers Edit, which opens the editor on this recipe", async () => {
    stubApi(Response.json(LENTIL));
    const { router } = await renderAt(`/recipes/${LENTIL.slug}`);
    await screen.findByRole("heading", { level: 1, name: LENTIL.title });

    fireEvent.click(screen.getByRole("button", { name: "Edit" }));

    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/recipes/${LENTIL.slug}/edit`),
    );
  });

  it("offers Cook, which opens cook mode at the scale the recipe was showing", async () => {
    stubApi(Response.json(LENTIL));
    const { router } = await renderAt(`/recipes/${LENTIL.slug}?scale=2`);
    await screen.findByRole("heading", { level: 1, name: LENTIL.title });

    fireEvent.click(screen.getByRole("button", { name: "Cook" }));

    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/recipes/${LENTIL.slug}/cook`),
    );
    expect(router.state.location.search).toEqual({ scale: 2 });
    expect(await screen.findByRole("checkbox", { name: "4 tbsp olive oil" })).toBeTruthy();
  });

  it("does not offer Cook for a recipe that is only a title", async () => {
    stubApi(Response.json(TOAST));
    await renderAt(`/recipes/${TOAST.slug}`);
    await screen.findByRole("heading", { name: "Only a title so far" });

    expect(screen.queryByRole("button", { name: "Cook" })).toBeNull();
    expect(screen.getByRole("button", { name: "Edit" })).toBeTruthy();
  });
});

describe("a recipe in other measures", () => {
  const units = () => within(screen.getByRole("group", { name: "Measures" }));
  const step = (start: string) =>
    screen.getAllByRole("listitem").find((item) => item.textContent?.includes(start));

  it("converts the amounts it can, puts the choice in the address, and gives an oven's other scale", async () => {
    const api = stubApi(Response.json(CHICKEN));
    const { router } = await renderAt(`/recipes/${CHICKEN.slug}`);
    await screen.findByRole("heading", { level: 1, name: CHICKEN.title });

    fireEvent.click(await units().findByRole("radio", { name: "Metric" }));

    await waitFor(() => expect(router.state.location.search).toEqual({ units: "metric" }));
    // About 30 ml, with the recipe's own 2 tbsp beside it.
    expect(lines()).toContain("≈\u00a0about 30 ml olive oilwritten as 2 tbsp");
    expect(lines()).toContain("≈\u00a0about 355 ml chicken stockwritten as 1½ cups");
    // A clove is a clove in every system.
    expect(lines()).toContain("6 cloves garlic, smashed");
    expect(screen.getByRole("status").textContent).toContain("In metric measures.");
    expect(step("Heat the oven")?.textContent).toContain("425°F (220\u00a0°C)");
    // Nothing is sent: a conversion is only how the recipe is shown.
    expect(api.requests("PUT")).toEqual([]);
    expect(api.requests("POST")).toEqual([]);
  });

  it("opens in other measures when the address says so, scaled as well", async () => {
    stubApi(Response.json(CHICKEN));
    await renderAt(`/recipes/${CHICKEN.slug}?scale=2&units=metric`);
    await screen.findByRole("heading", { level: 1, name: CHICKEN.title });

    await waitFor(() => expect(lines()).toContain("≈\u00a0about 60 ml olive oilwritten as 4 tbsp"));
    expect((units().getByRole("radio", { name: "Metric" }) as HTMLInputElement).checked).toBe(true);
  });

  it("goes back to the recipe as written, which leaves nothing in the address", async () => {
    stubApi(Response.json(CHICKEN));
    const { router } = await renderAt(`/recipes/${CHICKEN.slug}?units=metric`);
    await screen.findByRole("heading", { level: 1, name: CHICKEN.title });

    fireEvent.click(await units().findByRole("radio", { name: "As written" }));

    await waitFor(() => expect(router.state.location.search).toEqual({}));
    expect(lines()).toContain("2 tbsp olive oil");
    expect(screen.queryByRole("status")).toBeNull();
    expect(step("Heat the oven")?.textContent).not.toContain("°C");
  });

  it("takes the measures to cook mode", async () => {
    stubApi(Response.json(CHICKEN));
    const { router } = await renderAt(`/recipes/${CHICKEN.slug}?units=metric`);
    await screen.findByRole("heading", { level: 1, name: CHICKEN.title });

    fireEvent.click(screen.getByRole("button", { name: "Cook" }));

    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/recipes/${CHICKEN.slug}/cook`),
    );
    expect(router.state.location.search).toEqual({ units: "metric" });
  });

  it("offers no switch for a recipe with nothing to convert", async () => {
    const [chicken] = CHICKEN.ingredientSections;
    const [roast] = CHICKEN.stepSections;
    if (!chicken || !roast) {
      throw new Error("the fixture has changed");
    }
    stubApi(
      Response.json({
        ...CHICKEN,
        ingredientSections: [{ ...chicken, items: chicken.items.slice(0, 4) }],
        stepSections: [{ ...roast, steps: roast.steps.slice(1, 2) }],
      }),
    );
    await renderAt(`/recipes/${CHICKEN.slug}`);
    await screen.findByRole("heading", { level: 1, name: CHICKEN.title });
    await waitFor(() => expect(lines()).toContain("6 cloves garlic, smashed"));

    expect(screen.queryByRole("group", { name: "Measures" })).toBeNull();
  });
});

describe("printing a recipe", () => {
  it("offers Print, which opens the browser's own print", async () => {
    const print = vi.fn();
    vi.stubGlobal("print", print);
    stubApi(Response.json(CHICKEN));
    await renderAt(`/recipes/${CHICKEN.slug}?scale=2&units=metric`);
    await screen.findByRole("heading", { level: 1, name: CHICKEN.title });

    fireEvent.click(screen.getByRole("button", { name: "Print" }));

    expect(print).toHaveBeenCalledTimes(1);
  });

  it("offers Print with no connection, since the page is already here", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    stubApi(Response.json(CHICKEN));
    await renderAt(`/recipes/${CHICKEN.slug}`);
    await screen.findByRole("heading", { level: 1, name: CHICKEN.title });
    // Edit waits for a connection; Print does not.
    expect((screen.getByRole("button", { name: "Edit" }) as HTMLButtonElement).disabled).toBe(true);

    expect((screen.getByRole("button", { name: "Print" }) as HTMLButtonElement).disabled).toBe(
      false,
    );
  });

  it("does not offer Print for a recipe that is only a title", async () => {
    stubApi(Response.json(TOAST));
    await renderAt(`/recipes/${TOAST.slug}`);
    await screen.findByRole("heading", { name: "Only a title so far" });

    expect(screen.queryByRole("button", { name: "Print" })).toBeNull();
  });

  it("leaves the household's own marks, timeline and comments off the paper", async () => {
    stubApi(Response.json(CHICKEN));
    await renderAt(`/recipes/${CHICKEN.slug}`);
    await screen.findByRole("heading", { level: 1, name: CHICKEN.title });

    // What the print stylesheet hides is marked; the printed PDF is checked end to end.
    for (const hidden of [
      screen.getByRole("navigation", { name: "Filed under" }),
      screen.getByRole("button", { name: "Print" }).parentElement,
      screen.getByRole("group", { name: "Scale the ingredients" }).parentElement,
    ]) {
      expect(hidden?.className).toContain("print:hidden");
    }
  });
});

describe("deleting a recipe", () => {
  it("asks first, names the recipe, and deletes nothing if the cook keeps it", async () => {
    const api = stubApi(Response.json(LENTIL));
    const { router } = await renderAt(`/recipes/${LENTIL.slug}`);
    await screen.findByRole("heading", { level: 1, name: LENTIL.title });

    fireEvent.click(screen.getByRole("button", { name: "Delete recipe" }));
    const sheet = within(screen.getByRole("dialog", { name: "Delete this recipe?" }));
    expect(sheet.getByText(LENTIL.title)).toBeTruthy();
    expect(sheet.getByText(/This cannot be undone/)).toBeTruthy();

    fireEvent.click(sheet.getByRole("button", { name: "Keep it" }));

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(api.requests("DELETE")).toEqual([]);
    expect(router.state.location.pathname).toBe(`/recipes/${LENTIL.slug}`);
  });

  it("deletes on the second press and goes back to the list", async () => {
    const api = stubApi(Response.json(LENTIL));
    const { router } = await renderAt(`/recipes/${LENTIL.slug}`);
    await screen.findByRole("heading", { level: 1, name: LENTIL.title });

    fireEvent.click(screen.getByRole("button", { name: "Delete recipe" }));
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Delete recipe" }),
    );

    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    expect(api.requests("DELETE")).toEqual([`/api/v1/recipes/${LENTIL.id}`]);
  });

  it("says so when the delete does not go through, and leaves the recipe on screen", async () => {
    const api = stubApi(Response.json(LENTIL), refusal(500, "internal_error"));
    const { router } = await renderAt(`/recipes/${LENTIL.slug}`);
    await screen.findByRole("heading", { level: 1, name: LENTIL.title });

    fireEvent.click(screen.getByRole("button", { name: "Delete recipe" }));
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Delete recipe" }),
    );

    expect((await screen.findByRole("alert")).textContent).toContain("could not be deleted");
    expect(router.state.location.pathname).toBe(`/recipes/${LENTIL.slug}`);
    expect(screen.getByRole("heading", { level: 1, name: LENTIL.title })).toBeTruthy();
    expect(api.requests("DELETE")).toHaveLength(1);
  });
});

describe("when there is no recipe to show", () => {
  it("says so when the address leads to no recipe, and leads back to the list", async () => {
    stubApi(refusal(404, "not_found"));
    await renderAt("/recipes/no-such-recipe");

    expect(await screen.findByRole("heading", { name: "This recipe is not here" })).toBeTruthy();
    expect(
      within(screen.getByRole("main"))
        .getAllByRole("link", { name: "All recipes" })
        .map((link) => link.getAttribute("href")),
    ).toContain("/");
  });

  it("says so when the recipe could not be loaded, and loads it when asked to try again", async () => {
    const api = stubApi(refusal(500, "internal_error"));
    await renderAt(`/recipes/${LENTIL.slug}`);

    expect((await screen.findByRole("alert")).textContent).toContain("could not be loaded");

    api.state.recipe = Response.json(LENTIL);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByRole("heading", { level: 1, name: LENTIL.title })).toBeTruthy();
  });

  it("offers to sign in again when the session has run out, back to this recipe", async () => {
    // With the session gone, every request is answered with the redirect to the sign-in page.
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ type: "opaqueredirect", status: 0, ok: false }) as unknown as Response),
    );
    await renderAt(`/recipes/${LENTIL.slug}?scale=2`);

    expect(await screen.findByRole("heading", { name: "Sign in to see this recipe" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Sign in again" }).getAttribute("href")).toBe(
      `/api/v1/auth/refresh?return=${encodeURIComponent(`/recipes/${LENTIL.slug}?scale=2`)}`,
    );
  });

  it("shows lines in outline while the recipe loads", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>(() => {})),
    );
    await renderAt(`/recipes/${LENTIL.slug}`);

    expect(screen.getByText("Loading the recipe")).toBeTruthy();
  });
});

describe("getting to a recipe", () => {
  it("is one press from its row on the list", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(String(input), "http://localhost");
        if (url.pathname.endsWith("/recipes")) {
          return Response.json({
            items: [
              {
                id: LENTIL.id,
                slug: LENTIL.slug,
                title: LENTIL.title,
                description: "",
                sourceName: null,
                servings: null,
                prepTimeSeconds: null,
                cookTimeSeconds: null,
                totalTimeSeconds: null,
                cover: null,
                categories: [],
                tags: [],
                mine: { favorite: false, rating: null },
                ratings: { average: null, count: 0 },
                lastMade: null,
                createdAt: LENTIL.createdAt,
                updatedAt: LENTIL.updatedAt,
              },
            ],
            page: 1,
            perPage: 30,
            total: 1,
            libraryTotal: 1,
          });
        }
        return Response.json({ items: [] });
      }),
    );
    await renderAt("/");

    const row = await screen.findByRole("link", { name: new RegExp(LENTIL.title) });
    expect(row.getAttribute("href")).toBe(`/recipes/${LENTIL.slug}`);
  });
});

describe("the member's marks on the household's own data", () => {
  const marks = (mine: { favorite: boolean; rating: number | null }, average: number | null) =>
    Response.json({ mine, ratings: { average, count: average === null ? 0 : 1 } });

  it("sends the heart and keeps what the server answers, the household's line included", async () => {
    const api = stubApi(
      Response.json(LENTIL),
      undefined,
      marks({ favorite: true, rating: null }, null),
    );
    await renderAt(`/recipes/${LENTIL.slug}`);
    const heart = await screen.findByRole("button", { name: "Favorite" });
    expect(heart.getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(heart);

    await waitFor(() => expect(heart.getAttribute("aria-pressed")).toBe("true"));
    expect(api.requests("PUT")).toEqual([`/api/v1/recipes/${LENTIL.id}/mine`]);
    expect(api.bodies("/mine")).toEqual([{ favorite: true }]);
  });

  it("sends a rating, and shows the household's average the server answers", async () => {
    const api = stubApi(Response.json(LENTIL), undefined, marks({ favorite: false, rating: 4 }, 4));
    await renderAt(`/recipes/${LENTIL.slug}`);
    const stars = within(await screen.findByRole("radiogroup", { name: "Your rating" }));

    fireEvent.click(stars.getByRole("radio", { name: "4 stars" }));

    await waitFor(() =>
      expect(stars.getByRole("radio", { name: "4 stars" }).getAttribute("aria-checked")).toBe(
        "true",
      ),
    );
    expect(api.bodies("/mine")).toEqual([{ rating: 4 }]);
    expect((await screen.findByTestId("household-marks")).textContent).toContain("4 from 1 rating");
  });

  it("says a refusal in a band and leaves the heart as it was", async () => {
    stubApi(Response.json(LENTIL), undefined, () =>
      Response.json(
        { error: { code: "not_found", message: "There is no such recipe" } },
        { status: 404 },
      ),
    );
    await renderAt(`/recipes/${LENTIL.slug}`);
    const heart = await screen.findByRole("button", { name: "Favorite" });

    fireEvent.click(heart);

    expect(await screen.findByText(/There is no such recipe/)).toBeTruthy();
    expect(heart.getAttribute("aria-pressed")).toBe("false");
  });

  it("shows the marks from the device with no connection, and offers no change", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    stubApi(Response.json({ ...LENTIL, mine: { favorite: true, rating: 5 } }));
    await renderAt(`/recipes/${LENTIL.slug}`);

    const heart = await screen.findByRole("button", { name: "Favorite" });
    expect(heart.getAttribute("aria-pressed")).toBe("true");
    expect((heart as HTMLButtonElement).disabled).toBe(true);
    const stars = within(screen.getByRole("radiogroup", { name: "Your rating" }));
    expect(stars.getByRole("radio", { name: "5 stars" }).getAttribute("aria-checked")).toBe("true");
  });
});

describe("the timeline and comments on the household's own data", () => {
  const ME = { id: "0193b000-0000-7000-8000-00000000aa01", displayName: "Sam" };
  const ALEX = { id: "0193b000-0000-7000-8000-00000000aa02", displayName: "Alex" };
  const STAMP = "2026-12-01T18:00:00.000Z";

  /**
   * The household's API as a small server keeping its own lists, so that a
   * change is seen in what is fetched afterwards. `role` is the member's.
   */
  function stubHousehold(
    role: "owner" | "member",
    start: { made?: MadeIt[]; comments?: RecipeComment[] } = {},
  ) {
    const state = {
      made: [...(start.made ?? [])],
      comments: [...(start.comments ?? [])],
      recipe: { ...LENTIL },
    };
    let next = 0;
    const id = () => `0193b000-0000-7000-8000-0000000${String(++next).padStart(5, "0")}`;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), "http://localhost");
      const path = url.pathname.replace("/api/v1", "");
      const method = init?.method ?? "GET";
      const body = () => JSON.parse(String(init?.body));
      if (path === "/me") {
        return Response.json({ member: { ...ME, email: null, role } });
      }
      if (path === "/organizers") {
        return Response.json({
          items: fixtureOrganizers.map((entry) => ({ ...entry, recipeCount: 1 })),
        });
      }
      if (path === "/foods") {
        return Response.json({ items: [] });
      }
      if (path === "/recipes") {
        return Response.json({ items: [], page: 1, perPage: 30, total: 0, libraryTotal: 0 });
      }
      if (path === "/assets" && method === "POST") {
        const asset: Asset = {
          id: id(),
          role: "made",
          position: 0,
          contentType: "image/jpeg",
          sizeBytes: 1000,
          width: null,
          height: null,
          hasVariants: false,
          originalFilename: url.searchParams.get("filename"),
          createdAt: STAMP,
        };
        return Response.json(asset, { status: 201 });
      }
      if (path === `/recipes/${LENTIL.id}/made`) {
        if (method === "POST") {
          const input = body();
          const entry: MadeIt = {
            id: id(),
            recipeId: LENTIL.id,
            member: ME,
            madeOn: input.madeOn,
            note: input.note,
            photo: null,
            createdAt: STAMP,
            updatedAt: STAMP,
          };
          state.made.unshift(entry);
          state.recipe = { ...state.recipe, lastMade: input.madeOn };
          return Response.json(entry, { status: 201 });
        }
        return Response.json({ items: state.made });
      }
      if (path.startsWith("/made/")) {
        const target = path.slice("/made/".length);
        if (method === "DELETE") {
          state.made = state.made.filter((entry) => entry.id !== target);
          return new Response(null, { status: 204 });
        }
        const input = body();
        state.made = state.made.map((entry) =>
          entry.id === target ? { ...entry, madeOn: input.madeOn, note: input.note } : entry,
        );
        return Response.json(state.made.find((entry) => entry.id === target));
      }
      if (path === `/recipes/${LENTIL.id}/comments`) {
        if (method === "POST") {
          const comment: RecipeComment = {
            id: id(),
            recipeId: LENTIL.id,
            member: ME,
            text: body().text,
            createdAt: STAMP,
            updatedAt: STAMP,
          };
          state.comments.push(comment);
          return Response.json(comment, { status: 201 });
        }
        return Response.json({ items: state.comments });
      }
      if (path.startsWith("/comments/")) {
        const target = path.slice("/comments/".length);
        if (method === "DELETE") {
          state.comments = state.comments.filter((comment) => comment.id !== target);
          return new Response(null, { status: 204 });
        }
        state.comments = state.comments.map((comment) =>
          comment.id === target ? { ...comment, text: body().text } : comment,
        );
        return Response.json(state.comments.find((comment) => comment.id === target));
      }
      if (path === `/recipes/${LENTIL.slug}`) {
        return Response.json(state.recipe);
      }
      return refusal(500, "unexpected");
    });
    vi.stubGlobal("fetch", fetchMock);
    const sent = (method: string) =>
      fetchMock.mock.calls
        .filter(([, init]) => (init?.method ?? "GET") === method)
        .map(([input, init]) => {
          const url = new URL(String(input), "http://localhost");
          const body =
            typeof init?.body === "string" ? JSON.parse(init.body) : (init?.body ?? null);
          return { path: url.pathname.replace("/api/v1", "") + url.search, body };
        });
    return { state, sent };
  }

  const comments = () => within(screen.getByRole("region", { name: "Comments" }));
  const timeline = () => within(screen.getByRole("region", { name: "Made it" }));
  const comment = (who: { id: string; displayName: string }, text: string): RecipeComment => ({
    id: `0193b000-0000-7000-8000-0000001${who === ME ? "00001" : "00002"}`,
    recipeId: LENTIL.id,
    member: who,
    text,
    createdAt: STAMP,
    updatedAt: STAMP,
  });

  it("posts a comment, then changes and deletes the member's own", async () => {
    const api = stubHousehold("member");
    await renderAt(`/recipes/${LENTIL.slug}`);
    expect(await screen.findByText(/No comments yet/)).toBeTruthy();

    fireEvent.change(comments().getByLabelText("Add a comment"), {
      target: { value: "Less lemon next time." },
    });
    fireEvent.click(comments().getByRole("button", { name: "Post comment" }));
    expect(await comments().findByText("Less lemon next time.")).toBeTruthy();
    expect(api.sent("POST")).toEqual([
      { path: `/recipes/${LENTIL.id}/comments`, body: { text: "Less lemon next time." } },
    ]);

    fireEvent.click(comments().getByRole("button", { name: "Change your comment" }));
    const sheet = within(await screen.findByRole("dialog", { name: "Change your comment" }));
    fireEvent.change(sheet.getByLabelText("Comment"), { target: { value: "Half the lemon." } });
    fireEvent.click(sheet.getByRole("button", { name: "Save" }));
    expect(await comments().findByText("Half the lemon.")).toBeTruthy();
    expect(api.sent("PUT")).toEqual([
      { path: `/comments/${api.state.comments[0]?.id}`, body: { text: "Half the lemon." } },
    ]);

    fireEvent.click(comments().getByRole("button", { name: "Change your comment" }));
    const again = within(await screen.findByRole("dialog", { name: "Change your comment" }));
    fireEvent.click(again.getByRole("button", { name: "Delete" }));
    const confirm = within(await screen.findByRole("dialog", { name: "Delete this comment?" }));
    fireEvent.click(confirm.getByRole("button", { name: "Delete comment" }));
    expect(await screen.findByText(/No comments yet/)).toBeTruthy();
    expect(api.sent("DELETE")).toHaveLength(1);
  });

  it("offers a member nothing on another member's comment", async () => {
    stubHousehold("member", { comments: [comment(ALEX, "Doubled it for the freezer.")] });
    await renderAt(`/recipes/${LENTIL.slug}`);

    await screen.findByRole("region", { name: "Comments" });
    expect(await comments().findByText("Doubled it for the freezer.")).toBeTruthy();
    expect(comments().queryByRole("button", { name: /Change|Delete/ })).toBeNull();
  });

  it("lets the owner delete another member's comment", async () => {
    const api = stubHousehold("owner", {
      comments: [comment(ALEX, "Doubled it for the freezer.")],
    });
    await renderAt(`/recipes/${LENTIL.slug}`);

    await screen.findByRole("region", { name: "Comments" });
    fireEvent.click(await comments().findByRole("button", { name: "Delete Alex’s comment" }));
    const confirm = within(await screen.findByRole("dialog", { name: "Delete this comment?" }));
    fireEvent.click(confirm.getByRole("button", { name: "Delete comment" }));

    expect(await screen.findByText(/No comments yet/)).toBeTruthy();
    expect(api.sent("DELETE").map((call) => call.path)).toEqual([
      `/comments/${comment(ALEX, "").id}`,
    ]);
  });

  it("adds today's entry with a photo, sending the photo first, and shows the recipe as made", async () => {
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:dish");
    const api = stubHousehold("member");
    await renderAt(`/recipes/${LENTIL.slug}`);
    expect(await screen.findByText(/Nobody has marked it as made yet/)).toBeTruthy();

    fireEvent.click(timeline().getByRole("button", { name: "I made this" }));
    const sheet = within(await screen.findByRole("dialog", { name: "I made this" }));
    expect((sheet.getByLabelText("Day") as HTMLInputElement).value).toBe(localDay());
    fireEvent.change(sheet.getByLabelText(/Note/), { target: { value: "With spinach." } });
    const file = new File(["dish"], "dish.jpg", { type: "image/jpeg" });
    const picker = document.querySelector<HTMLInputElement>('input[type="file"]');
    if (!picker) {
      throw new Error("no photo input");
    }
    fireEvent.change(picker, { target: { files: [file] } });
    fireEvent.click(sheet.getByRole("button", { name: "Save" }));

    expect(await timeline().findByText("With spinach.")).toBeTruthy();
    const posts = api.sent("POST");
    expect(posts.map((call) => call.path)).toEqual([
      "/assets?role=made&filename=dish.jpg",
      `/recipes/${LENTIL.id}/made`,
    ]);
    expect(posts[1]?.body).toEqual({
      madeOn: localDay(),
      note: "With spinach.",
      photoId: expect.any(String),
    });
    await waitFor(() => expect(screen.getByText(/Last made today/i)).toBeTruthy());
  });

  it("adds nothing when the sheet is closed unsaved", async () => {
    const api = stubHousehold("member");
    await renderAt(`/recipes/${LENTIL.slug}`);

    await screen.findByRole("region", { name: "Made it" });
    fireEvent.click(await timeline().findByRole("button", { name: "I made this" }));
    const sheet = within(await screen.findByRole("dialog", { name: "I made this" }));
    fireEvent.click(sheet.getByRole("button", { name: "Cancel" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(api.sent("POST")).toEqual([]);
  });

  it("changes the member's own entry and lets the owner delete another's", async () => {
    const entry = (who: typeof ME, note: string, n: number): MadeIt => ({
      id: `0193b000-0000-7000-8000-0000002${String(n).padStart(5, "0")}`,
      recipeId: LENTIL.id,
      member: who,
      madeOn: "2026-11-20",
      note,
      photo: null,
      createdAt: STAMP,
      updatedAt: STAMP,
    });
    const api = stubHousehold("owner", {
      made: [entry(ME, "Too salty.", 1), entry(ALEX, "For the neighbors.", 2)],
    });
    await renderAt(`/recipes/${LENTIL.slug}`);

    await screen.findByRole("region", { name: "Made it" });
    fireEvent.click(await timeline().findByRole("button", { name: "Change the entry for Nov 20" }));
    const sheet = within(await screen.findByRole("dialog", { name: "Change this entry" }));
    fireEvent.change(sheet.getByLabelText(/Note/), { target: { value: "Just right." } });
    fireEvent.click(sheet.getByRole("button", { name: "Save" }));
    expect(await timeline().findByText("Just right.")).toBeTruthy();
    expect(api.sent("PUT")).toEqual([
      {
        path: `/made/${entry(ME, "", 1).id}`,
        body: { madeOn: "2026-11-20", note: "Just right.", photoId: null },
      },
    ]);

    fireEvent.click(timeline().getByRole("button", { name: "Delete Alex’s entry for Nov 20" }));
    const confirm = within(await screen.findByRole("dialog", { name: "Delete this entry?" }));
    fireEvent.click(confirm.getByRole("button", { name: "Delete entry" }));
    await waitFor(() => expect(timeline().queryByText("For the neighbors.")).toBeNull());
    expect(api.sent("DELETE").map((call) => call.path)).toEqual([`/made/${entry(ALEX, "", 2).id}`]);
  });
});
