import { describe, expect, it } from "vitest";
import {
  fromTheVideo,
  namedSites,
  postHasRecipe,
  postPieces,
  videoSource,
  videoSourceParts,
} from "./post-text";

// Invented post texts, shaped as the ones the owner's checks met (T3.1 of the Phase 3 plan).
const WHOLE_RECIPE = `Twenty Minute Lemon Chicken- Ingredients:
- 2 chicken breasts, sliced into cutlets
- 1 cup chicken stock
- 2 tbsp butter
- 1/2 cup grated parmesan
Instructions:
1. Brown the chicken in the butter.
2. Pour in the stock and simmer.
#easyrecipe #dinner`;

const ONE_LINE =
  "Lemon chicken! Ingredients: - 2 chicken breasts - 1 cup stock - 2 tbsp butter - ½ cup parmesan. Brown the chicken in the butter until golden. Add the stock and simmer for ten minutes.";

describe("postHasRecipe", () => {
  it.each([
    ["a list with numbered steps", WHOLE_RECIPE],
    ["a list run onto one line, then sentences", ONE_LINE],
    [
      "a list under a heading, then a method",
      "Ingredients\n3 eggs\n1 cup milk\n2 cups flour\nMethod\nWhisk it all and rest it.",
    ],
  ])("finds %s", (_what, text) => {
    expect(postHasRecipe(text)).toBe(true);
  });

  it.each([
    ["hashtags alone", "cravings.. #easyrecipe #homecooking #fyp #momtok"],
    [
      "a recipe kept back",
      "An easy pork chop recipe! Comment RECIPE and I'll send it to you #easyrecipes",
    ],
    [
      "a recipe elsewhere",
      "Just another easy dinner you can make at home Recipe on AtHolmescooking.com #dinner",
    ],
    ["a list with no steps", "Shopping list:\n2 onions\n3 carrots\n1 kg potatoes"],
    [
      "two amounts and a story",
      "2 kids, 3 dogs and 1 husband later, here is dinner. It took us all week to agree on it.",
    ],
    ["nothing", ""],
    ["no text at all", null],
  ])("finds none in %s", (_what, text) => {
    expect(postHasRecipe(text)).toBe(false);
  });
});

describe("postPieces", () => {
  it("splits lines, and bullets within a line, and drops the bullets", () => {
    expect(postPieces("Ingredients: - 2 eggs - 1 cup milk\n• 3 tbsp sugar")).toEqual([
      "Ingredients:",
      "2 eggs",
      "1 cup milk",
      "3 tbsp sugar",
    ]);
  });
});

describe("namedSites", () => {
  it("takes a site named loosely, as written, for the cook to correct", () => {
    expect(
      namedSites(
        "Just another easy dinner you can make at home Recipe on AtHolmescooking.com #din",
      ),
    ).toEqual(["https://atholmescooking.com"]);
  });

  it("takes full links and bare names with a path, without the trailing full stop", () => {
    expect(
      namedSites(
        "Full recipe: https://kitchen.example.com/recipes/noodles?ref=tt. Or see example.co.uk/pie.",
      ),
    ).toEqual(["https://kitchen.example.com/recipes/noodles?ref=tt", "https://example.co.uk/pie"]);
  });

  it.each([
    [
      "the platforms' own addresses",
      "Watch the long one at youtube.com/@a_cook or tiktok.com/@a_cook",
    ],
    ["a video link", "Part 2: https://www.instagram.com/reel/C0ffeeTin_1/"],
    ["hashtags and @-names", "#holmescooking.com @kitchen.example.com"],
    ["an email address", "Questions to me@kitchen.example.com"],
    ["numbers and abbreviations", "Bake 1.5 hours, e.g. until golden. Stir the pot.It thickens."],
    ["no text at all", null],
  ])("leaves out %s", (_what, text) => {
    expect(namedSites(text)).toEqual([]);
  });

  it("names each site once, and at most three", () => {
    expect(
      namedSites("a.example.com A.example.com b.example.com c.example.com d.example.com"),
    ).toEqual(["https://a.example.com", "https://b.example.com", "https://c.example.com"]);
  });
});

describe("videoSource and videoSourceParts", () => {
  it("gives a post text alone as it is, and reads it back as the post's", () => {
    const text = videoSource({ post: "2 eggs\n1 cup milk", captions: "", heard: null });
    expect(text).toBe("2 eggs\n1 cup milk");
    expect(videoSourceParts(text)).toEqual([
      { part: "post", label: "Post text", text: "2 eggs\n1 cup milk" },
    ]);
  });

  it("labels each part, and reads the parts back in order", () => {
    const text = videoSource({
      post: "Weeknight noodles",
      heard: "Two hundred grams of noodles.\n\nThen the sauce.",
      screen: "2 tbsp soy sauce",
    });
    expect(text).toBe(
      "Post text:\nWeeknight noodles\n\nSaid in the video:\nTwo hundred grams of noodles.\n\nThen the sauce.\n\nWords on screen:\n2 tbsp soy sauce",
    );
    expect(videoSourceParts(text)).toEqual([
      { part: "post", label: "Post text", text: "Weeknight noodles" },
      {
        part: "heard",
        label: "Said in the video",
        text: "Two hundred grams of noodles.\n\nThen the sauce.",
      },
      { part: "screen", label: "Words on screen", text: "2 tbsp soy sauce" },
    ]);
  });

  it("does not cut a post in two at a label in its own words", () => {
    const post = "Recipe below!\n\nWords on screen:\nsee the video";
    expect(videoSourceParts(post)).toEqual([{ part: "post", label: "Post text", text: post }]);
    // Nor a later part at an earlier label.
    const text = videoSource({ heard: "first\n\nPost text:\nnot a label here", screen: "1 egg" });
    expect(videoSourceParts(text).map((part) => part.part)).toEqual(["heard", "screen"]);
    expect(videoSourceParts(text)[0]?.text).toBe("first\n\nPost text:\nnot a label here");
  });

  it("has no parts when there is no text", () => {
    expect(videoSourceParts("  ")).toEqual([]);
    expect(videoSource({})).toBe("");
  });
});

describe("fromTheVideo", () => {
  it("is true when a video's words include what was said in it, its captions or the words on screen", () => {
    expect(fromTheVideo(videoSource({ post: "Dinner!", heard: "You need two eggs." }))).toBe(true);
    expect(fromTheVideo(videoSource({ captions: "You need two eggs." }))).toBe(true);
    expect(fromTheVideo(videoSource({ post: "Dinner!", screen: "2 eggs\nbake 20 min" }))).toBe(
      true,
    );
    expect(fromTheVideo(videoSource({ screen: "2 eggs" }))).toBe(true);
  });

  it("is false for a post text alone, empty parts, or nothing", () => {
    expect(fromTheVideo(videoSource({ post: "Ingredients:\n2 eggs" }))).toBe(false);
    expect(
      fromTheVideo(videoSource({ post: "Ingredients:\n2 eggs", heard: " ", screen: "" })),
    ).toBe(false);
    expect(fromTheVideo(null)).toBe(false);
    expect(fromTheVideo("")).toBe(false);
  });
});
