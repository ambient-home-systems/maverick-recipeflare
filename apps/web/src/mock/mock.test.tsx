import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderAt } from "../test-utils";
import { captionEnds } from "./FetcherCheck";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  delete document.documentElement.dataset.theme;
});

function stubFetch(response: Response | Error) {
  const fetchMock = vi.fn(async () => {
    if (response instanceof Error) {
      throw response;
    }
    // The index asks twice, and a body can be read once.
    return response.clone();
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

/** The API as the index sees it: the health route, and `/me` answering as given. */
function stubApi(me: Response) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) =>
    String(input).endsWith("/me") ? me.clone() : Response.json({ status: "ok" }),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const rowTitles = () =>
  within(screen.getByRole("tabpanel"))
    .getAllByRole("listitem")
    .map((item) => item.querySelector("span.block")?.textContent);

describe("the mock index", () => {
  it("links to the screens that are drawn and lists the ones that are not", async () => {
    stubFetch(Response.json({ status: "ok" }));
    await renderAt("/mock");

    expect(screen.getByRole("link", { name: /Tokens/ }).getAttribute("href")).toBe("/mock/tokens");
    expect(screen.getByRole("link", { name: /Fixture recipes/ }).getAttribute("href")).toBe(
      "/mock/fixtures",
    );
    expect(screen.getByRole("link", { name: /Recipe list and search/ }).getAttribute("href")).toBe(
      "/mock/list",
    );
    expect(screen.getByRole("link", { name: /Recipe view/ }).getAttribute("href")).toBe(
      "/mock/recipe/sunday-beef-and-bean-chili",
    );
    expect(screen.getByRole("link", { name: /Reviewing an import/ }).getAttribute("href")).toBe(
      "/mock/review",
    );
    expect(screen.getByRole("link", { name: /Cook mode/ }).getAttribute("href")).toBe(
      "/mock/cook/roast-chicken-with-lemon-and-thyme",
    );
    // All four core screens are drawn.
    expect(screen.queryByText("Not drawn yet.")).toBeNull();
  });

  it("reports that the API is reachable", async () => {
    const fetchMock = stubFetch(Response.json({ status: "ok" }));
    await renderAt("/mock");

    expect(await screen.findByText("The API is reachable.")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/health", expect.anything());
  });

  it("reports that the API is not reachable when the request fails", async () => {
    stubFetch(new TypeError("Failed to fetch"));
    await renderAt("/mock");
    expect(await screen.findByText("The API is not reachable.")).toBeTruthy();
  });

  it("reports that the API is not reachable when the body has the wrong shape", async () => {
    stubFetch(Response.json({ status: "degraded" }));
    await renderAt("/mock");
    expect(await screen.findByText("The API is not reachable.")).toBeTruthy();
  });

  it("says who is signed in", async () => {
    const fetchMock = stubApi(
      Response.json({
        member: {
          id: "01930000-0000-7000-8000-000000000001",
          email: "ada@example.com",
          displayName: "Ada Lovelace",
          role: "owner",
        },
      }),
    );
    await renderAt("/mock");

    expect(await screen.findByText("Signed in as Ada Lovelace.")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/me", expect.anything());
  });

  it("says so when nobody is signed in", async () => {
    stubApi(
      Response.json({ error: { code: "unauthenticated", message: "Sign in" } }, { status: 401 }),
    );
    await renderAt("/mock");

    expect(await screen.findByText("Not signed in.")).toBeTruthy();
    expect(screen.getByText("The API is reachable.")).toBeTruthy();
  });

  it("says so when sign-in could not be checked", async () => {
    stubApi(Response.json({ error: { code: "internal_error", message: "No" } }, { status: 500 }));
    await renderAt("/mock");

    expect(await screen.findByText("Sign-in could not be checked.")).toBeTruthy();
  });

  it("switches the theme and remembers the choice", async () => {
    stubFetch(Response.json({ status: "ok" }));
    await renderAt("/mock");

    fireEvent.click(screen.getByRole("radio", { name: "Dark" }));
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(window.localStorage.getItem("recipeflare:theme")).toBe("dark");

    fireEvent.click(screen.getByRole("radio", { name: "Light" }));
    expect(document.documentElement.dataset.theme).toBe("light");

    fireEvent.click(screen.getByRole("radio", { name: "Device" }));
    expect(window.localStorage.getItem("recipeflare:theme")).toBeNull();
  });
});

describe("the AI connection check on the mock index", () => {
  /** The API with `/ai/check` answering as given, and everything else well. */
  function stubCheck(check: Response) {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) =>
      String(input).endsWith("/ai/check") ? check.clone() : Response.json({ status: "ok" }),
    );
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  }
  const asked = { profile: "standard", task: "build", requested: "@cf/some/model" };

  it("says which model answered", async () => {
    const fetchMock = stubCheck(
      Response.json({
        ok: true,
        ...asked,
        model: "@cf/some/model",
        milliseconds: 2300,
        usage: { inputTokens: 40, outputTokens: 9 },
        logId: "log-7",
        tries: 1,
      }),
    );
    await renderAt("/mock");

    fireEvent.click(screen.getByRole("button", { name: "Check the AI connection" }));

    const outcome = await screen.findByText(/answered in 2\.3 seconds/);
    expect(outcome.textContent).toContain("@cf/some/model");
    expect(outcome.textContent).toContain("Profile: standard");
    expect(outcome.textContent).toContain("log-7");
    const call = fetchMock.mock.calls.find(([input]) => String(input).endsWith("/ai/check"));
    expect(call?.[1]?.method).toBe("POST");
    expect(call?.[1]?.body).toBe("{}");
  });

  it("asks the model typed in the box, and says why it did not answer", async () => {
    const fetchMock = stubCheck(
      Response.json({
        ok: false,
        ...asked,
        requested: "@cf/old/model",
        reason: "model",
        retryable: false,
        message: "5028: @cf/old/model was deprecated",
      }),
    );
    await renderAt("/mock");

    fireEvent.change(screen.getByLabelText("Model to ask"), { target: { value: "@cf/old/model" } });
    fireEvent.click(screen.getByRole("button", { name: "Check the AI connection" }));

    const outcome = await screen.findByRole("alert");
    expect(outcome.textContent).toContain("has been retired");
    expect(outcome.textContent).toContain("An import would not try again.");
    expect(outcome.textContent).toContain("5028");
    const call = fetchMock.mock.calls.find(([input]) => String(input).endsWith("/ai/check"));
    expect(call?.[1]?.body).toBe(JSON.stringify({ model: "@cf/old/model" }));
  });

  it("says so when the check is not allowed", async () => {
    stubCheck(
      Response.json(
        { error: { code: "forbidden", message: "Only the owner can check the AI connection" } },
        { status: 403 },
      ),
    );
    await renderAt("/mock");

    fireEvent.click(screen.getByRole("button", { name: "Check the AI connection" }));

    expect((await screen.findByRole("alert")).textContent).toContain("Only the owner");
  });
});

describe("the video fetcher check on the mock index", () => {
  /** The API with `/fetcher/check` answering as given, and everything else well. */
  function stubCheck(check: Response) {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) =>
      String(input).endsWith("/fetcher/check") ? check.clone() : Response.json({ status: "ok" }),
    );
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  }
  const LINK = "https://www.tiktok.com/@a/video/1";

  it("says what the fetcher saw of a post", async () => {
    const fetchMock = stubCheck(
      Response.json({
        probe: {
          ok: true,
          ytDlp: "2026.11.23",
          milliseconds: 1800,
          post: {
            site: "TikTok",
            id: "1",
            title: "Noodles",
            caption: "200 g noodles",
            picture: null,
            seconds: 42,
            uploader: null,
            subtitles: [],
            autoSubtitles: ["eng-US"],
            language: "en",
            hasAudio: true,
            hasVideo: true,
            items: null,
          },
        },
        startedIn: 2300,
        oembed: {
          provider: "tiktok",
          ok: true,
          status: 200,
          title: "Noodles #easyrecipe",
          caption: "Noodles #easyrecipe",
          picture: "https://example.com/cover.jpg",
          detail: "",
        },
      }),
    );
    await renderAt("/mock");

    fireEvent.change(screen.getByLabelText("Link to a post"), { target: { value: LINK } });
    fireEvent.click(screen.getByRole("button", { name: "Check the video fetcher" }));

    const outcome = await screen.findByText(/TikTok answered in 1\.8 seconds/);
    expect(outcome.textContent).toContain("2.3 seconds to start");
    expect(outcome.textContent).toContain("Post text of 13 characters");
    expect(outcome.textContent).toContain("In en.");
    expect(outcome.textContent).toContain("Captions on the video: eng-US (made)");
    const oembed = await screen.findByText(/TikTok's oEmbed answered/);
    expect(oembed.textContent).toContain("Post text of 19 characters");
    const call = fetchMock.mock.calls.find(([input]) => String(input).endsWith("/fetcher/check"));
    expect(call?.[1]?.body).toBe(JSON.stringify({ url: LINK }));
  });

  it("says why a post could not be had", async () => {
    stubCheck(
      Response.json({
        probe: {
          ok: false,
          ytDlp: "2026.11.23",
          milliseconds: 900,
          reason: "refused",
          detail: "[youtube] abc: Sign in to confirm you are not a bot",
        },
        startedIn: null,
        oembed: {
          provider: "instagram",
          ok: false,
          status: 400,
          title: null,
          caption: null,
          picture: null,
          detail: "The platform answered 400: needs a token",
        },
      }),
    );
    await renderAt("/mock");

    fireEvent.change(screen.getByLabelText("Link to a post"), { target: { value: LINK } });
    fireEvent.click(screen.getByRole("button", { name: "Check the video fetcher" }));

    const [outcome, oembed] = await screen.findAllByRole("alert");
    expect(outcome?.textContent).toContain("turned the fetcher away");
    expect(outcome?.textContent).toContain("not a bot");
    expect(oembed?.textContent).toContain("Instagram's oEmbed did not answer (400)");
  });
});

describe("captionEnds", () => {
  it("shows a short caption's start, and a long one's end too", () => {
    expect(captionEnds("200 g noodles")).toBe("starting “200 g noodles”");
    const long = `${"a".repeat(150)}I'll create a p`;
    expect(captionEnds(long)).toBe(
      `starting “${"a".repeat(80)}” and ending “${"a".repeat(25)}I'll create a p”`,
    );
  });
});

describe("the fixture recipes screen", () => {
  it("lists all nine fixture recipes, most recently changed first", async () => {
    await renderAt("/mock/fixtures");

    const titles = rowTitles();
    expect(titles).toHaveLength(9);
    expect(titles.slice(0, 3)).toEqual(["Chocolate Chip Pan Cookies", "Meat Loaf", "Pancakes"]);
    expect(screen.getByText("9 sample recipes")).toBeTruthy();
  });

  it("sets a recipe's tag in a heavier weight, and nothing else on the line", async () => {
    await renderAt("/mock/fixtures");
    const line = screen
      .getAllByTestId("recipe-meta")
      .find((meta) => meta.textContent === "25 min · Breakfast · Family favorite");
    const strong = [...(line?.querySelectorAll(".font-semibold") ?? [])].map((s) => s.textContent);
    expect(strong).toEqual([" · Family favorite"]);
  });

  it("has a divider for All and for each category", async () => {
    await renderAt("/mock/fixtures");
    const tabs = within(screen.getByRole("tablist", { name: "Categories" })).getAllByRole("tab");
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      "All",
      "Breakfast",
      "Dinner",
      "Dessert",
      "Soup",
    ]);
    expect(tabs[0]?.getAttribute("aria-selected")).toBe("true");
  });

  it("shows only a category's recipes behind its divider", async () => {
    await renderAt("/mock/fixtures");

    fireEvent.click(screen.getByRole("tab", { name: "Dessert" }));

    expect(rowTitles()).toEqual(["Chocolate Chip Pan Cookies", "Cardamom Sugar Cookies"]);
    expect(screen.getByRole("heading", { level: 1, name: "Dessert" })).toBeTruthy();
    expect(screen.getByText("2 sample recipes")).toBeTruthy();
    expect(screen.getByRole("tabpanel").getAttribute("aria-labelledby")).toBe(
      screen.getByRole("tab", { name: "Dessert" }).id,
    );
  });

  it("moves between dividers with the arrow keys", async () => {
    await renderAt("/mock/fixtures");

    fireEvent.keyDown(screen.getByRole("tab", { name: "All" }), { key: "ArrowRight" });
    expect(screen.getByRole("tab", { name: "Breakfast" }).getAttribute("aria-selected")).toBe(
      "true",
    );

    fireEvent.keyDown(screen.getByRole("tab", { name: "Breakfast" }), { key: "ArrowLeft" });
    fireEvent.keyDown(screen.getByRole("tab", { name: "All" }), { key: "ArrowLeft" });
    expect(screen.getByRole("tab", { name: "Soup" }).getAttribute("aria-selected")).toBe("true");
  });

  it("credits a recipe's source on its row", async () => {
    await renderAt("/mock/fixtures");
    const metaLines = screen.getAllByTestId("recipe-meta").map((line) => line.textContent);
    expect(metaLines).toContain("30 min · Dessert · From Aunt June · Holiday, Family favorite");
    expect(metaLines).toContain("40 min · Soup · From Example Kitchen · Vegetarian, Weeknight");
  });
});

describe("the specimen screens", () => {
  it("draws the tokens in named groups", async () => {
    await renderAt("/mock/tokens");
    for (const name of ["Ink and surfaces", "Rules", "Divider stock", "States", "Type"]) {
      expect(screen.getByRole("heading", { level: 1, name })).toBeTruthy();
    }
  });

  it("shows each button in its working and unavailable states", async () => {
    await renderAt("/mock/components");

    expect(screen.getByRole("button", { name: "Add a recipe" })).toBeTruthy();
    const busy = screen.getByRole("button", { name: "Working…" });
    expect(busy.getAttribute("aria-busy")).toBe("true");
    expect((busy as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole("alert").textContent).toContain("could not be saved");
    expect(screen.getByRole("status").textContent).toContain("You are offline");
    // Delete is a quiet button told apart by its words, not by a red outline.
    expect(screen.getByRole("button", { name: "Delete" }).className).not.toContain("red");
    expect(screen.getAllByTestId("recipe-row-skeleton")).toHaveLength(2);
  });
});
