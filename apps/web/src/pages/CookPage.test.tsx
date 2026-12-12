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
const CHICKEN = bySlug("roast-chicken-with-lemon-and-thyme");
const LENTIL = bySlug("lemony-red-lentil-soup");
const COOK = `/recipes/${CHICKEN.slug}/cook`;

const redirectedToSignIn = () =>
  ({ type: "opaqueredirect", status: 0, ok: false }) as unknown as Response;

type Answer = Response | Error | (() => Response);

/** The API as cook mode sees it: the recipe, and the organizers for its category's color. */
function stubApi(recipe: Answer) {
  const state = { recipe };
  const fetchMock = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
    const url = new URL(String(input), "http://localhost");
    if (url.pathname.endsWith("/organizers")) {
      return Response.json({
        items: fixtureOrganizers.map((entry) => ({ ...entry, recipeCount: 1 })),
      });
    }
    if (url.pathname.endsWith("/units")) {
      return Response.json({ items: fixtureUnits.map((entry) => ({ ...entry, recipeCount: 1 })) });
    }
    const answer = state.recipe;
    if (answer instanceof Error) {
      throw answer;
    }
    return typeof answer === "function" ? answer() : answer.clone();
  });
  vi.stubGlobal("fetch", fetchMock);
  return { state, fetchMock };
}

const progress = () => screen.getAllByRole("status")[0]?.textContent;
const step = (name: RegExp) => screen.getByRole("checkbox", { name }) as HTMLInputElement;
const cooking = () => screen.findByRole("heading", { level: 1, name: CHICKEN.title });

describe("cook mode on the household's own recipe", () => {
  it("fetches the recipe and fills the screen with it: no header, no navigation", async () => {
    const api = stubApi(Response.json(CHICKEN));
    await renderAt(COOK);

    expect(await cooking()).toBeTruthy();
    expect(screen.getByRole("button", { name: "Done" })).toBeTruthy();
    expect(screen.queryByRole("navigation", { name: "Main" })).toBeNull();
    expect(
      api.fetchMock.mock.calls.some(([input]) =>
        String(input).endsWith(`/api/v1/recipes/${CHICKEN.slug}`),
      ),
    ).toBe(true);
  });

  it("keeps ticks through a reload, on this device and not on the server", async () => {
    const api = stubApi(Response.json(CHICKEN));
    await renderAt(COOK);
    await cooking();

    fireEvent.click(step(/^Step 1\. Heat the oven/));
    expect(progress()).toBe("1 of 7 steps done");
    cleanup();

    await renderAt(COOK);
    await cooking();

    expect(progress()).toBe("1 of 7 steps done");
    expect(step(/^Step 1\. Heat the oven/).checked).toBe(true);
    // Nothing about cooking is sent anywhere: every request was a read.
    expect(api.fetchMock.mock.calls.every(([, init]) => (init?.method ?? "GET") === "GET")).toBe(
      true,
    );
  });

  it("starts at the scale the recipe was showing, and keeps it through a reload", async () => {
    stubApi(Response.json(LENTIL));
    await renderAt(`/recipes/${LENTIL.slug}/cook?scale=2`);

    expect(await screen.findByRole("checkbox", { name: "4 tbsp olive oil" })).toBeTruthy();
    cleanup();

    // The address no longer says so; the device remembers.
    await renderAt(`/recipes/${LENTIL.slug}/cook`);
    expect(await screen.findByRole("checkbox", { name: "4 tbsp olive oil" })).toBeTruthy();
  });

  it("keeps each recipe's ticks apart", async () => {
    stubApi(Response.json(CHICKEN));
    await renderAt(COOK);
    await cooking();
    fireEvent.click(step(/^Step 1\. Heat the oven/));
    cleanup();

    stubApi(Response.json(LENTIL));
    await renderAt(`/recipes/${LENTIL.slug}/cook`);
    await screen.findByRole("heading", { level: 1, name: LENTIL.title });

    expect(progress()).toMatch(/^0 of/);
  });

  it("clears the ticks and goes back to the recipe on Done", async () => {
    stubApi(Response.json(CHICKEN));
    const { router } = await renderAt(COOK);
    await cooking();
    fireEvent.click(step(/^Step 1\. Heat the oven/));

    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    // In the middle of a recipe it asks first, so a stray press does not lose the place.
    fireEvent.click(
      within(screen.getByRole("dialog", { name: "Finish cooking?" })).getByRole("button", {
        name: "Leave and clear ticks",
      }),
    );

    await waitFor(() => expect(router.state.location.pathname).toBe(`/recipes/${CHICKEN.slug}`));
    expect(
      Object.keys(window.localStorage)
        .filter((key) => key.includes(CHICKEN.id))
        .map((key) => `${key}=${window.localStorage.getItem(key)}`),
    ).toEqual([]);
  });

  it("carries the recipe's category color, from the household's own categories", async () => {
    stubApi(Response.json(CHICKEN));
    await renderAt(COOK);
    await cooking();

    const category = fixtureOrganizers.find((entry) => entry.id === CHICKEN.categories[0]?.id);
    await waitFor(() =>
      expect(document.querySelector(`.bg-stock-${category?.color}`)).toBeTruthy(),
    );
  });
});

