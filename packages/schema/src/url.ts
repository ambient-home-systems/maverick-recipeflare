/** Query parameters that say where a link was clicked, not what it points at. */
const TRACKING =
  /^(utm_.+|fbclid|gclid|dclid|msclkid|igshid|igsh|mc_cid|mc_eid|ref_src|_hsenc|_hsmi)$/i;

/**
 * A web address in the one form the app stores and compares: the host in
 * lowercase, no fragment, no tracking parameters. Two links to the same recipe
 * page then compare equal, which is how a second import of a page is noticed.
 *
 * A link to a video on one of the platforms is the video's own address
 * instead, so that a Short and its watch page are one video.
 *
 * Returns the text unchanged if it is not an address.
 */
export function canonicalUrl(text: string): string {
  // A video has one address however it was linked to (`canonicalVideo()`).
  const video = canonicalVideo(text);
  if (video !== null) {
    return video;
  }
  let url: URL;
  try {
    url = new URL(text.trim());
  } catch {
    return text;
  }
  url.hash = "";
  for (const name of [...url.searchParams.keys()]) {
    if (TRACKING.test(name)) {
      url.searchParams.delete(name);
    }
  }
  // `URL` lowercases the host itself and leaves the path as written.
  return url.toString();
}

/** The video platforms the app imports from (docs/phase-3-plan.md §4.1). */
export const VIDEO_PLATFORMS = ["tiktok", "instagram", "youtube", "facebook"] as const;
export type VideoPlatform = (typeof VIDEO_PLATFORMS)[number];

/**
 * A link to a video on one of the platforms. `id` is the video's own ID on
 * its platform, or null for a short link (`vm.tiktok.com/…`, `fb.watch/…`, a
 * share link) whose video is known only once it is followed.
 */
export type VideoLink = { platform: VideoPlatform; id: string | null };

