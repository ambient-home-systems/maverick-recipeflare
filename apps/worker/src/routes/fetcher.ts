import { FetcherCheckRequest, type FetcherCheckResponse } from "@recipeflare/schema";
import { Hono } from "hono";
import type { AppEnv } from "../auth/types";
import { type FetcherAnswer, type FetcherTool, fetcherFor } from "../fetcher";
import { errorBody, jsonBody } from "../http";
import { askOembed } from "../imports/oembed";

/** What the check answers when this install has no fetcher at all. */
const NONE: FetcherAnswer = {
  probe: {
    ok: false,
    ytDlp: "unknown",
    milliseconds: 0,
    reason: "unavailable",
    detail: "There is no video fetcher on this install",
  },
  startedIn: null,
};

/**
 * `/api/v1/fetcher`. `tool` stands in for the real fetcher in tests; `null`
 * is an install with none.
 *
 * The check is the owner's (T3.1 of docs/phase-3-plan.md): it asks the fetcher
 * what it can see of one post, and the platform's oEmbed what it says of it,
 * both from Cloudflare's network, and keeps nothing. It starts the Container
 * if it is asleep, which is billed. `oembedFetch` stands in for the network in tests.
 */
export const fetcherRoutes = (tool?: FetcherTool | null, oembedFetch: typeof fetch = fetch) =>
  new Hono<AppEnv>().post("/check", jsonBody(FetcherCheckRequest), async (c) => {
    if (c.get("member").role !== "owner") {
      return c.json(errorBody("forbidden", "Only the owner can check the video fetcher"), 403);
    }
    const { url } = c.req.valid("json");
    const fetcher = tool === undefined ? fetcherFor(c.env, c.req.url) : tool;
    const [answer, oembed] = await Promise.all([
      fetcher === null ? NONE : fetcher.probe(url),
      askOembed(url, oembedFetch),
    ]);
    const body: FetcherCheckResponse = { ...answer, oembed };
    return c.json(body);
  });
