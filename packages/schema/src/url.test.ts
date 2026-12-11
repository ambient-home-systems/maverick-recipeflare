import { describe, expect, it } from "vitest";
import { canonicalUrl, canonicalVideo, videoLink, withoutLinks } from "./url";

describe("canonicalUrl", () => {
  it("lowercases the host and leaves the path as written", () => {
    expect(canonicalUrl("https://Example.COM/Recipes/Pie")).toBe("https://example.com/Recipes/Pie");
  });

  it("drops the fragment and tracking parameters, and keeps the others in order", () => {
    expect(
      canonicalUrl("https://example.com/pie?utm_source=mail&page=2&fbclid=abc&id=7#comments"),
    ).toBe("https://example.com/pie?page=2&id=7");
  });

  it("leaves no question mark behind when every parameter was tracking", () => {
    expect(canonicalUrl("https://example.com/pie?utm_medium=social&gclid=1")).toBe(
      "https://example.com/pie",
    );
  });

  it("makes two links to the same page equal", () => {
    expect(canonicalUrl("https://EXAMPLE.com/pie?utm_campaign=x")).toBe(
      canonicalUrl(" https://example.com/pie#top "),
    );
  });

  it("returns text that is not an address unchanged", () => {
    expect(canonicalUrl("grandma's notebook")).toBe("grandma's notebook");
  });
});

// Invented IDs, shaped as each platform writes them.
const YT = "dQw4w9WgXcA";
const TT = "7400000000000000001";
const IG = "C0ffeeTin_1";
const FB = "1234567890123456";

describe("videoLink", () => {
  it.each([
    // YouTube: a watch page, a Short, a live, an embed, the short host, on phones and without www.
    [`https://www.youtube.com/watch?v=${YT}`, "youtube", YT],
    [`https://youtube.com/watch?v=${YT}&t=42s&list=PL1`, "youtube", YT],
    [`https://m.youtube.com/watch?v=${YT}`, "youtube", YT],
    [`https://www.youtube.com/shorts/${YT}?feature=share`, "youtube", YT],
    [`https://www.youtube.com/live/${YT}`, "youtube", YT],
    [`https://www.youtube.com/embed/${YT}`, "youtube", YT],
    [`https://www.youtube-nocookie.com/embed/${YT}`, "youtube", YT],
    [`https://youtu.be/${YT}?si=abc`, "youtube", YT],
    // TikTok: a video, a post of pictures, the old form, and its short links.
    [`https://www.tiktok.com/@a_cook/video/${TT}?is_from_webapp=1`, "tiktok", TT],
    [`https://m.tiktok.com/@a.cook/video/${TT}`, "tiktok", TT],
    [`https://www.tiktok.com/@a_cook/photo/${TT}`, "tiktok", TT],
    [`https://m.tiktok.com/v/${TT}.html`, "tiktok", TT],
    ["https://vm.tiktok.com/ZMabc123/", "tiktok", null],
    ["https://vt.tiktok.com/ZSabc123/", "tiktok", null],
    ["https://www.tiktok.com/t/ZTabc123/", "tiktok", null],
    // Instagram: a reel, reels, a post, IGTV, the same after a name, and a share link.
    [`https://www.instagram.com/reel/${IG}/?igsh=abc`, "instagram", IG],
    [`https://www.instagram.com/reels/${IG}/`, "instagram", IG],
    [`https://instagram.com/p/${IG}`, "instagram", IG],
    [`https://www.instagram.com/tv/${IG}/`, "instagram", IG],
    [`https://www.instagram.com/a_cook/reel/${IG}/`, "instagram", IG],
    ["https://www.instagram.com/share/reel/BAabc123", "instagram", null],
    // Facebook: a reel, a watch page, a page's video, the old form, and its short links.
    [`https://www.facebook.com/reel/${FB}`, "facebook", FB],
    [`https://www.facebook.com/watch/?v=${FB}`, "facebook", FB],
    [`https://www.facebook.com/watch?v=${FB}`, "facebook", FB],
    [`https://m.facebook.com/a.cook/videos/${FB}/`, "facebook", FB],
    [`https://www.facebook.com/a.cook/videos/easy-dinner/${FB}`, "facebook", FB],
    [`https://www.facebook.com/video.php?v=${FB}`, "facebook", FB],
    ["https://fb.watch/abcDEF123/", "facebook", null],
    ["https://www.facebook.com/share/v/1AbCdEf23/", "facebook", null],
    ["https://www.facebook.com/share/r/1AbCdEf23/", "facebook", null],
  ])("%s is a %s video", (link, platform, id) => {
    expect(videoLink(link)).toEqual({ platform, id });
  });

  it.each([
    // Recipe pages, and pages on the platforms that are not one video.
    "https://www.example.com/recipes/weeknight-noodles",
    "https://www.youtube.com/@a_cook",
    "https://www.youtube.com/watch?v=tooShort",
    "https://www.youtube.com/playlist?list=PL123",
    "https://www.tiktok.com/@a_cook",
    "https://www.tiktok.com/@a_cook/video/not-a-number",
    "https://www.instagram.com/a_cook/",
    "https://www.instagram.com/explore/tags/dinner/",
    "https://www.facebook.com/a.cook",
    "https://www.facebook.com/groups/123/posts/456",
    // A site that only ends in a platform's name, and things that are not web links.
    "https://notyoutube.com/watch?v=dQw4w9WgXcA",
    "https://youtube.com.example.net/watch?v=dQw4w9WgXcA",
    `ftp://youtu.be/${YT}`,
    "not a link",
  ])("%s is not a video", (link) => {
    expect(videoLink(link)).toBeNull();
  });
});

