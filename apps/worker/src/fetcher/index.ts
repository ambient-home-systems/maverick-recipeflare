import {
  type FetchedFile,
  type FetcherCheckResponse,
  FetcherDownload,
  FetcherProbe,
  type FetcherWant,
} from "@recipeflare/schema";
import { isLoopback } from "../auth/dev";
import { STARTED_IN_HEADER } from "./container";
import { standInFetcher } from "./standIn";

/**
 * How the rest of the Worker asks the video fetcher. Import stages get it as
 * a tool, routes from `fetcherFor()`; tests hand in a stand-in. Nothing else
 * touches the `FETCHER` binding.
 */
export type FetcherTool = {
  /** What the fetcher says about one post, without downloading it. Never throws. */
  probe(url: string): Promise<FetcherAnswer>;
  /**
   * Fetches what is wanted of one post and hands each file to `keep` as it
   * arrives, then lets the fetcher forget them. Never throws: a failure is an
   * answer, and a file that could not be handed over makes the whole one fail.
   */
  download(
    url: string,
    want: FetcherWant,
    keep: (file: FetchedFile, body: ArrayBuffer) => Promise<void>,
  ): Promise<FetcherDownload>;
};

/**
 * How long a download may take: inside the queue consumer's fifteen minutes,
 * and a minute more than the fetcher gives itself (`DEADLINE_MS` in
 * `services/fetcher/src/download.ts`), so that it answers before this gives up.
 * It was five minutes until 11 Dec 2026, less than the fetcher's own steps
 * could take, and a full-length video's fetch was given up on every try.
 */
export const DOWNLOAD_MS = 11 * 60_000;
/** The largest file taken from the fetcher: an hour of the audio it makes is about 22 MB. */
export const LARGEST_FILE = 64 * 1024 * 1024;

/** The fetcher's part of the owner's check: what it said, and how long it took to start. */
export type FetcherAnswer = Omit<FetcherCheckResponse, "oembed">;

/** The name of the one Durable Object that owns the Container. */
const INSTANCE = "fetcher";

/** An answer that is not one, from the Worker's side. */
function notAvailable(detail: string): FetcherAnswer {
  return {
    probe: { ok: false, ytDlp: "unknown", milliseconds: 0, reason: "unavailable", detail },
    startedIn: null,
  };
}

/** A download that did not happen, from the Worker's side. */
const downloadFailed = (reason: "unavailable" | "failed", detail: string): FetcherDownload => ({
  ok: false,
  ytDlp: "unknown",
  milliseconds: 0,
  reason,
  detail,
});

/** The fetcher behind a Durable Object namespace. Exported for tests. */
export function fetcherFrom(namespace: DurableObjectNamespace): FetcherTool {
  const stub = () => namespace.getByName(INSTANCE);
  return {
    async download(url, want, keep) {
      let response: Response;
      try {
        response = await stub().fetch("http://fetcher/fetch", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ url, ...want }),
          signal: AbortSignal.timeout(DOWNLOAD_MS),
        });
      } catch (error) {
        console.error("fetcher: could not be reached", error);
        return downloadFailed("unavailable", "The video fetcher could not be reached");
      }
      if (response.status === 503) {
        return downloadFailed(
          "unavailable",
          "The video fetcher is not available, or did not start",
        );
      }
      const parsed = FetcherDownload.safeParse(await response.json().catch(() => null));
      if (!parsed.success) {
        return downloadFailed(
          "unavailable",
          `The video fetcher's answer did not fit (HTTP ${response.status})`,
        );
      }
      const answer = parsed.data;
      if (!answer.ok) {
        return answer;
      }
      try {
        for (const file of answer.files) {
          const got = await stub().fetch(`http://fetcher/files/${answer.id}/${file.name}`);
          if (!got.ok) {
            return downloadFailed("failed", `The fetcher did not hand over ${file.name}`);
          }
          const body = await got.arrayBuffer();
          if (body.byteLength > LARGEST_FILE) {
            return downloadFailed("failed", `${file.name} was larger than a file is taken`);
          }
          await keep(file, body);
        }
        return answer;
      } catch (error) {
        console.error("fetcher: a file could not be handed over", error);
        return downloadFailed("failed", "A file could not be handed over");
      } finally {
        // Whatever happened, the fetcher need not keep them.
        await stub()
          .fetch(`http://fetcher/files/${answer.id}`, { method: "DELETE" })
          .catch(() => {});
      }
    },
    async probe(url) {
      let response: Response;
      try {
        response = await namespace.getByName(INSTANCE).fetch("http://fetcher/probe", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ url }),
        });
      } catch (error) {
        console.error("fetcher: could not be reached", error);
        return notAvailable("The video fetcher could not be reached");
      }
      if (response.status === 503) {
        return notAvailable("The video fetcher is not available on this install, or did not start");
      }
      const parsed = FetcherProbe.safeParse(await response.json().catch(() => null));
      if (!parsed.success) {
        return notAvailable(`The video fetcher's answer did not fit (HTTP ${response.status})`);
      }
      const started = Number(response.headers.get(STARTED_IN_HEADER));
      return {
        probe: parsed.data,
        startedIn:
          response.headers.has(STARTED_IN_HEADER) && Number.isFinite(started) ? started : null,
      };
    },
  };
}

/**
 * The fetcher for this install, or null when the deploy declared none.
 *
 * With `FETCHER_MODE=stand-in` it is a scripted one (`standIn.ts`), for a
 * computer with no Container. `url` is the request being answered, when there
 * is one: off localhost the stand-in is refused, as the dev sign-in is, and
 * the install is taken to have no fetcher.
 */
export function fetcherFor(
  env: { FETCHER?: DurableObjectNamespace; FETCHER_MODE?: string },
  url?: string,
): FetcherTool | null {
  if (env.FETCHER_MODE?.trim() === "stand-in") {
    return url === undefined || isLoopback(new URL(url).hostname) ? standInFetcher : null;
  }
  return env.FETCHER === undefined ? null : fetcherFrom(env.FETCHER);
}
