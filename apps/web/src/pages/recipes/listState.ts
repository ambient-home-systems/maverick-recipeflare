/**
 * What the recipe list is showing: the search text, the filters and the sort.
 * It lives in the page address, so the back button and a shared link restore it.
 */
export const LIST_SORTS = ["match", "changed", "newest", "title", "rating", "lastMade"] as const;
export type ListSort = (typeof LIST_SORTS)[number];

/** Short enough to stay whole beside the Filter button on a phone. */
export const SORT_LABELS: Record<ListSort, string> = {
  match: "Best match",
  changed: "Last changed",
  newest: "Newest",
  title: "A to Z",
  rating: "Best rated",
  lastMade: "Last made",
};

/** Sorts by what the household did with a recipe: offered only where the screen has the collections. */
export const MARK_SORTS: readonly ListSort[] = ["rating", "lastMade"];

export type ListState = {
  /** The search text as typed. */
  q: string;
  /** The category divider that is open, by slug. Null is "All". */
  category: string | null;
  /** Tags, tools and foods, by slug. A recipe must have every one. */
  tags: string[];
  tools: string[];
  foods: string[];
  /** Only the asking member's favourites. */
  favourites: boolean;
  /** Only recipes the household rated, on average, at least this many stars. */
  minRating: number | null;
  /**
   * The cookbook the list was opened at, by slug. It names the page; the
   * search itself is in the fields above, so that it can be changed like any.
   */
  book: string | null;
  /** Null leaves the choice to the list: best match while searching, else recently changed. */
  sort: ListSort | null;
};

/** The same state as it is written in the address. Anything at its default is left out. */
export type ListSearch = {
  q?: string;
  category?: string;
  tags?: string;
  tools?: string;
  foods?: string;
  favourites?: true;
  minRating?: number;
  book?: string;
  sort?: ListSort;
};

export const EMPTY_LIST_STATE: ListState = {
  q: "",
  category: null,
  tags: [],
  tools: [],
  foods: [],
  favourites: false,
  minRating: null,
  book: null,
  sort: null,
};

/** The router reads `q=12` as a number and `q=true` as a boolean; put the text back. */
const text = (value: unknown): string =>
  typeof value === "string" || typeof value === "number" || typeof value === "boolean"
    ? String(value).trim()
    : "";

const list = (value: unknown): string[] => [
  ...new Set(
    text(value)
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean),
  ),
];

export function parseListSearch(search: Record<string, unknown>): ListState {
  const sort = text(search.sort);
  const favourites = text(search.favourites);
  const minRating = Number(text(search.minRating));
  return {
    q: text(search.q).slice(0, 100),
    category: text(search.category) || null,
    tags: list(search.tags),
    tools: list(search.tools),
    foods: list(search.foods),
    favourites: favourites === "true" || favourites === "1",
    minRating: Number.isInteger(minRating) && minRating >= 1 && minRating <= 5 ? minRating : null,
    book: text(search.book) || null,
    sort: (LIST_SORTS as readonly string[]).includes(sort) ? (sort as ListSort) : null,
  };
}

export function toListSearch(state: ListState): ListSearch {
  const search: ListSearch = {};
  if (state.q.trim()) {
    search.q = state.q.trim();
  }
  if (state.category) {
    search.category = state.category;
  }
  if (state.tags.length > 0) {
    search.tags = state.tags.join(",");
  }
  if (state.tools.length > 0) {
    search.tools = state.tools.join(",");
  }
  if (state.foods.length > 0) {
    search.foods = state.foods.join(",");
  }
  if (state.favourites) {
    search.favourites = true;
  }
  if (state.minRating !== null) {
    search.minRating = state.minRating;
  }
  if (state.book) {
    search.book = state.book;
  }
  if (state.sort && state.sort !== defaultSort(state.q)) {
    search.sort = state.sort;
  }
  return search;
}

/** Best match is the default while searching, and is only offered then. */
export function defaultSort(q: string): ListSort {
  return q.trim() ? "match" : "changed";
}

/** The sort in force, which is never "best match" without something to match. */
export function effectiveSort(state: Pick<ListState, "q" | "sort">): ListSort {
  if (!state.sort || (state.sort === "match" && !state.q.trim())) {
    return defaultSort(state.q);
  }
  return state.sort;
}

/** How many filters are on: tags, tools, foods, favourites and a rating. The category is a divider, not a filter. */
export function filterCount(state: ListState): number {
  return (
    state.tags.length +
    state.tools.length +
    state.foods.length +
    (state.favourites ? 1 : 0) +
    (state.minRating !== null ? 1 : 0)
  );
}

/** Every filter off: what the filter sheet's Clear does. The search text and the category stay. */
export function withoutFilters(state: ListState): ListState {
  return {
    ...state,
    tags: [],
    tools: [],
    foods: [],
    favourites: false,
    minRating: null,
    book: null,
  };
}

/**
 * The state after a change. A cookbook stays open while only the sort
 * changes; anything else makes it the list's own search again.
 */
export function changedState(from: ListState, to: ListState): ListState {
  if (!from.book || to.book !== from.book) {
    return to;
  }
  const same = (a: ListState, b: ListState) =>
    JSON.stringify({ ...a, sort: null }) === JSON.stringify({ ...b, sort: null });
  return same(from, to) ? to : { ...to, book: null };
}

/** The words for a rating filter, on its chip and in the sheet. */
export function ratingWords(minRating: number): string {
  return minRating === 5 ? "Rated 5" : `Rated ${minRating} and up`;
}

/** True when the list is narrowed by anything at all. */
export function isNarrowed(state: ListState): boolean {
  return state.q.trim() !== "" || state.category !== null || filterCount(state) > 0;
}
