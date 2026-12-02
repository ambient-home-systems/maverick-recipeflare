import {
  FetcherCheckResponse,
  type FetcherReason,
  type OembedCheck,
  type OembedProvider,
} from "@recipeflare/schema";
import { useState } from "react";
import { ApiError, api, SignedOutError } from "../api/client";
import { Button } from "../ui/Button";
import { TextField } from "../ui/Field";
import { Notice } from "../ui/Notice";

type Result = { answer: FetcherCheckResponse } | { refused: string };

/** What each reason the fetcher could not have a post means, in the owner's words. */
const REASONS: Record<FetcherReason, string> = {
  refused: "The site turned the fetcher away (a bot check, or too many requests).",
  sign_in: "The site wants a signed-in account to show this post.",
  private: "The post is private.",
  gone: "The post is gone, or the link is wrong.",
  no_video: "The post has no video: pictures, or words alone.",
  unsupported: "The fetcher does not know this site.",
  timeout: "The site took too long to answer.",
  failed: "yt-dlp failed in a way that may pass.",
  unavailable: "The fetcher is not running here.",
};

/**
 * How a caption starts and, when it is longer, how it ends: a caption that
 * stops mid-word is one a site cut short, which is what the owner checks for.
 */
export function captionEnds(caption: string): string {
  const start = `starting “${caption.slice(0, 80)}”`;
  return caption.length <= 120 ? start : `${start} and ending “${caption.slice(-40)}”`;
}

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} seconds`;

/** What the fetcher saw of the post, or why it saw nothing. */
function ProbeOutcome({ answer }: { answer: FetcherCheckResponse }) {
  const { probe, startedIn } = answer;
  const start = startedIn === null ? "" : ` It took ${seconds(startedIn)} to start.`;
  if (!probe.ok) {
    return (
      <Notice problem>
        {REASONS[probe.reason]} yt-dlp {probe.ytDlp}, after {seconds(probe.milliseconds)}.{start} It
        said: {probe.detail || "nothing"}
      </Notice>
    );
  }
  const { post } = probe;
  const captions = [...post.subtitles, ...post.autoSubtitles.map((lang) => `${lang} (made)`)];
  return (
    <Notice>
      {post.site} answered in {seconds(probe.milliseconds)}, with yt-dlp {probe.ytDlp}.{start}{" "}
      {post.caption === null
        ? "No post text."
        : `Post text of ${post.caption.length} characters, ${captionEnds(post.caption)}.`}{" "}
      {post.hasAudio ? "Audio" : "No audio"}, {post.hasVideo ? "video" : "no video"}
      {post.seconds === null ? "" : `, ${post.seconds} seconds long`}.{" "}
      {post.language === null ? "" : `In ${post.language}. `}
      {captions.length > 0
        ? `Captions on the video: ${captions.join(", ")}.`
        : "No captions on the video that yt-dlp can get."}
      {post.items === null ? "" : ` A post of ${post.items} items.`}
    </Notice>
  );
}

const PLATFORMS: Record<OembedProvider, string> = {
  tiktok: "TikTok",
  instagram: "Instagram",
  facebook: "Facebook",
  youtube: "YouTube",
};

/** What the platform's oEmbed said, asked from the Worker without downloading anything. */
function OembedOutcome({ oembed }: { oembed: OembedCheck }) {
  const who = `${PLATFORMS[oembed.provider]}'s oEmbed`;
  if (!oembed.ok) {
    return (
      <Notice problem>
        {who} did not answer{oembed.status === null ? "" : ` (${oembed.status})`}:{" "}
        {oembed.detail || "it said nothing"}
      </Notice>
    );
  }
  return (
    <Notice>
      {who} answered.{" "}
      {oembed.caption === null
        ? oembed.provider === "youtube"
          ? "It gives no post text for YouTube, only the title."
          : "No post text."
        : `Post text of ${oembed.caption.length} characters, ${captionEnds(oembed.caption)}.`}
      {oembed.picture === null ? " No picture." : " A picture."}
    </Notice>
  );
}

function Outcome({ result }: { result: Result }) {
  if ("refused" in result) {
    return <Notice problem>{result.refused}</Notice>;
  }
  return (
    <div className="flex flex-col gap-2">
      <ProbeOutcome answer={result.answer} />
      {result.answer.oembed === null ? null : <OembedOutcome oembed={result.answer.oembed} />}
    </div>
  );
}

/**
 * Asks the Worker what the video fetcher can see of one post, from
 * Cloudflare's network: T3.1 of the Phase 3 plan. For the owner. It starts the
 * fetcher's Container if it is asleep, and keeps nothing.
 */
export function FetcherCheck() {
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);

  async function check() {
    setBusy(true);
    setResult(null);
    try {
      setResult({
        answer: await api("/fetcher/check", {
          method: "POST",
          body: { url: url.trim() },
          schema: FetcherCheckResponse,
        }),
      });
    } catch (error) {
      setResult({
        refused:
          error instanceof SignedOutError
            ? "Sign in to check the video fetcher."
            : error instanceof ApiError
              ? error.message
              : "The check could not be run. The API did not answer.",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="fetcher-check" className="mx-3 mt-6 md:mx-6">
      <h2 id="fetcher-check" className="text-lg font-bold">
        Video fetcher
      </h2>
      <p className="mt-1 max-w-[60ch] text-sm">
        Asks the fetcher what it can see of one post, from Cloudflare's network, without downloading
        it. For the owner. The first check after a while starts the fetcher, which takes a little
        longer.
      </p>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <TextField
          label="Link to a post"
          value={url}
          onChange={setUrl}
          className="min-w-[16rem] flex-1"
          verbatim
        />
        <Button variant="quiet" busy={busy} onClick={check}>
          Check the video fetcher
        </Button>
      </div>
      {result ? (
        <div className="mt-3">
          <Outcome result={result} />
        </div>
      ) : null}
    </section>
  );
}
