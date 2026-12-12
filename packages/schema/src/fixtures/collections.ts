import type { Cookbook, MadeIt, MemberName, RecipeComment } from "../collections";
import type { Asset, Member } from "../lists";
import type { Recipe } from "../recipe";
import { FIXTURE_TIME, fixtureId, fixtureMember, fixtureOrganizers } from "./lists";
import {
  beefChili,
  cardamomCookies,
  cardMeatLoaf,
  lentilSoup,
  pancakes,
  roastChicken,
} from "./recipes";

/**
 * What a household keeps beside its recipes, for the mock screens of Phase 5:
 * favourites and ratings, the made-it timeline, comments and cookbooks.
 * Everything here is invented, the comments and notes included.
 */

/** The second adult of the household. Sam (`fixtureMember`) is the owner. */
export const fixtureHousemate: Member = {
  id: fixtureId(1, 2),
  email: "housemate@example.com",
  displayName: "Alex",
  role: "member",
};

const name = (member: Member): MemberName => ({ id: member.id, displayName: member.displayName });
const SAM = name(fixtureMember);
const ALEX = name(fixtureHousemate);

const COMMENT_GROUP = 8;
const MADE_GROUP = 9;
const COOKBOOK_GROUP = 10;

/** "Today" in the mock screens, so that "3 days ago" and the like do not change between runs. */
export const FIXTURE_TODAY = "2026-12-12";

type Marks = Pick<Recipe, "mine" | "ratings" | "lastMade">;

/**
 * The asking member's marks (Sam's) and the household's, by recipe slug. A
 * recipe not named here has none: nobody has rated it or made it.
 */
export const fixtureMarks: Record<string, Marks> = {
  [beefChili.slug]: {
    mine: { favourite: true, rating: 5 },
    ratings: { average: 4.5, count: 2 },
    lastMade: "2026-12-07",
  },
  [cardamomCookies.slug]: {
    mine: { favourite: true, rating: 4 },
    ratings: { average: 4.5, count: 2 },
    lastMade: "2026-11-29",
  },
  [roastChicken.slug]: {
    mine: { favourite: false, rating: 3 },
    ratings: { average: 3.5, count: 2 },
    lastMade: "2026-10-18",
  },
  [lentilSoup.slug]: {
    mine: { favourite: false, rating: null },
    ratings: { average: 4, count: 1 },
    lastMade: "2026-12-10",
  },
  [pancakes.slug]: {
    mine: { favourite: false, rating: null },
    ratings: { average: null, count: 0 },
    lastMade: "2026-11-30",
  },
  [cardMeatLoaf.slug]: {
    mine: { favourite: true, rating: null },
    ratings: { average: null, count: 0 },
    lastMade: null,
  },
};

/** A photo of the dish, for an entry of the timeline. The mock draws a placeholder for it. */
function dishPhoto(n: number): Asset {
  return {
    id: fixtureId(MADE_GROUP, 100 + n),
    role: "made",
    position: 0,
    contentType: "image/jpeg",
    sizeBytes: 412_000,
    width: 1600,
    height: 1200,
    hasVariants: true,
    originalFilename: null,
    createdAt: FIXTURE_TIME,
  };
}

let made = 0;
function entry(
  recipe: Recipe,
  member: MemberName,
  madeOn: string,
  note = "",
  photo = false,
): MadeIt {
  made += 1;
  const at = `${madeOn}T19:30:00.000Z`;
  return {
    id: fixtureId(MADE_GROUP, made),
    recipeId: recipe.id,
    member,
    madeOn,
    note,
    photo: photo ? dishPhoto(made) : null,
    createdAt: at,
    updatedAt: at,
  };
}