describe("cook mode in other measures", () => {
  const column = () => within(screen.getByRole("complementary", { name: "Ingredients" }));

  it("switches the checklist and the steps together, and keeps the choice in the address", async () => {
    stubApi(Response.json(CHICKEN));
    const { router } = await renderAt(COOK);
    await cooking();

    const measures = await column().findByRole("group", { name: "Measures" });
    fireEvent.click(within(measures).getByRole("radio", { name: "Metric" }));

    await waitFor(() => expect(router.state.location.search).toEqual({ units: "metric" }));
    expect(column().getByRole("checkbox", { name: /about 30 ml olive oil/ })).toBeTruthy();
    expect(step(/^Step 1\. Heat the oven/).closest("label")?.textContent).toContain(
      "425°F (220\u00a0°C)",
    );
    // A step's own ingredients are written as the checklist writes them.
    expect(
      step(/^Step 2\. Stuff the cavity/)
        .closest("label")
        ?.querySelector("[data-step-details]")?.textContent,
    ).toContain("about 30 ml olive oil");
  });

  it("opens in the measures the address names", async () => {
    stubApi(Response.json(CHICKEN));
    await renderAt(`${COOK}?units=us`);
    await cooking();

    // The recipe is already in US measures: its lines stay as they are, and
    // an oven in °F is already in the scale chosen.
    await waitFor(() =>
      expect(column().getByRole("status").textContent).toContain("In US measures."),
    );
    expect(column().getByRole("checkbox", { name: "2 tbsp olive oil" })).toBeTruthy();
    expect(step(/^Step 1\. Heat the oven/).closest("label")?.textContent).not.toContain("°C");
  });
});

describe("cook mode when something is wrong", () => {
  it("carries on when the session runs out, and offers to sign in again", async () => {
    const api = stubApi(Response.json(CHICKEN));
    const { queryClient } = await renderAt(COOK);
    await cooking();

    api.state.recipe = redirectedToSignIn;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => redirectedToSignIn()),
    );
    await queryClient.invalidateQueries();

    expect(await screen.findByText(/You are signed out\. Cooking carries on/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sign in again" })).toBeTruthy();
    fireEvent.click(step(/^Step 1\. Heat the oven/));
    expect(progress()).toBe("1 of 7 steps done");
  });

  it("carries on offline, and says where the recipe is coming from", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    stubApi(Response.json(CHICKEN));
    await renderAt(COOK);
    await cooking();

    expect(screen.getByText(/You are offline\. Cooking carries on/)).toBeTruthy();
  });

  it("says so when the address leads to no recipe, with a way back to the list", async () => {
    stubApi(Response.json({ error: { code: "not_found", message: "Not found" } }, { status: 404 }));
    await renderAt("/recipes/no-such-recipe/cook");

    expect(await screen.findByRole("heading", { name: "This recipe is not here" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "All recipes" }).getAttribute("href")).toBe("/");
  });

  it("says so when the recipe could not be loaded, and loads it when asked to try again", async () => {
    const api = stubApi(
      Response.json({ error: { code: "internal_error", message: "No" } }, { status: 500 }),
    );
    await renderAt(COOK);
    expect(await screen.findByRole("heading", { name: "Could not load the recipe" })).toBeTruthy();

    api.state.recipe = Response.json(CHICKEN);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await cooking()).toBeTruthy();
  });

  it("offers the way back in when there is no session and no copy of the recipe", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => redirectedToSignIn()),
    );
    await renderAt(COOK);

    expect(
      await screen.findByRole("heading", { name: "Sign in to cook from this recipe" }),
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: "Sign in again" }).getAttribute("href")).toBe(
      `/api/v1/auth/refresh?return=${encodeURIComponent(COOK)}`,
    );
  });
});

