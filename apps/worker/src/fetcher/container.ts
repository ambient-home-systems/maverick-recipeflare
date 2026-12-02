import { DurableObject } from "cloudflare:workers";

/**
 * The Durable Object that owns the video fetcher's Container
 * (docs/phase-3-plan.md §5.2). It starts the Container when asked, waits until
 * the program inside answers, passes the request on, and lets the Container
 * sleep after a while with nothing to do. There is one: every request goes to
 * the instance named `fetcher`, which takes requests side by side.
 *
 * Where there is no Container (`pnpm dev`, the tests, an install whose deploy
 * built none) it answers 503 with `fetcher_unavailable`, and the Worker reads
 * that as "no fetcher here".
 */

/** The port the program listens on (`services/fetcher`, `PORT`). */
const PORT = 8080;

/** How long to wait for the program to answer after a start: yt-dlp's upgrade, then Node. */
const READY_MS = 90_000;

/** Between two looks at whether it has started. */
const POLL_MS = 500;

/** How long the Container stays up with nothing to do. It is billed while up. */
export const IDLE_MS = 2 * 60_000;

/** Says how long the Worker waited for the Container to start, in milliseconds. */
export const STARTED_IN_HEADER = "x-fetcher-started-in";

export const UNAVAILABLE = "fetcher_unavailable";

function unavailable(message: string): Response {
  return Response.json({ error: { code: UNAVAILABLE, message } }, { status: 503 });
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export class Fetcher extends DurableObject<Env> {
  /** A start under way, so that requests arriving together share it. */
  private starting: Promise<number | null> | null = null;

  override async fetch(request: Request): Promise<Response> {
    const container = this.ctx.container;
    if (container === undefined) {
      return unavailable("There is no video fetcher on this install");
    }
    let startedIn: number | null = null;
    if (!container.running) {
      this.starting ??= this.start(container).finally(() => {
        this.starting = null;
      });
      startedIn = await this.starting;
      if (startedIn === null) {
        return unavailable("The video fetcher did not start");
      }
    }
    await container.setInactivityTimeout(IDLE_MS);
    const url = new URL(request.url);
    const answer = await container
      .getTcpPort(PORT)
      .fetch(new Request(`http://fetcher${url.pathname}`, request));
    if (startedIn === null) {
      return answer;
    }
    const headers = new Headers(answer.headers);
    headers.set(STARTED_IN_HEADER, String(startedIn));
    return new Response(answer.body, { status: answer.status, headers });
  }

  /** Starts the Container and waits for its program. The time it took, or null if it never answered. */
  private async start(container: Container): Promise<number | null> {
    const image = container.images.base;
    if (image === undefined) {
      console.error("fetcher: the deploy gave the Container no image");
      return null;
    }
    const began = Date.now();
    try {
      // The Instagram cookies, when the owner added them (decision 4 of the plan), go
      // in as the Container starts; a change takes effect at its next start.
      const cookies = (this.env as Env & { INSTAGRAM_COOKIES?: string }).INSTAGRAM_COOKIES;
      container.start({
        image,
        enableInternet: true,
        instance: "basic",
        env: cookies ? { INSTAGRAM_COOKIES: cookies } : {},
      });
    } catch (error) {
      console.error("fetcher: the Container would not start", error);
      return null;
    }
    // The program is not ready when start() returns; it answers /health once it is.
    while (Date.now() - began < READY_MS) {
      try {
        const health = await container.getTcpPort(PORT).fetch("http://fetcher/health");
        if (health.ok) {
          return Date.now() - began;
        }
      } catch {
        // Not listening yet.
      }
      await pause(POLL_MS);
    }
    console.error(`fetcher: no answer ${READY_MS / 1000} seconds after starting`);
    return null;
  }
}
