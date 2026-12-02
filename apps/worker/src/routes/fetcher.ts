import { FetcherCheckRequest, type FetcherCheckResponse } from "@recipeflare/schema";
import { Hono } from "hono";
import type { AppEnv } from "../auth/types";
import { type FetcherTool, fetcherFor } from "../fetcher";
import { errorBody, jsonBody } from "../http";

/** What the check answers when this install has no fetcher at all. */
const NONE: FetcherCheckResponse = {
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
 * what it can see of one post, from Cloudflare's network, and keeps nothing.
 * It starts the Container if it is asleep, which is billed.
 */
export const fetcherRoutes = (tool?: FetcherTool | null) =>
  new Hono<AppEnv>().post("/check", jsonBody(FetcherCheckRequest), async (c) => {
    if (c.get("member").role !== "owner") {
      return c.json(errorBody("forbidden", "Only the owner can check the video fetcher"), 403);
    }
    const fetcher = tool === undefined ? fetcherFor(c.env) : tool;
    const answer = fetcher === null ? NONE : await fetcher.probe(c.req.valid("json").url);
    return c.json(answer);
  });
