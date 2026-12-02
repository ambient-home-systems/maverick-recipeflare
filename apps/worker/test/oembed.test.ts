import { describe, expect, it } from "vitest";
import { askOembed, oembedFor } from "../src/imports/oembed";

/** A network that answers every request as `answer` says, and remembers what it was asked. */
function network(answer: (url: URL) => Response) {
  const asked: URL[] = [];
  const fetcher = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    asked.push(url);
    return answer(url);
  }) as typeof fetch;
  return { fetcher, asked };
}

describe("oembedFor", () => {
  it.each([
    ["https://www.tiktok.com/@a_cook/video/7400000000000000001", "tiktok", "www.tiktok.com/oembed"],
    ["https://vm.tiktok.com/ZMabc123/", "tiktok", "www.tiktok.com/oembed"],
    ["https://www.instagram.com/reel/C0ffee123/", "instagram", "/instagram_oembed"],
    ["https://www.facebook.com/reel/123456789", "facebook", "/oembed_video"],
    ["https://fb.watch/abcDEF/", "facebook", "/oembed_video"],
    ["https://www.facebook.com/a.cook/posts/123", "facebook", "/oembed_post"],
    ["https://youtu.be/abc", "youtube", "www.youtube.com/oembed"],
    ["https://www.youtube.com/shorts/abc", "youtube", "www.youtube.com/oembed"],
  ])("asks %s's platform, %s", (link, provider, endpoint) => {
    const target = oembedFor(new URL(link));
    expect(target?.provider).toBe(provider);
    expect(target?.url.toString()).toContain(endpoint);
    expect(target?.url.searchParams.get("url")).toBe(new URL(link).toString());
  });

  it("knows no other site, nor one that only ends in a platform's name", () => {
    expect(oembedFor(new URL("https://example.com/recipe"))).toBeNull();
    expect(oembedFor(new URL("https://nottiktok.com/video/1"))).toBeNull();
  });
});

describe("askOembed", () => {
  it("takes TikTok's caption from its title", async () => {
    const { fetcher, asked } = network(() =>
      Response.json({
        title: "Weeknight noodles #easyrecipe",
        author_name: "a_cook",
        thumbnail_url: "https://example.com/cover.jpg",
      }),
    );

    expect(await askOembed("https://www.tiktok.com/@a_cook/video/1", fetcher)).toEqual({
      provider: "tiktok",
      ok: true,
      status: 200,
      title: "Weeknight noodles #easyrecipe",
      caption: "Weeknight noodles #easyrecipe",
      picture: "https://example.com/cover.jpg",
      detail: "",
    });
    expect(asked[0]?.searchParams.get("url")).toBe("https://www.tiktok.com/@a_cook/video/1");
  });

  it("takes Instagram's caption from the words of its embed", async () => {
    const { fetcher } = network(() =>
      Response.json({
        html: '<blockquote class="instagram-media"><div><p>200 g noodles<br>2 tbsp soy &amp; ginger</p><a href="#">A post shared by a cook</a></div></blockquote><script async src="//www.instagram.com/embed.js"></script>',
      }),
    );

    const answer = await askOembed("https://www.instagram.com/reel/C0ffee/", fetcher);

    expect(answer).toMatchObject({ provider: "instagram", ok: true });
    expect(answer?.caption).toBe("200 g noodles\n2 tbsp soy & ginger\nA post shared by a cook");
  });

  it("gives no caption for YouTube, whose oEmbed has none", async () => {
    const { fetcher } = network(() => Response.json({ title: "Family chili" }));

    expect(await askOembed("https://youtu.be/abc", fetcher)).toMatchObject({
      provider: "youtube",
      title: "Family chili",
      caption: null,
    });
  });

  it("says what the platform said when it refuses", async () => {
    const { fetcher } = network(() =>
      Response.json(
        { error: { message: "(#10) This endpoint requires an access token", code: 10 } },
        { status: 400 },
      ),
    );

    expect(await askOembed("https://www.instagram.com/reel/C0ffee/", fetcher)).toMatchObject({
      provider: "instagram",
      ok: false,
      status: 400,
      detail: "The platform answered 400: (#10) This endpoint requires an access token",
    });
  });

  it("says so when the platform cannot be reached", async () => {
    const fetcher = (async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;

    expect(await askOembed("https://www.tiktok.com/@a/video/1", fetcher)).toMatchObject({
      ok: false,
      status: null,
    });
  });

  it("does not take an answer that is not JSON", async () => {
    const { fetcher } = network(() => new Response("<html>"));

    expect(await askOembed("https://www.tiktok.com/@a/video/1", fetcher)).toMatchObject({
      ok: false,
      detail: "The answer was not JSON",
    });
  });

  it("asks nothing about a link on no platform it knows", async () => {
    const { fetcher, asked } = network(() => Response.json({}));

    expect(await askOembed("https://example.com/recipe", fetcher)).toBeNull();
    expect(await askOembed("not a link", fetcher)).toBeNull();
    expect(asked).toEqual([]);
  });
});
