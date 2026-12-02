import { type FetcherCheckResponse, FetcherProbe } from "@recipeflare/schema";
import { STARTED_IN_HEADER } from "./container";

/**
 * How the rest of the Worker asks the video fetcher. Import stages get it as
 * a tool, routes from `fetcherFor()`; tests hand in a stand-in. Nothing else
 * touches the `FETCHER` binding.
 */
export type FetcherTool = {
  /** What the fetcher says about one post, without downloading it. Never throws. */
  probe(url: string): Promise<FetcherAnswer>;
};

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

/** The fetcher behind a Durable Object namespace. Exported for tests. */
export function fetcherFrom(namespace: DurableObjectNamespace): FetcherTool {
  return {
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

/** The fetcher for this install, or null when the deploy declared none. */
export function fetcherFor(env: { FETCHER?: DurableObjectNamespace }): FetcherTool | null {
  return env.FETCHER === undefined ? null : fetcherFrom(env.FETCHER);
}