const isOn = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`);

/** A video ID or short code as the platforms write them: letters, digits, `-` and `_`. */
const CODE = /^[A-Za-z0-9_-]{3,64}$/;
const DIGITS = /^\d{5,30}$/;

function tiktok(host: string, parts: string[]): VideoLink | null {
  if (host === "vm.tiktok.com" || host === "vt.tiktok.com") {
    return parts[0] && CODE.test(parts[0]) ? { platform: "tiktok", id: null } : null;
  }
  // /@who/video/ID, /@who/photo/ID (a post of pictures), /v/ID.html, /t/CODE (a share link)
  if (parts[0]?.startsWith("@") && (parts[1] === "video" || parts[1] === "photo")) {
    return parts[2] && DIGITS.test(parts[2]) ? { platform: "tiktok", id: parts[2] } : null;
  }
  if (parts[0] === "v" && parts[1]) {
    const id = parts[1].replace(/\.html$/, "");
    return DIGITS.test(id) ? { platform: "tiktok", id } : null;
  }
  if (parts[0] === "t" && parts[1] && CODE.test(parts[1])) {
    return { platform: "tiktok", id: null };
  }
  return null;
}

function instagram(parts: string[]): VideoLink | null {
  // /reel/CODE, /reels/CODE, /p/CODE, /tv/CODE, the same after a name (/who/reel/CODE),
  // and /share/… (a share link).
  // A share link's code is not the post's own: it is known only once followed.
  if (parts[0] === "share" && parts.length >= 2) {
    return { platform: "instagram", id: null };
  }
  const at = parts.findIndex((part) => ["reel", "reels", "p", "tv"].includes(part));
  if (at !== -1 && at <= 1) {
    const code = parts[at + 1];
    return code && CODE.test(code) ? { platform: "instagram", id: code } : null;
  }
  return null;
}

function youtube(host: string, parts: string[], query: URLSearchParams): VideoLink | null {
  const id = (value: string | null | undefined) =>
    value && /^[A-Za-z0-9_-]{11}$/.test(value) ? { platform: "youtube" as const, id: value } : null;
  if (host === "youtu.be") {
    return id(parts[0]);
  }
  if (parts[0] === "watch") {
    return id(query.get("v"));
  }
  if (["shorts", "live", "embed", "v"].includes(parts[0] ?? "")) {
    return id(parts[1]);
  }
  return null;
}

function facebook(host: string, parts: string[], query: URLSearchParams): VideoLink | null {
  const id = (value: string | null | undefined) =>
    value && DIGITS.test(value) ? { platform: "facebook" as const, id: value } : null;
  if (host === "fb.watch") {
    return parts[0] && CODE.test(parts[0]) ? { platform: "facebook", id: null } : null;
  }
  // /reel/ID, /watch?v=ID, /video.php?v=ID, /who/videos/ID, /who/videos/words/ID,
  // and /share/v/CODE or /share/r/CODE (share links).
  if (parts[0] === "reel") {
    return id(parts[1]);
  }
  if (parts[0] === "watch" || parts[0] === "video.php") {
    return id(query.get("v"));
  }
  const videos = parts.indexOf("videos");
  if (videos === 1) {
    return id(parts.at(-1));
  }
  if (parts[0] === "share" && (parts[1] === "v" || parts[1] === "r") && parts[2]) {
    return { platform: "facebook", id: null };
  }
  return null;
}

/**
 * Whether a link is a video on one of the platforms, which, and the video's
 * own ID. Anything else, a recipe page or a platform's profile page, is null:
 * it is imported as a page. Nothing is fetched; a short link is recognised by
 * its address alone.
 */
export function videoLink(text: string): VideoLink | null {
  let url: URL;
  try {
    url = new URL(text.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    return null;
  }
  const host = url.hostname.toLowerCase();
  const parts = url.pathname.split("/").filter((part) => part !== "");
  if (isOn(host, "tiktok.com")) {
    return tiktok(host, parts);
  }
  if (isOn(host, "instagram.com")) {
    return instagram(parts);
  }
  if (isOn(host, "youtube.com") || host === "youtu.be" || isOn(host, "youtube-nocookie.com")) {
    return youtube(host, parts, url.searchParams);
  }
  if (isOn(host, "facebook.com") || host === "fb.watch") {
    return facebook(host, parts, url.searchParams);
  }
  return null;
}

/**
 * The one address the app keeps for a video, so that the same video reached by
 * a short link, a long one or a Short is one video. Null for a link that is
 * not a video, or a short link not yet followed.
 */
export function canonicalVideo(text: string): string | null {
  const video = videoLink(text);
  if (video === null || video.id === null) {
    return null;
  }
  const { platform, id } = video;
  if (platform === "youtube") {
    return `https://www.youtube.com/watch?v=${id}`;
  }
  if (platform === "instagram") {
    // Instagram opens a reel at /p/ as well, so one form serves both.
    return `https://www.instagram.com/p/${id}/`;
  }
  if (platform === "facebook") {
    return `https://www.facebook.com/watch/?v=${id}`;
  }
  // TikTok's address names the account; keep it when the link has it.
  const url = new URL(text.trim());
  const who = url.pathname.split("/").find((part) => part.startsWith("@"));
  const kind = url.pathname.includes("/photo/") ? "photo" : "video";
  return who
    ? `https://www.tiktok.com/${who.toLowerCase()}/${kind}/${id}`
    : `https://www.tiktok.com/v/${id}.html`;
}

/**
 * A web address, written out or bare: `https://…`, `www.…`, or a name with a
 * dot before two letters or more (`example.com/recipe`). A figure such as
 * "9.2K" is not one: the part after its dot starts with a digit. Nor is an
 * account's handle, "@a.cook".
 */
const LINK =
  /\bhttps?:\/\/\S*|\bwww\.\S+|(?<![@\w.-])(?:[a-z0-9][a-z0-9-]*\.)+[a-z]{2,}\b(?:\/\S*)?/gi;

/**
 * Text with every web address in it written as "[link]": for words that leave
 * the app, such as the gate run's table, which may end up somewhere public. A
 * post's text, kept as a bookmark's title, can name its recipe's site.
 */
export function withoutLinks(text: string): string {
  return text.replace(LINK, "[link]");
}