describe("Done after the last step, on the household's own data", () => {
  /** Cook mode's API, with the timeline taking an entry. */
  function stubMade() {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), "http://localhost");
      const method = init?.method ?? "GET";
      if (url.pathname.endsWith("/organizers")) {
        return Response.json({ items: [] });
      }
      if (method === "POST" && url.pathname === `/api/v1/recipes/${LENTIL.id}/made`) {
        const input = JSON.parse(String(init?.body));
        return Response.json(
          {
            id: "0193b000-0000-7000-8000-000000300001",
            recipeId: LENTIL.id,
            member: { id: "0193b000-0000-7000-8000-000000300002", displayName: "Sam" },
            madeOn: input.madeOn,
            note: input.note,
            photo: null,
            createdAt: "2026-12-01T18:00:00.000Z",
            updatedAt: "2026-12-01T18:00:00.000Z",
          },
          { status: 201 },
        );
      }
      return Response.json(LENTIL);
    });
    vi.stubGlobal("fetch", fetchMock);
    const posts = () =>
      fetchMock.mock.calls
        .filter(([, init]) => init?.method === "POST")
        .map(([input, init]) => ({
          path: new URL(String(input), "http://localhost").pathname,
          body: JSON.parse(String(init?.body)),
        }));
    return { posts };
  }

  const cookEveryStep = async () => {
    await screen.findByRole("heading", { level: 1, name: LENTIL.title });
    for (const box of screen.getAllByRole("checkbox", { name: /^Step \d+\./ })) {
      fireEvent.click(box);
    }
    fireEvent.click(screen.getAllByRole("button", { name: "Done" }).at(-1) as HTMLElement);
    return within(await screen.findByRole("dialog", { name: "I made this" }));
  };

  it("offers to mark it as made, and Save adds today's entry and closes cook mode", async () => {
    const api = stubMade();
    const { router } = await renderAt(`/recipes/${LENTIL.slug}/cook`);
    const sheet = await cookEveryStep();

    fireEvent.change(sheet.getByLabelText(/Note/), { target: { value: "Doubled the cumin." } });
    fireEvent.click(sheet.getByRole("button", { name: "Save and close" }));

    await waitFor(() => expect(router.state.location.pathname).toBe(`/recipes/${LENTIL.slug}`));
    expect(api.posts()).toEqual([
      {
        path: `/api/v1/recipes/${LENTIL.id}/made`,
        body: { madeOn: localDay(), note: "Doubled the cumin.", photoId: null },
      },
    ]);
  });

  it("adds nothing when the cook just closes", async () => {
    const api = stubMade();
    const { router } = await renderAt(`/recipes/${LENTIL.slug}/cook`);
    const sheet = await cookEveryStep();

    fireEvent.click(sheet.getByRole("button", { name: "Just close" }));

    await waitFor(() => expect(router.state.location.pathname).toBe(`/recipes/${LENTIL.slug}`));
    expect(api.posts()).toEqual([]);
  });
});
