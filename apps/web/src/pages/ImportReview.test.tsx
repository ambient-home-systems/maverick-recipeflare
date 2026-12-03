import {
  type Asset,
  type ImportJob,
  newId,
  type Recipe,
  RecipeDraft,
  slugify,
} from "@recipeflare/schema";
import {
  fixtureCardImports,
  fixtureFoods,
  fixtureOrganizers,
  fixtureRecipes,
  fixtureUnits,
  importByHand,
  importFailed,
  importForeign,
  importNeedsReview,
  importPastedText,
  importRunning,
  importVideoBookmark,
  importVideoHeard,
  importVideoPost,
  pastedLemonBars,
  videoHeardText,
} from "@recipeflare/schema/fixtures";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { encodeSentPage } from "../api/sentPage";
import { renderAt } from "../test-utils";

afterEach(() => {
  cleanup();
});

const BASE: Recipe = (() => {
  const found = fixtureRecipes[0];
  if (!found) {
    throw new Error("there are no fixture recipes");
  }
  return found;
})();

type Call = { method: string; path: string; body: Record<string, unknown> | null };

/**
 * A stand-in for the API with imports in it: the lists the editor needs, the
 * imports waiting for a person, and recipes saved from them. Saving a recipe
 * with an import's ID completes that import, as the server does.
 */
function fakeApi(
  options: {
    jobs?: ImportJob[];
    duplicate?: { slug: string; title: string };
    assets?: Asset[];
    refuseStart?: boolean;
    refuseDiscard?: boolean;
    refuseTranslate?: boolean;
  } = {},
) {
  const jobs = new Map((options.jobs ?? [importNeedsReview]).map((job) => [job.id, job]));
  const recipes = new Map<string, Recipe>();
  const calls: Call[] = [];
  const files: { asset: Asset; text: string }[] = [];
  const refusal = (status: number, code: string) =>
    Response.json({ error: { code, message: code } }, { status });
  const list = (items: unknown[]) => Response.json({ items });

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), "http://localhost");
    const path = url.pathname.replace("/api/v1", "");
    const method = init?.method ?? "GET";
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : null;
    calls.push({ method, path, body });

    if (method === "GET") {
      switch (path) {
        case "/units":
          return list(fixtureUnits.map((unit) => ({ ...unit, recipeCount: 0 })));
        case "/foods":
          return list(fixtureFoods.map((food) => ({ ...food, recipeCount: 0 })));
        case "/organizers":
          return list(fixtureOrganizers.map((entry) => ({ ...entry, recipeCount: 0 })));
        case "/recipes":
          return Response.json({ items: [], page: 1, perPage: 30, total: 0, libraryTotal: 0 });
        case "/imports":
          return list([...jobs.values()].filter((job) => job.status !== "completed"));
      }
      if (path.startsWith("/imports/")) {
        const job = jobs.get(path.replace("/imports/", ""));
        return job
          ? Response.json({
              ...job,
              duplicate: options.duplicate ?? null,
              assets: options.assets ?? [],
            })
          : refusal(404, "not_found");
      }
      const slug = decodeURIComponent(path.replace("/recipes/", ""));
      const found = [...recipes.values()].find((recipe) => recipe.slug === slug);
      return found ? Response.json(found) : refusal(404, "not_found");
    }
    if (method === "POST" && path === "/imports") {
      if (options.refuseStart) {
        return refusal(500, "internal");
      }
      const job: ImportJob = {
        ...importRunning,
        id: newId(),
        status: "queued",
        stage: null,
        ...(body.kind === "text"
          ? { kind: "text" as const, sourceUrl: null }
          : { sourceUrl: String(body.url) }),
      };
      jobs.set(job.id, job);
      return Response.json(job, { status: 202 });
    }
    if (method === "POST" && path.endsWith("/translate")) {
      const job = jobs.get(path.replace("/imports/", "").replace("/translate", ""));
      if (options.refuseTranslate || !job) {
        return refusal(options.refuseTranslate ? 500 : 404, "internal");
      }
      // Back in line, at the stage that translates it; its draft is put away meanwhile.
      const waiting: ImportJob = { ...job, status: "queued", stage: "translate", result: null };
      jobs.set(job.id, waiting);
      return Response.json(waiting, { status: 202 });
    }
    if (method === "POST" && path.endsWith("/by-hand")) {
      const job = jobs.get(path.replace("/imports/", "").replace("/by-hand", ""));
      if (job?.status !== "failed" || job.kind === "url") {
        return refusal(404, "not_found");
      }
      // Handed over to be typed in: in review, with nothing read.
      const handed: ImportJob = {
        ...job,
        status: "needs_review",
        error: null,
        result: {
          draft: RecipeDraft.parse({}),
          issues: [],
          sourceText: null,
          readBy: "hand",
          namedSites: [],
          note: null,
        },
      };
      jobs.set(job.id, handed);
      return Response.json(handed);
    }
    if (method === "DELETE" && path.startsWith("/imports/")) {
      if (options.refuseDiscard) {
        return refusal(500, "internal");
      }
      return jobs.delete(path.replace("/imports/", ""))
        ? new Response(null, { status: 204 })
        : refusal(404, "not_found");
    }
    if (method === "POST" && path === "/recipes") {
      const recipe: Recipe = {
        ...BASE,
        id: newId(),
        title: String(body.title),
        slug: slugify(String(body.title)),
      };
      recipes.set(recipe.id, recipe);
      const job = typeof body.importJobId === "string" ? jobs.get(body.importJobId) : undefined;
      if (job) {
        jobs.set(job.id, { ...job, status: "completed", recipeId: recipe.id });
      }
      return Response.json(recipe, { status: 201 });
    }
    if (method === "POST" && path === "/assets") {
      // A file sent to be kept: it belongs to nothing until a save attaches it.
      const file = init?.body as File;
      const asset: Asset = {
        id: newId(),
        role: url.searchParams.get("role") === "attachment" ? "attachment" : "photo",
        position: 0,
        contentType: file.type,
        sizeBytes: file.size,
        width: null,
        height: null,
        hasVariants: false,
        originalFilename: url.searchParams.get("filename"),
        createdAt: "2026-12-02T18:00:00.000Z",
      };
      files.push({ asset, text: await file.text() });
      return Response.json(asset, { status: 201 });
    }
    if (method === "POST" && path === "/foods") {
      return Response.json(
        { ...fixtureFoods[0], id: newId(), name: body.name, recipeCount: 0 },
        { status: 201 },
      );
    }
    return refusal(404, "not_found");
  });
  vi.stubGlobal("fetch", fetchMock);

  const sent = (method: string, path?: string) =>
    calls.filter((call) => call.method === method && (path === undefined || call.path === path));
  return { calls, sent, jobs, recipes, files };
}

