import { videoSource } from "@recipeflare/schema";
import { describe, expect, it } from "vitest";
import { originalParts, VIDEO_WORDS_FILE, videoWordsFile, writtenFrom } from "./videoWords";

describe("what review says a video's draft was written from", () => {
  it("names the post text alone", () => {
    expect(writtenFrom("2 eggs\n1 cup milk")).toBe("its post text");
  });

  it("names every part, in the order they were given", () => {
    expect(writtenFrom(videoSource({ post: "Noodles", heard: "Two eggs." }))).toBe(
      "its post text and what was said in it",
    );
    expect(
      writtenFrom(videoSource({ post: "Noodles", captions: "Two eggs.", screen: "1 egg" })),
    ).toBe("its post text, its captions and the words on screen");
  });

  it("names nothing when there are no words", () => {
    expect(writtenFrom(null)).toBeNull();
    expect(writtenFrom("")).toBeNull();
  });

  it("gives the words under their headings", () => {
    expect(originalParts(videoSource({ heard: "Two eggs.", screen: "1 egg" }))).toEqual([
      { label: "Said in the video", text: "Two eggs." },
      { label: "Words on screen", text: "1 egg" },
    ]);
  });

  it("keeps the words as a text file named for the video", async () => {
    const file = videoWordsFile("Said in the video:\nTwo eggs.");
    expect(file.name).toBe(VIDEO_WORDS_FILE);
    expect(file.type).toMatch(/^text\/plain/);
    expect(await file.text()).toBe("Said in the video:\nTwo eggs.\n");
  });
});
