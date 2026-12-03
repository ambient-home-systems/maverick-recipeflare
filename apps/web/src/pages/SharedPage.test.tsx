import { type ImportJob, type LinkCheck, newId } from "@recipeflare/schema";
import { importRunning } from "@recipeflare/schema/fixtures";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import manifest from "../../public/manifest.webmanifest?raw";
import { renderAt } from "../test-utils";

afterEach(cleanup);

const SHORT = "https://vm.tiktok.com/ZMabc123/";
const LONG = "https://www.tiktok.com/@a_home_cook/video/7400000000000000101";
// Invented, worded as an app words a share: the link after words of its own.
const SHARED = `/add/shared?text=${encodeURIComponent(`Check out this video! ${SHORT}`)}`;

type Call = { method: string; path: string; search: string; body: unknown };

/** The API as the shared page meets it: the check of a link, and starting an import. */
function stubApi(options: { check?: Partial<LinkCheck> | "fails"; start?: "fails" } = {}) {
  const calls: Call[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), "http://localhost");
      const path = url.pathname.replace("/api/v1", "");
      const method = init?.method ?? "GET";
      const body = typeof init?.body === "string" ? JSON.parse(init.body) : null;
      calls.push({ method, path, search: url.search, body });
      if (method === "GET" && path === "/imports/link") {
        if (options.check === "fails") {
          return Response.json({ error: { code: "internal", message: "x" } }, { status: 500 });
        }
        return Response.json({
          url: LONG,
          recipe: null,
          waiting: null,
          ...(options.check ?? {}),
        });
      }
      if (method === "POST" && path === "/imports") {
        if (options.start === "fails") {
          return Response.json({ error: { code: "internal", message: "x" } }, { status: 500 });
        }
        const job: ImportJob = {
          ...importRunning,
          id: newId(),
          kind: "video",
          platform: "tiktok",
          status: "queued",
          stage: null,
          sourceUrl: body.url,
        };
        return Response.json(job, { status: 202 });
      }
      if (method === "GET" && path === "/imports") {
        return Response.json({ items: [] });
      }
      if (method === "GET" && path === "/recipes") {
        return Response.json({ items: [], page: 1, perPage: 30, total: 0, libraryTotal: 0 });
      }
      return Response.json({ error: { code: "not_found", message: "x" } }, { status: 404 });
    }),
  );
  return { calls, posted: () => calls.filter((call) => call.method === "POST") };
}

describe("the share sheet's way in", () => {
  it("is named in the manifest, opened by GET with the shared title, text and link", () => {
    expect(JSON.parse(manifest).share_target).toEqual({
      action: "/add/shared",
      method: "GET",
      params: { title: "title", text: "text", url: "url" },
    });
  });
});

describe("a link shared from another app", () => {
  it("says what it is and imports nothing until Import is pressed", async () => {
    const api = stubApi();
    await renderAt(SHARED);

    expect(await screen.findByRole("heading", { name: "A TikTok video" })).toBeTruthy();
    expect(screen.getByText(SHORT)).toBeTruthy();
    // Asked whether the household has it, and nothing else.
    await waitFor(() => expect(api.calls.some((call) => call.path === "/imports/link")).toBe(true));
    expect(api.calls.find((call) => call.path === "/imports/link")?.search).toBe(
      `?url=${encodeURIComponent(SHORT)}`,
    );
    expect(api.posted()).toEqual([]);

    fireEvent.click(screen.getByRole("button", { name: "Import" }));

    await waitFor(() => expect(api.posted()).toHaveLength(1));
    expect(api.posted()[0]?.body).toEqual({ kind: "url", url: SHORT });
  });

  it("goes to the list once the import is taken on", async () => {
    stubApi();
    const { router } = await renderAt(SHARED);

    fireEvent.click(await screen.findByRole("button", { name: "Import" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
  });

  it("says when the household already has a recipe from it, and still offers Import", async () => {
    stubApi({ check: { recipe: { slug: "garlic-noodles", title: "Garlic noodles" } } });
    const { router } = await renderAt(SHARED);

    expect(await screen.findByText(/You already have a recipe from this video/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Import" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Garlic noodles" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/recipes/garlic-noodles"));
  });

  it("says when an import of it is waiting in the list, and opens its review", async () => {
    const id = newId();
    stubApi({ check: { waiting: { id, status: "needs_review" } } });
    const { router } = await renderAt(SHARED);

    expect(await screen.findByText(/in the list, ready to review/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Review it" }));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/imports/${id}/review`));
  });

  it("still imports when the check could not be made", async () => {
    const api = stubApi({ check: "fails" });
    await renderAt(`/add/shared?url=${encodeURIComponent("https://kitchen.example.com/soup")}`);

    expect(
      await screen.findByRole("heading", { name: "A page on kitchen.example.com" }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Import" }));
    await waitFor(() => expect(api.posted()).toHaveLength(1));
  });

  it("says so when the import could not be started, and keeps the link", async () => {
    stubApi({ start: "fails" });
    await renderAt(SHARED);

    fireEvent.click(await screen.findByRole("button", { name: "Import" }));

    expect((await screen.findByRole("alert")).textContent).toContain("It was not imported");
    expect(screen.getByText(SHORT)).toBeTruthy();
  });

  it("leaves without importing on Not now", async () => {
    const api = stubApi();
    const { router } = await renderAt(SHARED);

    fireEvent.click(await screen.findByRole("button", { name: "Not now" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    expect(api.posted()).toEqual([]);
  });

  it("says when what was shared has no link, and asks nothing of the server", async () => {
    const api = stubApi();
    await renderAt(`/add/shared?text=${encodeURIComponent("Just some words")}`);

    expect(
      await screen.findByRole("heading", { name: "There is no link in what was shared" }),
    ).toBeTruthy();
    expect(api.calls.filter((call) => call.path.startsWith("/imports"))).toEqual([]);
  });
});