const REVIEW = `/imports/${importNeedsReview.id}/review`;
const sheet = (name: string | RegExp) => within(screen.getByRole("dialog", { name }));
const reviewOpen = async () => {
  await screen.findByRole("heading", { level: 1, name: "Review import" });
  return (await screen.findByLabelText("Title")) as HTMLInputElement;
};
const addStep = (text: string) => {
  const entry = screen.getByLabelText("Add a step");
  fireEvent.change(entry, { target: { value: text } });
  fireEvent.keyDown(entry, { key: "Enter" });
};

describe("starting an import from Add", () => {
  it("hands the link to the server and shows the import on the list", async () => {
    const api = fakeApi({ jobs: [] });
    const { router } = await renderAt("/add");

    fireEvent.change(await screen.findByLabelText("Recipe page address"), {
      target: { value: " https://recipes.example.com/plum-cake " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Import" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    expect(api.sent("POST", "/imports")[0]?.body).toEqual({
      kind: "url",
      url: "https://recipes.example.com/plum-cake",
    });
    const imports = await screen.findByRole("list", { name: "Imports" });
    expect(imports.textContent).toContain("recipes.example.com");
    expect(imports.textContent).toContain("Waiting to start");
  });

  it("does not ask the server about something that is not a link", async () => {
    const api = fakeApi({ jobs: [] });
    await renderAt("/add");

    fireEvent.change(await screen.findByLabelText("Recipe page address"), {
      target: { value: "plum cake" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Import" }));

    expect(await screen.findByText(/does not look like a web address/)).toBeTruthy();
    expect(api.sent("POST")).toEqual([]);
  });

  it("says so when the import could not be started, and keeps the link", async () => {
    fakeApi({ jobs: [], refuseStart: true });
    const { router } = await renderAt("/add");
    const box = (await screen.findByLabelText("Recipe page address")) as HTMLInputElement;

    fireEvent.change(box, { target: { value: "https://recipes.example.com/plum-cake" } });
    fireEvent.click(screen.getByRole("button", { name: "Import" }));

    expect(await screen.findByText("The import could not be started. Try again.")).toBeTruthy();
    expect(box.value).toBe("https://recipes.example.com/plum-cake");
    expect(router.state.location.pathname).toBe("/add");
  });
});

describe("starting an import from pasted text", () => {
  it("hands the text to the server and shows the import on the list, being written up", async () => {
    const api = fakeApi({ jobs: [] });
    const { router } = await renderAt("/add");

    fireEvent.change(await screen.findByLabelText("Recipe text"), {
      target: { value: `\n${pastedLemonBars}\n` },
    });
    fireEvent.click(screen.getByRole("button", { name: "Import text" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    expect(api.sent("POST", "/imports")[0]?.body).toEqual({ kind: "text", text: pastedLemonBars });
    const imports = await screen.findByRole("list", { name: "Imports" });
    expect(imports.textContent).toContain("Pasted text");
    expect(imports.textContent).toContain("Waiting to start");
  });

  it("does not ask the server when nothing was pasted", async () => {
    const api = fakeApi({ jobs: [] });
    await renderAt("/add");

    fireEvent.click(await screen.findByRole("button", { name: "Import text" }));

    expect(await screen.findByText("Paste a recipe's text first.")).toBeTruthy();
    expect(api.sent("POST")).toEqual([]);
  });

  it("does not send more text than can be read at once", async () => {
    const api = fakeApi({ jobs: [] });
    await renderAt("/add");

    fireEvent.change(await screen.findByLabelText("Recipe text"), {
      target: { value: "flour ".repeat(9000) },
    });
    fireEvent.click(screen.getByRole("button", { name: "Import text" }));

    expect(await screen.findByText(/more text than can be read at once/)).toBeTruthy();
    expect(api.sent("POST")).toEqual([]);
  });

  it("says so under the text, not under the link, when the import could not be started", async () => {
    fakeApi({ jobs: [], refuseStart: true });
    await renderAt("/add");
    const box = (await screen.findByLabelText("Recipe text")) as HTMLTextAreaElement;

    fireEvent.change(box, { target: { value: pastedLemonBars } });
    fireEvent.click(screen.getByRole("button", { name: "Import text" }));

    const problem = await screen.findByText("The import could not be started. Try again.");
    expect(box.getAttribute("aria-describedby")).toBe(problem.closest("[id]")?.id);
    expect(screen.getByLabelText("Recipe page address").getAttribute("aria-invalid")).toBeNull();
    expect(box.value).toBe(pastedLemonBars);
  });
});

describe("an import being written up from text", () => {
  it("says so on its row", async () => {
    fakeApi({
      jobs: [{ ...importRunning, kind: "text", sourceUrl: null, stage: null }],
    });
    await renderAt("/");

    const imports = await screen.findByRole("list", { name: "Imports" });
    expect(imports.textContent).toContain("Pasted text");
    expect(imports.textContent).toContain("Writing it up");
  });

  it("says why there was nothing to make a recipe from", async () => {
    fakeApi({
      jobs: [
        {
          ...importRunning,
          kind: "text",
          sourceUrl: null,
          stage: null,
          status: "failed",
          error: { code: "too_thin", message: "There was not enough there to make a recipe from." },
        },
      ],
    });
    await renderAt("/");

    const imports = await screen.findByRole("list", { name: "Imports" });
    expect(imports.textContent).toContain("There was not enough there to make a recipe from.");
    expect(within(imports).getByRole("button", { name: "Remove" })).toBeTruthy();
  });
});

describe("reviewing an import an AI model wrote up from pasted text", () => {
  const PASTED = `/imports/${importPastedText.id}/review`;

  it("says a model wrote it, and lists what the model was unsure of", async () => {
    fakeApi({ jobs: [importPastedText] });
    await renderAt(PASTED);

    expect((await reviewOpen()).value).toBe("Lemon Bars");
    expect(screen.getByText(/Written up by AI from/).textContent).toContain(
      "Written up by AI from pasted text. Check it against the original: it can misread.",
    );
    // Among whatever else there is to check, such as foods the household does not have.
    expect(screen.getByRole("heading", { name: /things to check$/ })).toBeTruthy();
    expect(
      screen.getByRole("button", {
        name: '1/2 tsp baking powder: Has a word that is not in the text: "powder".',
      }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", {
        name: "Step 4: The text does not say how long to bake the second time.",
      }),
    ).toBeTruthy();
  });

  it("marks the line and the step in doubt, and not the steps that are not", async () => {
    fakeApi({ jobs: [importPastedText] });
    await renderAt(PASTED);
    await reviewOpen();

    const marked = screen
      .getAllByText("check")
      .map((mark) => mark.closest("button")?.textContent ?? "")
      .filter((text) => text !== "");
    expect(marked.some((text) => text.includes("baking powder"))).toBe(true);
    expect(marked.filter((text) => text.includes("Edit step"))).toHaveLength(1);
    expect(marked.find((text) => text.includes("Edit step"))).toContain("Bake again until set.");
  });

  it("shows the text as it was pasted, to check the draft against", async () => {
    fakeApi({ jobs: [importPastedText] });
    await renderAt(PASTED);
    await reviewOpen();

    const original = screen.getByRole("complementary", { name: "Original" });
    expect(within(original).getByText("The text as you pasted it.")).toBeTruthy();
    // As pasted, misspelling and all.
    expect(original.querySelector("[data-original-text]")?.textContent).toBe(pastedLemonBars);
    // There is no page to open and no picture.
    expect(screen.queryByRole("link", { name: /Open the page/ })).toBeNull();
    expect(within(original).queryByRole("img")).toBeNull();
  });

  it("saves like any other import", async () => {
    const api = fakeApi({ jobs: [importPastedText] });
    const { router } = await renderAt(PASTED);
    await reviewOpen();

    fireEvent.click(screen.getByRole("button", { name: "Save recipe" }));
    const foods = await screen.findByRole("dialog", { name: /Add \d+ foods?\?/ });
    fireEvent.click(within(foods).getByRole("button", { name: /^Add/ }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/recipes/lemon-bars"));
    const saved = api.sent("POST", "/recipes")[0]?.body;
    expect(saved).toMatchObject({ title: "Lemon Bars", importJobId: importPastedText.id });
  });
});

describe("reviewing a draft that is not in English", () => {
  const FOREIGN = `/imports/${importForeign.id}/review`;
  const offer = () => screen.queryByRole("button", { name: "Translate into English" });

  it("offers to have it translated, and says what becomes of the words as written", async () => {
    fakeApi({ jobs: [importForeign] });
    await renderAt(FOREIGN);

    expect((await reviewOpen()).value).toBe("Kartoffelsuppe");
    expect(offer()).toBeTruthy();
    expect(screen.getByText(/does not look to be in English/).textContent).toContain(
      "The words as written are kept as a note on the recipe; anything changed here so far is not.",
    );
  });

  it("sends it to be translated only when asked, and shows it on the list being translated", async () => {
    const api = fakeApi({ jobs: [importForeign] });
    const { router } = await renderAt(FOREIGN);
    await reviewOpen();
    expect(api.sent("POST")).toEqual([]);

    fireEvent.click(offer() as HTMLElement);

    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    expect(api.sent("POST", `/imports/${importForeign.id}/translate`)).toHaveLength(1);
    const imports = await screen.findByRole("list", { name: "Imports" });
    expect(imports.textContent).toContain("Waiting to be translated");
  });

  it("says so on the list while it is being translated", async () => {
    fakeApi({ jobs: [{ ...importForeign, status: "running", stage: "translate", result: null }] });
    await renderAt("/");

    const imports = await screen.findByRole("list", { name: "Imports" });
    expect(imports.textContent).toContain("Translating it");
  });

  it("stays, and says so, when it could not be sent", async () => {
    fakeApi({ jobs: [importForeign], refuseTranslate: true });
    const { router } = await renderAt(FOREIGN);
    await reviewOpen();

    fireEvent.click(offer() as HTMLElement);

    expect(await screen.findByText(/It was not sent to be translated/)).toBeTruthy();
    expect(router.state.location.pathname).toBe(FOREIGN);
    expect((screen.getByLabelText("Title") as HTMLInputElement).value).toBe("Kartoffelsuppe");
  });

  it("does not offer it for a draft that is in English", async () => {
    fakeApi({ jobs: [importPastedText] });
    await renderAt(`/imports/${importPastedText.id}/review`);
    await reviewOpen();

    expect(offer()).toBeNull();
  });
});

describe("reviewing a photographed card", () => {
  const ready = fixtureCardImports.find((job) => job.status === "needs_review") as ImportJob;
  /** A second card of the same sitting, photographed after the first and ready too. */
  const later: ImportJob = {
    ...ready,
    id: "00000000-0000-7000-8000-0600000000c2",
    createdAt: "2026-11-23T10:30:25.000Z",
  };
  const side = (id: string, position: number): Asset => ({
    id,
    role: "original",
    position,
    contentType: "image/jpeg",
    sizeBytes: 400_000,
    width: 2000,
    height: 1500,
    hasVariants: true,
    originalFilename: null,
    createdAt: "2026-11-23T10:30:20.000Z",
  });
  const SIDES = [
    side("00000000-0000-7000-8000-0600000000f5", 0),
    side("00000000-0000-7000-8000-0600000000f6", 1),
  ];
  const at = (job: ImportJob) => `/imports/${job.id}/review`;

  it("shows the card's photos beside the draft, front first, and not what a model read", async () => {
    fakeApi({ jobs: [ready], assets: SIDES });
    await renderAt(at(ready));
    await reviewOpen();

    expect(screen.getByText(/Written up by AI from/).textContent).toContain("a photo of card 2");
    const original = screen.getByRole("complementary", { name: "Original" });
    expect(within(original).getByText(/The card as photographed, front first/)).toBeTruthy();
    expect(
      within(original)
        .getAllByRole("button")
        .map((picture) => picture.getAttribute("aria-label")),
    ).toEqual([
      "The front of the card. Open it full screen",
      "The back of the card. Open it full screen",
    ]);
    expect(original.querySelector("[data-original-text]")).toBeNull();
    expect(original.querySelectorAll("img")[0]?.getAttribute("src")).toBe(
      `/api/v1/assets/${SIDES[0]?.id}/full`,
    );
  });

  it("keeps the photos as the recipe's original card when it is saved", async () => {
    const api = fakeApi({ jobs: [ready], assets: SIDES });
    const { router } = await renderAt(at(ready));
    await reviewOpen();

    fireEvent.click(screen.getByRole("button", { name: "Save recipe" }));
    const foods = await screen.findByRole("dialog", { name: /Add \d+ foods?\?/ });
    fireEvent.click(within(foods).getByRole("button", { name: /^Add/ }));

    // The last card of the sitting: back to the list, not on to the recipe.
    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    expect(api.sent("POST", "/recipes")[0]?.body).toMatchObject({
      importJobId: ready.id,
      assets: SIDES.map(({ id }) => ({ id, role: "original" })),
    });
  });

  it("goes on to the next card of the sitting after a save, without a trip to the list", async () => {
    const api = fakeApi({ jobs: [later, ready], assets: SIDES });
    const { router } = await renderAt(at(ready));
    await reviewOpen();

    fireEvent.click(await screen.findByRole("button", { name: "Save and next card" }));
    const foods = await screen.findByRole("dialog", { name: /Add \d+ foods?\?/ });
    fireEvent.click(within(foods).getByRole("button", { name: /^Add/ }));

    await waitFor(() => expect(router.state.location.pathname).toBe(at(later)));
    expect(api.jobs.get(ready.id)?.status).toBe("completed");
    // The next card opens afresh, and with no card after it Save says only that.
    expect((await reviewOpen()).value).toBe("Lemon Bars");
    expect(await screen.findByRole("button", { name: "Save recipe" })).toBeTruthy();
  });

  it("takes the cards in the order they were photographed", async () => {
    const third: ImportJob = {
      ...ready,
      id: "00000000-0000-7000-8000-0600000000c3",
      createdAt: "2026-11-23T10:30:40.000Z",
    };
    // The list is newest first; the card photographed earliest of those waiting comes next.
    fakeApi({ jobs: [third, later, ready], assets: SIDES });
    const { router } = await renderAt(at(third));
    await reviewOpen();

    fireEvent.click(await screen.findByRole("button", { name: "Save and next card" }));
    const foods = await screen.findByRole("dialog", { name: /Add \d+ foods?\?/ });
    fireEvent.click(within(foods).getByRole("button", { name: /^Add/ }));

    await waitFor(() => expect(router.state.location.pathname).toBe(at(ready)));
  });

  it("does not count a card waiting to be typed in by hand as the next to review", async () => {
    // Photographed before the one under review, and handed over to be typed in.
    const toType: ImportJob = { ...importByHand, createdAt: "2026-11-23T10:00:00.000Z" };
    fakeApi({ jobs: [later, toType], assets: SIDES });
    const { router } = await renderAt(at(later));
    await reviewOpen();

    fireEvent.click(await screen.findByRole("button", { name: "Save recipe" }));
    const foods = await screen.findByRole("dialog", { name: /Add \d+ foods?\?/ });
    fireEvent.click(within(foods).getByRole("button", { name: /^Add/ }));

    // Back to the list, where that card is waiting.
    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    const row = within(await screen.findByRole("list", { name: "Imports" }));
    expect(row.getByText("Ready to type in")).toBeTruthy();
  });

  it("goes on to a card that became ready while this one was being reviewed", async () => {
    const api = fakeApi({ jobs: [ready], assets: SIDES });
    const { router } = await renderAt(at(ready));
    await reviewOpen();
    // Drawn with no other card waiting.
    expect(await screen.findByRole("button", { name: "Save recipe" })).toBeTruthy();

    // A card that had failed is read at last, while this one is still open.
    api.jobs.set(later.id, later);
    fireEvent.click(screen.getByRole("button", { name: "Save recipe" }));
    const foods = await screen.findByRole("dialog", { name: /Add \d+ foods?\?/ });
    fireEvent.click(within(foods).getByRole("button", { name: /^Add/ }));

    // The list as it stands after the save decides, not the page as it was drawn.
    await waitFor(() => expect(router.state.location.pathname).toBe(at(later)));
  });

  it("does not offer the next card for an import that is not a card", async () => {
    fakeApi({ jobs: [importPastedText, ready] });
    await renderAt(`/imports/${importPastedText.id}/review`);
    await reviewOpen();

    expect(screen.getByRole("button", { name: "Save recipe" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Save and next card" })).toBeNull();
  });
});

describe("a card that could not be read", () => {
  /** A photographed card the reader could make nothing of. */
  const unread: ImportJob = {
    ...importByHand,
    status: "failed",
    result: null,
    error: { code: "unreadable", message: "Nothing could be read from the photo." },
  };
  const side = (id: string, position: number): Asset => ({
    id,
    role: "original",
    position,
    contentType: "image/jpeg",
    sizeBytes: 400_000,
    width: 2000,
    height: 1500,
    hasVariants: true,
    originalFilename: null,
    createdAt: "2026-11-23T10:05:00.000Z",
  });
  const SIDES = [
    side("00000000-0000-7000-8000-0600000000a5", 0),
    side("00000000-0000-7000-8000-0600000000a6", 1),
  ];

  it("can be typed in from its photos, as well as tried again or removed", async () => {
    const api = fakeApi({ jobs: [unread], assets: SIDES });
    const { router } = await renderAt("/");

    const row = within(await screen.findByRole("list", { name: "Imports" }));
    expect(row.getByText(/Type it in from the photo, or remove this/)).toBeTruthy();
    expect(row.getByRole("button", { name: "Try again" })).toBeTruthy();
    expect(row.getByRole("button", { name: "Remove" })).toBeTruthy();
    fireEvent.click(row.getByRole("button", { name: "Type it in" }));

    // It is handed over, and the page goes to it.
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/imports/${unread.id}/review`),
    );
    expect(api.sent("POST", `/imports/${unread.id}/by-hand`)).toHaveLength(1);
  });

  it("opens with nothing read, its photos beside an empty recipe, and nothing listed to check", async () => {
    fakeApi({ jobs: [importByHand], assets: SIDES });
    await renderAt(`/imports/${importByHand.id}/review`);
    const title = await reviewOpen();

    expect(title.value).toBe("");
    expect(screen.getByText(/Nothing was read from/).textContent).toContain("a photo of card 5");
    expect(screen.queryByText(/Written up by AI/)).toBeNull();
    // An empty recipe's gaps are not findings.
    expect(screen.queryByRole("heading", { name: /things? to check/ })).toBeNull();
    const original = screen.getByRole("complementary", { name: "Original" });
    expect(
      within(original).getByText(
        "The card as photographed, front first. Type the recipe in from it.",
      ),
    ).toBeTruthy();
    expect(within(original).getAllByRole("button")).toHaveLength(2);
  });

  it("is saved as a recipe with its photos as the original card", async () => {
    const api = fakeApi({ jobs: [importByHand], assets: SIDES });
    const { router } = await renderAt(`/imports/${importByHand.id}/review`);
    const title = await reviewOpen();

    fireEvent.change(title, { target: { value: "Aunt's Ginger Snaps" } });
    fireEvent.click(screen.getByRole("button", { name: "Save recipe" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    expect(api.sent("POST", "/recipes")[0]?.body).toMatchObject({
      title: "Aunt's Ginger Snaps",
      importJobId: importByHand.id,
      assets: SIDES.map(({ id }) => ({ id, role: "original" })),
    });
  });

  it("says so on the list while it waits to be typed in", async () => {
    fakeApi({ jobs: [importByHand] });
    await renderAt("/");

    const row = within(await screen.findByRole("list", { name: "Imports" }));
    expect(row.getByText("Ready to type in")).toBeTruthy();
    expect(row.getByRole("button", { name: "Type it in" })).toBeTruthy();
  });

  it("is not offered for a link, which has nothing of its own to type from", async () => {
    fakeApi({ jobs: [importFailed] });
    await renderAt("/");

    const row = within(await screen.findByRole("list", { name: "Imports" }));
    expect(row.getByRole("button", { name: "Try again" })).toBeTruthy();
    expect(row.queryByRole("button", { name: "Type it in" })).toBeNull();
  });
});

describe("reviewing an import", () => {
  it("opens from Review on the import's row, filled in from what was read", async () => {
    fakeApi();
    const { router } = await renderAt("/");

    fireEvent.click(await screen.findByRole("button", { name: "Review" }));

    expect((await reviewOpen()).value).toBe("Skillet Cornbread");
    expect(router.state.location.pathname).toBe(REVIEW);
    // Where it was read from, with the way back to the page.
    expect(screen.getByText("recipes.example.com")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Open the page/ }).getAttribute("href")).toBe(
      "https://recipes.example.com/skillet-cornbread",
    );
    // What needs a look is listed: the page had no steps.
    expect(screen.getByText("No steps were found.")).toBeTruthy();
    // No recipe exists yet.
    expect(screen.getByRole("button", { name: "Save recipe" })).toBeTruthy();
  });

  it("saves the recipe with the import's ID, and lands on the recipe", async () => {
    const api = fakeApi();
    const { router } = await renderAt(REVIEW);
    await reviewOpen();

    addStep("Bake until golden.");
    fireEvent.click(screen.getByRole("button", { name: "Save recipe" }));
    // Foods the household does not have are confirmed once, as for a typed recipe.
    const foods = await screen.findByRole("dialog", { name: /Add \d+ foods?\?/ });
    fireEvent.click(within(foods).getByRole("button", { name: /^Add/ }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/recipes/skillet-cornbread"));
    const saved = api.sent("POST", "/recipes")[0]?.body;
    expect(saved).toMatchObject({
      title: "Skillet Cornbread",
      importJobId: importNeedsReview.id,
      sourceUrl: "https://recipes.example.com/skillet-cornbread",
      sourceName: "Example Kitchen",
    });
    expect(api.jobs.get(importNeedsReview.id)?.status).toBe("completed");
    // Nothing was discarded on the way out.
    expect(api.sent("DELETE")).toEqual([]);
  });

  it("asks before discarding, then removes the import and returns to the list", async () => {
    const api = fakeApi();
    const { router } = await renderAt(REVIEW);
    await reviewOpen();

    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(sheet("Discard this import?").getByText(/thrown away/)).toBeTruthy();
    expect(api.sent("DELETE")).toEqual([]);
    fireEvent.click(sheet("Discard this import?").getByRole("button", { name: "Discard import" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    expect(api.sent("DELETE", `/imports/${importNeedsReview.id}`)).toHaveLength(1);
    expect(api.sent("POST", "/recipes")).toEqual([]);
  });

  it("stays, and says so, when the import could not be discarded", async () => {
    fakeApi({ refuseDiscard: true });
    const { router } = await renderAt(REVIEW);
    await reviewOpen();

    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    fireEvent.click(sheet("Discard this import?").getByRole("button", { name: "Discard import" }));

    expect(await screen.findByText(/The import was not discarded/)).toBeTruthy();
    expect(router.state.location.pathname).toBe(REVIEW);
  });

  it("leaves a corrected import in the list when the cook goes elsewhere, after asking", async () => {
    const api = fakeApi();
    const { router } = await renderAt(REVIEW);
    const title = await reviewOpen();
    fireEvent.change(title, { target: { value: "Cast Iron Cornbread" } });

    void router.navigate({ to: "/manage" });

    const question = await screen.findByRole("dialog", { name: "Leave this review?" });
    expect(question.textContent).toContain("The import stays in the list");
    fireEvent.click(within(question).getByRole("button", { name: "Leave" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/manage"));
    expect(api.sent("DELETE")).toEqual([]);
    expect(api.jobs.get(importNeedsReview.id)?.status).toBe("needs_review");
  });

  it("goes elsewhere without asking when nothing was corrected", async () => {
    const api = fakeApi();
    const { router } = await renderAt(REVIEW);
    await reviewOpen();

    void router.navigate({ to: "/manage" });

    await waitFor(() => expect(router.state.location.pathname).toBe("/manage"));
    expect(api.sent("DELETE")).toEqual([]);
  });

  it("says when the household already has a recipe from the same link, and links to it", async () => {
    fakeApi({ duplicate: { slug: "skillet-cornbread", title: "Skillet Cornbread (Nan's)" } });
    const { router } = await renderAt(REVIEW);
    await reviewOpen();

    fireEvent.click(screen.getByRole("button", { name: "Skillet Cornbread (Nan's)" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/recipes/skillet-cornbread"));
  });

  it("says so at the address of an import that is gone", async () => {
    fakeApi({ jobs: [] });
    await renderAt(REVIEW);

    expect(await screen.findByText("This import is not here")).toBeTruthy();
    expect(screen.getByRole("link", { name: "All recipes" })).toBeTruthy();
  });

  it("says so at the address of an import that is still being read", async () => {
    fakeApi({ jobs: [importRunning] });
    await renderAt(`/imports/${importRunning.id}/review`);

    expect(await screen.findByText("This import is not ready to review")).toBeTruthy();
  });

  it("keeps the review among Recipes in the navigation", async () => {
    fakeApi();
    await renderAt(REVIEW);
    await reviewOpen();

    const current = screen
      .getAllByRole("link", { current: "page" })
      .map((link) => link.textContent?.trim());
    expect(current).toContain("Recipes");
  });
});

describe("a recipe sent from the browser's bookmark", () => {
  const RECIPE_BLOCK = JSON.stringify({
    "@type": "Recipe",
    name: "Refused Plum Cake",
    recipeIngredient: ["8 plums"],
  });
  const PAGE = {
    url: "https://www.refusing.example.com/plum-cake",
    siteName: "Refusing Kitchen",
    blocks: [RECIPE_BLOCK],
  };
  type Sent = typeof PAGE & { text?: string };
  const sentAt = (page: Sent) => `/add${encodeSentPage(page)}`;
  /** The app is opened by the bookmark at an address that carries the page after the #. */
  async function arrive(page: Sent = PAGE) {
    window.history.replaceState(null, "", sentAt(page));
    return renderAt(sentAt(page));
  }

  afterEach(() => {
    window.history.replaceState(null, "", "/");
  });

  it("is offered by name and site, and is not imported until the cook says so", async () => {
    const api = fakeApi({ jobs: [] });
    await arrive();

    const panel = within(await screen.findByRole("region", { name: "Sent from your browser" }));
    expect(panel.getByText("Refused Plum Cake")).toBeTruthy();
    expect(panel.getByText("refusing.example.com")).toBeTruthy();
    expect(api.sent("POST")).toEqual([]);
  });

  it("says a model will write up a page that describes no recipe, and sends the page's words", async () => {
    const api = fakeApi({ jobs: [] });
    const words = "Biscuits\n2 cups flour\nBake at 425 until risen.";
    const { router } = await arrive({ ...PAGE, blocks: [], text: words });

    const panel = within(await screen.findByRole("region", { name: "Sent from your browser" }));
    expect(panel.getByText(/A page from/).textContent).toContain(
      "an AI model will write it up from the page's words",
    );
    expect(api.sent("POST")).toEqual([]);
    fireEvent.click(panel.getByRole("button", { name: "Import this recipe" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    expect(api.sent("POST", "/imports")[0]?.body).toEqual({
      kind: "url",
      url: PAGE.url,
      page: { siteName: "Refusing Kitchen", blocks: [], text: words },
    });
  });

  it("is imported with what the browser read, so the server does not ask the site", async () => {
    const api = fakeApi({ jobs: [] });
    const { router } = await arrive();

    fireEvent.click(await screen.findByRole("button", { name: "Import this recipe" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    expect(api.sent("POST", "/imports")[0]?.body).toEqual({
      kind: "url",
      url: PAGE.url,
      page: { siteName: "Refusing Kitchen", blocks: [RECIPE_BLOCK], text: null },
    });
    expect((await screen.findByRole("list", { name: "Imports" })).textContent).toContain(
      "refusing.example.com",
    );
  });

  it("can be let go, and then a refresh does not bring it back", async () => {
    const api = fakeApi({ jobs: [] });
    const { router } = await arrive();

    fireEvent.click(await screen.findByRole("button", { name: "Not now" }));

    await waitFor(() =>
      expect(screen.queryByRole("region", { name: "Sent from your browser" })).toBeNull(),
    );
    await waitFor(() => expect(router.state.location.hash).toBe(""));
    expect(api.sent("POST")).toEqual([]);
  });

  it("says so when the page it was pressed on describes no recipe, and offers nothing to import", async () => {
    fakeApi({ jobs: [] });
    await arrive({ ...PAGE, blocks: [JSON.stringify({ "@type": "Article" })] });

    expect(
      await screen.findByText(/No recipe was found on that page of refusing.example.com/),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Import this recipe" })).toBeNull();
    expect(screen.getByRole("button", { name: "Dismiss" })).toBeTruthy();
  });

  it("stays, and says so, when the import could not be started", async () => {
    fakeApi({ jobs: [], refuseStart: true });
    const { router } = await arrive();

    fireEvent.click(await screen.findByRole("button", { name: "Import this recipe" }));

    expect(await screen.findByText("The import could not be started. Try again.")).toBeTruthy();
    expect(router.state.location.pathname).toBe("/add");
    expect(screen.getByRole("button", { name: "Import this recipe" })).toBeTruthy();
  });

  it("is offered as a bookmark on Add: a link whose address is a script made for this app", async () => {
    fakeApi({ jobs: [] });
    await renderAt("/add");

    const bookmark = await screen.findByRole("link", { name: "Send to Recipeflare" });
    await waitFor(() =>
      expect(bookmark.getAttribute("href")?.startsWith("javascript:")).toBe(true),
    );
    expect(decodeURIComponent(bookmark.getAttribute("href") ?? "")).toContain(
      `${window.location.origin}/add#page=`,
    );
    // Pressed on the Add page itself it only explains where it goes.
    fireEvent.click(bookmark);
    expect(screen.getByText(/It does nothing here/)).toBeTruthy();
  });
});

describe("reviewing a video kept as a bookmark", () => {
  const POST =
    "Just another easy dinner you can make at home Recipe on AtHolmescooking.com #dinner";
  const bookmarked: ImportJob = {
    ...importNeedsReview,
    id: newId(),
    kind: "video",
    platform: "facebook",
    sourceUrl: "https://www.facebook.com/watch/?v=1234567890123456",
    result: {
      draft: RecipeDraft.parse({
        title: "Easy dinner",
        sourceUrl: "https://www.facebook.com/watch/?v=1234567890123456",
      }),
      issues: [],
      sourceText: POST,
      readBy: "link",
      namedSites: ["https://atholmescooking.com"],
      note: "The post's text holds no recipe, and the app cannot read the video itself yet. The post's text is beside it. It is kept as a link.",
    },
  };
  const review = `/imports/${bookmarked.id}/review`;

  it("says why it is only a link, lists nothing to check, and shows the post's text", async () => {
    fakeApi({ jobs: [bookmarked] });
    await renderAt(review);
    await reviewOpen();

    expect(screen.getByText(/No recipe could be read from/).textContent).toContain(
      "It is kept as a link.",
    );
    expect(screen.queryByText(/things? to check/)).toBeNull();
    expect(screen.getByText("The post's text, as it was read.")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Open the video/ })).toBeTruthy();
  });

  it("offers the website the post names, in a box that can be corrected, and imports it only when pressed", async () => {
    const { sent } = fakeApi({ jobs: [bookmarked] });
    await renderAt(review);
    await reviewOpen();

    const box = screen.getByLabelText("Website") as HTMLInputElement;
    expect(box.value).toBe("https://atholmescooking.com");
    expect(sent("POST", "/imports")).toHaveLength(0);

    fireEvent.change(box, { target: { value: "https://holmescooking.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Import this page" }));

    await screen.findByText(/Importing it\. It is in the list/);
    expect(sent("POST", "/imports").map((call) => call.body)).toEqual([
      { kind: "url", url: "https://holmescooking.com" },
    ]);
    // Started once: the button does not offer it again.
    expect(
      (screen.getByRole("button", { name: "Import this page" }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it("says so when the site's import could not be started", async () => {
    fakeApi({ jobs: [bookmarked], refuseStart: true });
    await renderAt(review);
    await reviewOpen();

    fireEvent.click(screen.getByRole("button", { name: "Import this page" }));

    expect((await screen.findByRole("alert")).textContent).toContain("It was not imported");
  });

  it("saves a bookmark with nothing but its title", async () => {
    const { sent } = fakeApi({ jobs: [bookmarked] });
    await renderAt(review);
    await reviewOpen();

    fireEvent.click(screen.getByRole("button", { name: "Save recipe" }));

    await waitFor(() => expect(sent("POST", "/recipes")).toHaveLength(1));
    expect(sent("POST", "/recipes")[0]?.body).toMatchObject({
      title: "Easy dinner",
      importJobId: bookmarked.id,
    });
  });
});

describe("reviewing a video a model wrote up", () => {
  const review = (job: ImportJob) => `/imports/${job.id}/review`;

  it("says it was written from the post's text, and shows that text", async () => {
    fakeApi({ jobs: [importVideoPost] });
    await renderAt(review(importVideoPost));
    await reviewOpen();

    expect(screen.getByText(/Written up by AI from/).textContent).toContain(
      "a TikTok video: its post text.",
    );
    // Its steps were copied as written, so nothing is said about their wording.
    expect(screen.getByText(/Written up by AI from/).textContent).toContain(
      "Check it against the original: it can misread.",
    );
    expect(screen.getByText("The post's text, as it was read.")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Post text" })).toBeNull();
    expect(screen.getByRole("link", { name: /Open the video/ })).toBeTruthy();
  });

  it("shows what was said and shown, each part under its heading, and marks what was only heard", async () => {
    fakeApi({ jobs: [importVideoHeard] });
    await renderAt(review(importVideoHeard));
    await reviewOpen();

    expect(screen.getByText(/Written up by AI from/).textContent).toContain(
      "a YouTube video: its post text, what was said in it and the words on screen.",
    );
    // Its steps were written from what was said, and review says so (decision 15).
    expect(screen.getByText(/Written up by AI from/).textContent).toContain(
      "The steps are in its own words, from what was said: check them against the video.",
    );
    const original = screen.getByRole("complementary", { name: "Original" });
    expect(
      within(original)
        .getAllByRole("heading", { level: 3 })
        .map((heading) => heading.textContent),
    ).toEqual(["Post text", "Said in the video", "Words on screen"]);
    expect(within(original).getByText(/three pounds of floury potatoes/)).toBeTruthy();
    // Each line only heard, and the amount the video says otherwise, is in the list to check.
    const toCheck = screen.getByRole("heading", { name: /things to check/ }).nextElementSibling;
    const items = within(toCheck as HTMLElement)
      .getAllByRole("listitem")
      .map((item) => item.textContent ?? "");
    expect(items.filter((text) => text.includes("Heard in the video"))).toHaveLength(2);
    expect(items.some((text) => text.includes("The video says “100 ml of olive oil”"))).toBe(true);
  });

  it("keeps the words it was written from with the recipe, as a file", async () => {
    const { sent, files } = fakeApi({ jobs: [importVideoHeard] });
    await renderAt(review(importVideoHeard));
    await reviewOpen();

    expect(screen.getAllByText("From the video.txt").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Save recipe" }));
    // Foods the household does not have are confirmed once, as for a typed recipe.
    const foods = await screen.findByRole("dialog", { name: /Add \d+ foods?\?/ });
    fireEvent.click(within(foods).getByRole("button", { name: /^Add/ }));

    await waitFor(() => expect(sent("POST", "/recipes")).toHaveLength(1));
    expect(files).toHaveLength(1);
    expect(files[0]?.text).toBe(`${videoHeardText}\n`);
    expect(files[0]?.asset.originalFilename).toBe("From the video.txt");
    expect(sent("POST", "/recipes")[0]?.body?.assets).toEqual([
      { id: files[0]?.asset.id, role: "attachment" },
    ]);
  });

  it("keeps no file for a bookmark", async () => {
    const { sent, files } = fakeApi({ jobs: [importVideoBookmark] });
    await renderAt(review(importVideoBookmark));
    await reviewOpen();

    expect(screen.queryByText("From the video.txt")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Save recipe" }));

    await waitFor(() => expect(sent("POST", "/recipes")).toHaveLength(1));
    expect(files).toHaveLength(0);
  });
});