/** Each recipe's timeline, newest first, by slug. The chili's is long. */
export const fixtureTimelines: Record<string, MadeIt[]> = {
  [beefChili.slug]: [
    entry(beefChili, SAM, "2026-12-07", "Doubled it for the street party. Gone in an hour.", true),
    entry(beefChili, ALEX, "2026-11-22", "Half the jalapeño; still plenty of heat."),
    entry(beefChili, SAM, "2026-11-08"),
    entry(beefChili, ALEX, "2026-10-25", "Used the slow cooker, 8 hours on low."),
    entry(beefChili, SAM, "2026-10-04"),
    entry(beefChili, SAM, "2026-09-13", "First cold weekend."),
    entry(beefChili, ALEX, "2026-03-01"),
  ],
  [cardamomCookies.slug]: [
    entry(cardamomCookies, ALEX, "2026-11-29", "Rolled them thinner; 9 minutes was right.", true),
    entry(cardamomCookies, SAM, "2025-12-20", "Christmas tins."),
  ],
  [roastChicken.slug]: [entry(roastChicken, SAM, "2026-10-18")],
  [lentilSoup.slug]: [entry(lentilSoup, ALEX, "2026-12-10", "Spinach stirred in at the end.")],
  [pancakes.slug]: [entry(pancakes, SAM, "2026-11-30")],
};

let said = 0;
function comment(recipe: Recipe, member: MemberName, at: string, text: string): RecipeComment {
  said += 1;
  return {
    id: fixtureId(COMMENT_GROUP, said),
    recipeId: recipe.id,
    member,
    text,
    createdAt: at,
    updatedAt: at,
  };
}

/** Each recipe's comments, oldest first, by slug. */
export const fixtureComments: Record<string, RecipeComment[]> = {
  [beefChili.slug]: [
    comment(
      beefChili,
      ALEX,
      "2026-10-26T09:12:00.000Z",
      "Slow cooker works fine: brown the beef first, then everything in for 8 hours on low.",
    ),
    comment(
      beefChili,
      SAM,
      "2026-11-09T18:40:00.000Z",
      "Less salt next time. The stock is salty enough.",
    ),
    comment(
      beefChili,
      ALEX,
      "2026-12-08T08:05:00.000Z",
      "Three people asked for this at the party. Worth writing the doubled amounts on the card.",
    ),
  ],
  [cardamomCookies.slug]: [
    comment(
      cardamomCookies,
      SAM,
      "2025-12-21T10:00:00.000Z",
      "Grandma's card says 2 t. cardamom; we use 1½.",
    ),
  ],
};

const organizer = (kind: "category" | "tag" | "tool", organizerName: string) => {
  const found = fixtureOrganizers.find((o) => o.kind === kind && o.name === organizerName);
  if (!found) {
    throw new Error(`No fixture ${kind} named ${organizerName}`);
  }
  return { id: found.id, name: found.name, slug: found.slug };
};

const SEARCH: Cookbook["search"] = {
  q: "",
  category: null,
  tags: [],
  tools: [],
  foods: [],
  favourites: false,
  minRating: null,
  sort: null,
};

function cookbook(
  n: number,
  bookName: string,
  search: Partial<Cookbook["search"]>,
  lost: string[] = [],
): Cookbook {
  return {
    id: fixtureId(COOKBOOK_GROUP, n),
    name: bookName,
    slug: bookName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, ""),
    position: n - 1,
    search: { ...SEARCH, ...search },
    lost,
    createdAt: FIXTURE_TIME,
    updatedAt: FIXTURE_TIME,
  };
}

/** The household's cookbooks, in order. The last names a tag that has since been deleted. */
export const fixtureCookbooks: Cookbook[] = [
  cookbook(1, "Weeknight", { tags: [organizer("tag", "Weeknight")], sort: "rating" }),
  cookbook(2, "Sam's favourites", { favourites: true }),
  cookbook(3, "Best of the tin", { minRating: 4, sort: "rating" }),
  cookbook(4, "For the freezer", { tags: [organizer("tag", "Freezes well")] }),
  cookbook(5, "Christmas", { category: organizer("category", "Dessert") }, ["Holiday baking"]),
];
