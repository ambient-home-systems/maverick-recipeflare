import { type Asset, type ImportJob, newId } from "@recipeflare/schema";
import { importRunning } from "@recipeflare/schema/fixtures";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderAt } from "../test-utils";

/**
 * The pile of photographed cards, kept on the device: what was photographed is
 * still there after the page is closed and opened again. The device's database
 * is a stand-in that holds what it is given; the browser run uses a real one.
 */

const held = vi.hoisted(() => new Map<string, unknown>());
vi.mock("idb-keyval", () => ({
  createStore: () => ({}),
  get: async (key: string) => held.get(key),
  set: async (key: string, value: unknown) => {
    held.set(key, value);
  },
  del: async (key: string) => {
    held.delete(key);
  },
  keys: async () => [...held.keys()],
  delMany: async (keys: string[]) => {
    for (const key of keys) {
      held.delete(key);
    }
  },
  clear: async () => {
    held.clear();
  },
}));

let taken = 0;
beforeEach(() => {
  held.clear();
  taken = 0;
  vi.spyOn(URL, "createObjectURL").mockImplementation(() => `blob:photo-${++taken}`);
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
});

/** The API as the capture page uses it. `refuseCards` makes the card itself fail to arrive, after its photos. */
function fakeApi(options: { refuseCards?: boolean; signedOut?: boolean } = {}) {
  const uploads: string[] = [];
  const cards: unknown[] = [];
  const state = { ...options };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = new URL(String(input), "http://localhost").pathname.replace("/api/v1", "");
      const method = init?.method ?? "GET";
      if (state.signedOut) {
        return { type: "opaqueredirect", status: 0, ok: false } as unknown as Response;
      }
      if (method === "POST" && path === "/assets") {
        const name = init?.body instanceof File ? init.body.name : "";
        uploads.push(name);
        const asset: Asset = {
          id: newId(),
          role: "original",
          position: 0,
          contentType: "image/jpeg",
          sizeBytes: 1000,
          width: null,
          height: null,
          hasVariants: false,
          originalFilename: name,
          createdAt: new Date().toISOString(),
        };
        return Response.json(asset, { status: 201 });
      }
      if (method === "POST" && path === "/imports") {
        if (state.refuseCards) {
          throw new TypeError("Failed to fetch");
        }
        const body = JSON.parse(String(init?.body));
        cards.push(body);
        const job: ImportJob = {
          ...importRunning,
          id: newId(),
          kind: "photo",
          status: "queued",
          stage: null,
          sourceUrl: null,
          card: body.card,
        };
        return Response.json(job, { status: 202 });
      }
      if (path === "/me") {
        return Response.json({
          member: { id: newId(), email: "cook@example.com", displayName: "Cook", role: "owner" },
        });
      }
      if (path === "/recipes") {
        return Response.json({ items: [], page: 1, perPage: 30, total: 0, libraryTotal: 0 });
      }
      return Response.json({ items: [] });
    }),
  );
  return { uploads, cards, state };
}

const photo = (name: string) => new File([name], name, { type: "image/jpeg" });
const camera = () => document.querySelector('input[data-capture="camera"]') as HTMLInputElement;
function shoot(button: HTMLElement, ...photos: File[]) {
  fireEvent.click(button);
  fireEvent.change(camera(), { target: { files: photos } });
}
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const pile = () => within(screen.getByRole("list", { name: "Cards" })).getAllByRole("listitem");

/** Two cards: the first with a front and a back, the second with a front only. Then the page is closed. */
async function photographedAndClosed() {
  await renderAt("/add/photos");
  shoot(await screen.findByRole("button", { name: "Photograph a card" }), photo("1-front"));
  shoot(button("Add the back"), photo("1-back"));
  shoot(button("Next card"), photo("2-front"));
  // Each photo and the pile's shape reach the device.
  await waitFor(() => expect(held.size).toBe(4));
  cleanup();
}

describe("a pile that is kept on the phone", () => {
  it("is still there when the page is opened again, card for card", async () => {
    fakeApi();
    await photographedAndClosed();

    await renderAt("/add/photos");

    await waitFor(() => expect(pile()).toHaveLength(2));
    expect(button(/^Change Card 1\b/).textContent).toContain("Front and back");
    expect(button(/^Change Card 2\b/).textContent).toContain("Front only");
    expect(
      screen.getByText(
        "2 cards from before are still here, kept on this phone. Nothing has been sent yet.",
      ),
    ).toBeTruthy();
  });

  it("sends the photos it kept, in order, once it is back", async () => {
    const api = fakeApi();
    await photographedAndClosed();
    const { router } = await renderAt("/add/photos");
    await waitFor(() => expect(pile()).toHaveLength(2));

    fireEvent.click(button("Import 2 cards"));

    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    expect(api.uploads).toEqual(["1-front", "1-back", "2-front"]);
    expect(api.cards).toMatchObject([
      { kind: "photo", card: 1 },
      { kind: "photo", card: 2 },
    ]);
    // A pile that has all been sent is kept no longer.
    await waitFor(() => expect(held.size).toBe(0));
  });

  it("does not send a photo twice when the page was closed between two tries", async () => {
    const api = fakeApi({ refuseCards: true });
    await renderAt("/add/photos");
    shoot(await screen.findByRole("button", { name: "Photograph a card" }), photo("1-front"));
    await waitFor(() => expect(held.size).toBe(2));
    // The photo arrives; the card does not.
    fireEvent.click(button("Import 1 card"));
    await screen.findByText(/Nothing was sent/);
    expect(api.uploads).toEqual(["1-front"]);
    cleanup();

    // Opened again, with the connection back.
    api.state.refuseCards = false;
    const { router } = await renderAt("/add/photos");
    await waitFor(() => expect(pile()).toHaveLength(1));
    fireEvent.click(button("Import 1 card"));

    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    expect(api.uploads).toEqual(["1-front"]);
    expect(api.cards).toHaveLength(1);
  });

  it("can be left without a question, because leaving loses nothing", async () => {
    fakeApi();
    const { router } = await renderAt("/add/photos");
    shoot(await screen.findByRole("button", { name: "Photograph a card" }), photo("1-front"));
    await screen.findByText(/The cards are kept on this phone until they are sent\./);

    fireEvent.click(button("Add a recipe"));

    await waitFor(() => expect(router.state.location.pathname).toBe("/add"));
    expect(screen.queryByRole("dialog", { name: "Leave these cards?" })).toBeNull();
    expect(held.has("sitting")).toBe(true);
  });

  it("forgets a card that is removed, and its photos with it", async () => {
    fakeApi();
    await photographedAndClosed();
    await renderAt("/add/photos");
    await waitFor(() => expect(pile()).toHaveLength(2));

    fireEvent.click(button(/^Change Card 2\b/));
    fireEvent.click(button("Remove card"));
    fireEvent.click(button("Remove it"));

    // Card one's two photos and the pile's shape are what is left.
    await waitFor(() => expect(held.size).toBe(3));
    cleanup();
    await renderAt("/add/photos");
    await waitFor(() => expect(pile()).toHaveLength(1));
  });

  it("lets signing in again happen on this page, since the pile will be here after", async () => {
    fakeApi({ signedOut: true });
    await renderAt("/add/photos");
    shoot(await screen.findByRole("button", { name: "Photograph a card" }), photo("1-front"));
    await screen.findByText(/your cards are kept on this phone while you do/);

    const link = screen.getByRole("link", { name: "Sign in again" });

    expect(link.getAttribute("target")).toBeNull();
    expect(link.getAttribute("href")).toBe("/api/v1/auth/refresh?return=%2Fadd%2Fphotos");
  });
});