describe("canonicalVideo", () => {
  it("gives one address to every way of linking to a YouTube video", () => {
    const one = `https://www.youtube.com/watch?v=${YT}`;
    for (const link of [
      `https://youtu.be/${YT}?si=abc`,
      `https://www.youtube.com/shorts/${YT}`,
      `https://m.youtube.com/watch?v=${YT}&t=42s`,
      `https://www.youtube.com/embed/${YT}`,
    ]) {
      expect(canonicalVideo(link)).toBe(one);
    }
  });

  it("gives an Instagram reel and post one address", () => {
    const one = `https://www.instagram.com/p/${IG}/`;
    expect(canonicalVideo(`https://www.instagram.com/reel/${IG}/?igsh=abc`)).toBe(one);
    expect(canonicalVideo(`https://www.instagram.com/a_cook/reels/${IG}`)).toBe(one);
  });

  it("gives a Facebook reel, watch page and page video one address", () => {
    const one = `https://www.facebook.com/watch/?v=${FB}`;
    expect(canonicalVideo(`https://www.facebook.com/reel/${FB}`)).toBe(one);
    expect(canonicalVideo(`https://m.facebook.com/a.cook/videos/${FB}/`)).toBe(one);
  });

  it("keeps a TikTok's account, and drops what says where it was shared from", () => {
    expect(canonicalVideo(`https://m.tiktok.com/@A_Cook/video/${TT}?is_from_webapp=1`)).toBe(
      `https://www.tiktok.com/@a_cook/video/${TT}`,
    );
    expect(canonicalVideo(`https://www.tiktok.com/@a_cook/photo/${TT}`)).toBe(
      `https://www.tiktok.com/@a_cook/photo/${TT}`,
    );
    expect(canonicalVideo(`https://m.tiktok.com/v/${TT}.html`)).toBe(
      `https://www.tiktok.com/v/${TT}.html`,
    );
  });

  it("has nothing to give a short link not yet followed, or a page", () => {
    expect(canonicalVideo("https://vm.tiktok.com/ZMabc123/")).toBeNull();
    expect(canonicalVideo("https://www.example.com/recipes/noodles")).toBeNull();
  });

  it("is what canonicalUrl gives a video, and a page is canonical as before", () => {
    expect(canonicalUrl(`https://youtu.be/${YT}?utm_source=x`)).toBe(
      `https://www.youtube.com/watch?v=${YT}`,
    );
    expect(canonicalUrl("https://Example.com/recipe?utm_source=x#top")).toBe(
      "https://example.com/recipe",
    );
  });
});

describe("withoutLinks", () => {
  it("writes an address out, a www address and a bare site as [link]", () => {
    expect(withoutLinks("Recipe at: https://example.com/creamy-chicken")).toBe("Recipe at: [link]");
    expect(withoutLinks("Recipe at: https://exam")).toBe("Recipe at: [link]");
    expect(withoutLinks("see www.example.org/pie for more")).toBe("see [link] for more");
    expect(withoutLinks("Recipe on AtHomeCooking.com")).toBe("Recipe on [link]");
    expect(withoutLinks("full recipe: cooks.example.co.uk/pie.")).toBe("full recipe: [link]");
  });

  it("leaves figures, abbreviations and ordinary sentences alone", () => {
    const words = "9.2K views · 230 reactions. Bake 1.5 hours at 180°C, e.g. until golden. Done.";
    expect(withoutLinks(words)).toBe(words);
    expect(withoutLinks("Chocolate chip cookies 🤎 Recipe by @a.cook #baking")).toBe(
      "Chocolate chip cookies 🤎 Recipe by @a.cook #baking",
    );
  });
});
