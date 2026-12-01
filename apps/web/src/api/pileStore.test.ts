import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearPile, keepPhoto, keepPile, keptPile } from "./pileStore";

/**
 * Keeping a sitting's pile on the device. The database is a stand-in that
 * holds what it is given in a map; that a real one keeps a photo across a
 * reload is shown in the browser run (`e2e/photo-cards.spec.ts`).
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

beforeEach(() => {
  held.clear();
});

const photo = (name: string) => new File([name], name, { type: "image/jpeg" });
const card = (id: string, ...sides: string[]) => ({
  id,
  sides: sides.map((side) => ({ id: side })),
});

describe("a pile kept on the device", () => {
  it("comes back as it was: its cards in order, their numbers, and what had been sent", async () => {
    await keepPhoto("a", photo("1-front"));
    await keepPhoto("b", photo("1-back"));
    await keepPhoto("c", photo("2-front"));
    await keepPile({
      cards: [card("one", "a", "b"), card("two", "c")],
      gone: 3,
      sent: new Map([["a", "asset-1"]]),
    });

    const pile = await keptPile();

    expect(pile?.cards).toEqual([
      { id: "one", sides: ["a", "b"] },
      { id: "two", sides: ["c"] },
    ]);
    expect(pile?.gone).toBe(3);
    expect([...(pile?.sent ?? [])]).toEqual([["a", "asset-1"]]);
    expect(pile?.photos.get("b")?.name).toBe("1-back");
  });

  it("is nothing when no pile was kept", async () => {
    expect(await keptPile()).toBeNull();
  });

  it("lets go of the photo of a side the pile no longer has", async () => {
    await keepPhoto("a", photo("first try"));
    await keepPhoto("b", photo("retaken"));
    await keepPhoto("c", photo("removed card"));

    // The first side was retaken, and the second card was removed.
    await keepPile({ cards: [card("one", "b")], gone: 0, sent: new Map() });

    expect([...held.keys()].sort()).toEqual(["photo:b", "sitting"]);
  });

  it("leaves out a side whose photo never reached the device, and a card left with none", async () => {
    await keepPhoto("a", photo("1-front"));
    // The page closed while the back of card one and the front of card two were being written.
    await keepPile({
      cards: [card("one", "a", "b"), card("two", "c")],
      gone: 0,
      sent: new Map(),
    });

    expect((await keptPile())?.cards).toEqual([{ id: "one", sides: ["a"] }]);
  });

  it("is gone once it is cleared", async () => {
    await keepPhoto("a", photo("1-front"));
    await keepPile({ cards: [card("one", "a")], gone: 0, sent: new Map() });

    await clearPile();

    expect(await keptPile()).toBeNull();
    expect(held.size).toBe(0);
  });

  it("does not take a pile kept in another shape for one of its own", async () => {
    held.set("sitting", { shape: 0, cards: [{ id: "one", sides: ["a"] }], gone: 0, sent: [] });
    held.set("photo:a", photo("1-front"));

    expect(await keptPile()).toBeNull();
  });
});
