import { describe, expect, it } from "vitest";
import { sharedFrom, sharedLink, whatLinkIs } from "./sharedLink";

describe("the link a share hands over", () => {
  it("takes the shared url first", () => {
    expect(
      sharedLink({
        url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        text: "https://kitchen.example.com/a",
      }),
    ).toBe("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  });

  it("finds the link in the words Android puts it among", () => {
    // Invented, shaped as the apps word a share.
    expect(
      sharedLink({
        title: "Garlic noodles",
        text: "Check out this video! https://vm.tiktok.com/ZMabc123/ #noodles",
      }),
    ).toBe("https://vm.tiktok.com/ZMabc123/");
    expect(sharedLink({ text: "Look at this (https://kitchen.example.com/soup)." })).toBe(
      "https://kitchen.example.com/soup",
    );
  });

  it("looks in the title last", () => {
    expect(sharedLink({ title: "https://www.instagram.com/reel/ExAmPlE0002/" })).toBe(
      "https://www.instagram.com/reel/ExAmPlE0002/",
    );
  });

  it("has no link when nothing shared is a web address the app can import", () => {
    expect(sharedLink({})).toBeNull();
    expect(sharedLink({ text: "Just words, no link" })).toBeNull();
    expect(sharedLink({ text: "ftp://files.example.com/a javascript:alert(1)" })).toBeNull();
  });

  it("keeps only strings from the address, cut to a length", () => {
    expect(sharedFrom({ title: 7, text: ["a"], url: "  " })).toEqual({});
    expect(sharedFrom({ text: "x".repeat(5000) }).text).toHaveLength(4000);
  });
});

describe("what a shared link is", () => {
  it("names a video by its platform, and a page by its site", () => {
    expect(whatLinkIs("https://vm.tiktok.com/ZMabc123/")).toEqual({
      words: "A TikTok video",
      video: true,
    });
    expect(whatLinkIs("https://www.instagram.com/reel/ExAmPlE0002/").words).toBe(
      "An Instagram video",
    );
    expect(whatLinkIs("https://www.kitchen.example.com/soup")).toEqual({
      words: "A page on kitchen.example.com",
      video: false,
    });
  });
});
