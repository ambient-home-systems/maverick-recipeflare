import { RecipeDraft, videoSourceParts } from "@recipeflare/schema";
import { importVideoHeard } from "@recipeflare/schema/fixtures";
import { describe, expect, it } from "vitest";
import { HEARD_ONLY, heardDoubts, saidAmounts } from "../src/imports/heard";

// Invented: a recipe as a video might say it and show it.
const draftWith = (...lines: string[]) =>
  RecipeDraft.parse({
    title: "Lemon chicken",
    ingredientSections: [{ title: null, items: lines.map((originalText) => ({ originalText })) }],
  });

describe("heardDoubts", () => {
  it("marks a line that only the video's sound has", () => {
    const draft = draftWith("2 chicken breasts", "fifteen cloves garlic");
    const written = "Lemon chicken\n2 chicken breasts";
    const heard = "you need 2 chicken breasts and fifteen cloves garlic";

    expect(heardDoubts(draft, written, heard)).toEqual([
      { where: "ingredient:1", why: HEARD_ONLY },
    ]);
  });

  it("marks a written line when the video says the same food with another amount", () => {
    const draft = draftWith("1 cup chicken stock", "2 tbsp butter");
    const written = "1 cup chicken stock\n2 tbsp butter";
    const heard = "pour in two cups of chicken stock, then add two tablespoons of butter";

    const doubts = heardDoubts(draft, written, heard);

    expect(doubts).toHaveLength(1);
    expect(doubts[0]?.where).toBe("ingredient:0");
    expect(doubts[0]?.why).toContain("two cups of chicken stock");
  });

  it("raises nothing when the video agrees, says no amount, or nothing was heard", () => {
    const draft = draftWith("1 cup milk", "salt to taste");
    const written = "1 cup milk\nsalt to taste";

    expect(heardDoubts(draft, written, "add a cup of milk and some salt")).toEqual([]);
    expect(heardDoubts(draft, written, "then the milk goes in")).toEqual([]);
    expect(heardDoubts(draft, written, "")).toEqual([]);
  });

  it("does not mark a line that nothing has: the source check says that", () => {
    const draft = draftWith("3 eggs");
    expect(heardDoubts(draft, "Lemon chicken", "you need some chicken")).toEqual([]);
  });
});

describe("saidAmounts", () => {
  it("reads amounts said in words and in figures, a few words before the food", () => {
    expect(saidAmounts("two cups of flour and 1/2 cup more flour", "flour")).toEqual([
      { amount: 2, said: "two cups of flour" },
      { amount: 0.5, said: "1/2 cup more flour" },
    ]);
    expect(saidAmounts("a pinch of salt", "salt")).toEqual([
      { amount: 1, said: "a pinch of salt" },
    ]);
    expect(saidAmounts("salt, lots of it", "salt")).toEqual([]);
  });
});

describe("the sample video review draws", () => {
  it("marks the lines the rules would mark", () => {
    const result = importVideoHeard.result;
    const parts = videoSourceParts(result?.sourceText ?? "");
    const of = (part: string) => parts.find((one) => one.part === part)?.text ?? "";
    if (!result) {
      throw new Error("the sample has no draft");
    }
    expect(
      heardDoubts(
        result.draft,
        `${of("post")}\n${of("screen")}`,
        `${of("captions")}\n${of("heard")}`,
      ),
    ).toEqual(result.draft.doubts);
  });
});
