import { describe, expect, it } from "vitest";
import {
  changedState,
  EMPTY_LIST_STATE,
  effectiveSort,
  filterCount,
  isNarrowed,
  parseListSearch,
  ratingWords,
  toListSearch,
  withoutFilters,
} from "./listState";

describe("the list's state in the page address", () => {
  it("is empty for a bare address", () => {
    expect(parseListSearch({})).toEqual(EMPTY_LIST_STATE);
    expect(toListSearch(EMPTY_LIST_STATE)).toEqual({});
  });

  it("survives a round trip", () => {
    const state = {
      q: "lemon soup",
      category: "dinner",
      tags: ["weeknight", "vegetarian"],
      tools: ["dutch-oven"],
      foods: ["red-lentils"],
      favourites: true,
      minRating: 4,
      book: "weeknight",
      sort: "title" as const,
    };
    expect(toListSearch(state)).toEqual({
      q: "lemon soup",
      category: "dinner",
      tags: "weeknight,vegetarian",
      tools: "dutch-oven",
      foods: "red-lentils",
      favourites: true,
      minRating: 4,
      book: "weeknight",
      sort: "title",
    });
    expect(parseListSearch(toListSearch(state))).toEqual(state);
  });

  it("reads a search for a number or a word like true as text", () => {
    // The router parses `?q=12` to a number and `?q=true` to a boolean.
    expect(parseListSearch({ q: 12 }).q).toBe("12");
    expect(parseListSearch({ q: true }).q).toBe("true");
  });

  it("ignores what it does not understand", () => {
    expect(parseListSearch({ sort: "random", tags: ["a"], category: { x: 1 } })).toEqual(
      EMPTY_LIST_STATE,
    );
  });

  it("drops repeats and blanks from a filter list", () => {
    expect(parseListSearch({ tags: "holiday,,holiday, weeknight" }).tags).toEqual([
      "holiday",
      "weeknight",
    ]);
  });

  it("leaves the default sort out of the address", () => {
    expect(toListSearch({ ...EMPTY_LIST_STATE, sort: "changed" })).toEqual({});
    expect(toListSearch({ ...EMPTY_LIST_STATE, q: "soup", sort: "match" })).toEqual({ q: "soup" });
    expect(toListSearch({ ...EMPTY_LIST_STATE, q: "soup", sort: "changed" })).toEqual({
      q: "soup",
      sort: "changed",
    });
  });
});

describe("the sort in force", () => {
  it("is recently changed, and best match while searching", () => {
    expect(effectiveSort(EMPTY_LIST_STATE)).toBe("changed");
    expect(effectiveSort({ q: "soup", sort: null })).toBe("match");
  });

  it("is never best match with nothing to match", () => {
    expect(effectiveSort({ q: " ", sort: "match" })).toBe("changed");
  });

  it("keeps a choice the cook made", () => {
    expect(effectiveSort({ q: "soup", sort: "title" })).toBe("title");
  });
});

describe("narrowing", () => {
  it("counts tags, tools and foods as filters, and not the category", () => {
    const state = { ...EMPTY_LIST_STATE, category: "soup", tags: ["a"], foods: ["b", "c"] };
    expect(filterCount(state)).toBe(3);
    expect(filterCount({ ...EMPTY_LIST_STATE, category: "soup" })).toBe(0);
  });

  it("treats a search, a category or a filter as narrowing the list", () => {
    expect(isNarrowed(EMPTY_LIST_STATE)).toBe(false);
    expect(isNarrowed({ ...EMPTY_LIST_STATE, q: "x" })).toBe(true);
    expect(isNarrowed({ ...EMPTY_LIST_STATE, category: "soup" })).toBe(true);
    expect(isNarrowed({ ...EMPTY_LIST_STATE, tools: ["griddle"] })).toBe(true);
  });
});

describe("the household's marks in the address", () => {
  it("reads favourites as 1 or true, and a rating only from one to five", () => {
    expect(parseListSearch({ favourites: true }).favourites).toBe(true);
    expect(parseListSearch({ favourites: 1 }).favourites).toBe(true);
    expect(parseListSearch({ favourites: "no" }).favourites).toBe(false);
    expect(parseListSearch({ minRating: 4 }).minRating).toBe(4);
    expect(parseListSearch({ minRating: 6 }).minRating).toBeNull();
    expect(parseListSearch({ minRating: 3.5 }).minRating).toBeNull();
  });

  it("counts favourites and a rating as filters, and clears them with the rest", () => {
    const state = { ...EMPTY_LIST_STATE, favourites: true, minRating: 4, tags: ["a"], book: "b" };
    expect(filterCount(state)).toBe(3);
    expect(filterCount(withoutFilters(state))).toBe(0);
    expect(withoutFilters(state).book).toBeNull();
  });

  it("says a rating filter in words", () => {
    expect(ratingWords(4)).toBe("Rated 4 and up");
    expect(ratingWords(5)).toBe("Rated 5");
  });
});

describe("a cookbook that is open", () => {
  const open = {
    ...EMPTY_LIST_STATE,
    tags: ["weeknight"],
    book: "weeknight",
    sort: "rating" as const,
  };

  it("stays open while only the sort changes", () => {
    expect(changedState(open, { ...open, sort: "title" }).book).toBe("weeknight");
  });

  it("closes when its search is changed, keeping what the list shows", () => {
    const next = changedState(open, { ...open, tags: [] });
    expect(next.book).toBeNull();
    expect(changedState(open, { ...open, q: "soup" }).book).toBeNull();
    expect(changedState(open, { ...open, favourites: true }).sort).toBe("rating");
  });
});
