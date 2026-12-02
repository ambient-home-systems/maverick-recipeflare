import type { OembedCheck, OembedProvider } from "@recipeflare/schema";
import { fetchChecked, plainText } from "./url";

/**
 * Asking a platform about a post without downloading it: its oEmbed, the
 * "caption first" step of a video import (docs/phase-3-plan.md §4.2). The
 * owner's fetcher check asks it today; the `caption` stage will (T3.3).
 *
 * Each platform's endpoint is fixed here; only the post's link is passed, as a
 * query parameter. What these endpoints give without a token was read from
 * search summaries of TikTok's and Meta's docs, not from the docs themselves:
 * this is how it is checked from Cloudflare's network.
 */

type Endpoint = { provider: OembedProvider; endpoint: string };

const on = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`);

/** The oEmbed to ask about a link, or null for a link on no platform it knows. */
export function oembedFor(link: URL): (Endpoint & { url: URL }) | null {
  const host = link.hostname.toLowerCase();
  let found: Endpoint | null = null;
  if (on(host, "tiktok.com")) {
    found = { provider: "tiktok", endpoint: "https://www.tiktok.com/oembed" };
  } else if (on(host, "instagram.com")) {
    found = {
      provider: "instagram",
      endpoint: "https://graph.facebook.com/v25.0/instagram_oembed",
    };
  } else if (on(host, "facebook.com") || on(host, "fb.watch")) {
    // A video or a reel has its own endpoint; anything else on Facebook is a post.
    const video = on(host, "fb.watch") || /\/(reel|watch|videos)\b/.test(link.pathname);
    found = {
      provider: "facebook",
      endpoint: `https://graph.facebook.com/v25.0/${video ? "oembed_video" : "oembed_post"}`,
    };
  } else if (on(host, "youtube.com") || on(host, "youtu.be")) {
    found = { provider: "youtube", endpoint: "https://www.youtube.com/oembed" };
  }
  if (found === null) {
    return null;
  }
  const url = new URL(found.endpoint);
  url.searchParams.set("url", link.toString());
  if (found.provider === "youtube") {
    url.searchParams.set("format", "json");
  }
  return { ...found, url };
}

/** The most of an oEmbed answer read: far more than any caption. */
const ANSWER_LIMIT = 512 * 1024;

const text = (value: unknown, max: number): string | null => {
  const plain = typeof value === "string" ? plainText(value, max) : "";
  return plain === "" ? null : plain;
};

/** The words of an embed's HTML, a block to a line, so that its paragraphs do not run together. */
function embedWords(html: unknown): string | null {
  if (typeof html !== "string") {
    return null;
  }
  return text(html.replace(/<\/(p|div|blockquote|li|h[1-6])\s*>/gi, "\n"), 20_000);
}

/**
 * What a platform's oEmbed says about a post, or null for a link on no
 * platform it knows. Never throws: a failure is part of the answer.
 */
export async function askOembed(link: string, fetcher: typeof fetch): Promise<OembedCheck | null> {
  let target: ReturnType<typeof oembedFor>;
  try {
    target = oembedFor(new URL(link));
  } catch {
    return null;
  }
  if (target === null) {
    return null;
  }
  const { provider, url } = target;
  const failed = (status: number | null, detail: string): OembedCheck => ({
    provider,
    ok: false,
    status,
    title: null,
    caption: null,
    picture: null,
    detail: detail.slice(0, 300),
  });

  let response: Response;
  try {
    ({ response } = await fetchChecked(url, fetcher, "application/json"));
  } catch (error) {
    return failed(
      null,
      error instanceof Error ? error.message : "The platform could not be reached",
    );
  }
  const body = await response.text().catch(() => "");
  if (!response.ok) {
    // Meta and TikTok say what went wrong in a JSON body; keep its message, if it has one.
    let said = `The platform answered ${response.status}`;
    try {
      const parsed = JSON.parse(body) as { error?: { message?: unknown }; message?: unknown };
      const message = parsed.error?.message ?? parsed.message;
      if (typeof message === "string") {
        said = `${said}: ${message}`;
      }
    } catch {
      // Not JSON: the status says enough.
    }
    return failed(response.status, said);
  }
  if (body.length > ANSWER_LIMIT) {
    return failed(response.status, "The answer was far larger than an oEmbed answer is");
  }
  let answer: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(body);
    if (parsed === null || typeof parsed !== "object") {
      throw new Error("not an object");
    }
    answer = parsed as Record<string, unknown>;
  } catch {
    return failed(response.status, "The answer was not JSON");
  }

  const title = text(answer.title, 2000);
  // TikTok puts the caption in `title`. Meta puts the post's text in the embed's HTML.
  const caption =
    provider === "tiktok" ? title : provider === "youtube" ? null : embedWords(answer.html);
  return {
    provider,
    ok: true,
    status: response.status,
    title,
    caption,
    picture: text(answer.thumbnail_url, 4000),
    detail: "",
  };
}
