import type { FetchRecord } from "../db/importJobs";
import { IDLE_MS } from "./container";

/**
 * What a video import's use of the fetcher's Container cost, worked out from
 * what the job asked of it (`work.fetches`, written by the runner) and the
 * published prices for the instance the fetcher runs on. Like the model calls'
 * cost in `ai/cost.ts`, nothing about it is stored, and Cloudflare's bill is
 * the last word.
 *
 * Prices from the Containers pricing page, read 3 Dec 2026: a Container is
 * billed for every 10 ms it is running, from the request that starts it until
 * it sleeps. Memory and disk are billed for what the instance has, CPU only
 * for what it uses. Workers Paid includes 25 GiB-hours of memory, 375
 * vCPU-minutes and 200 GB-hours of disk a month, which this does not take off:
 * it is what the time would cost past them.
 */

/** The `basic` instance (`wrangler.jsonc`): a quarter of a vCPU, 1 GiB of memory, 4 GB of disk. */
export const INSTANCE = { vcpu: 0.25, memoryGiB: 1, diskGB: 4 } as const;

/** Dollars a second for each unit, past what Workers Paid includes. */
export const PRICES = {
  memoryGiBSecond: 0.0000025,
  vcpuSecond: 0.00002,
  diskGBSecond: 0.00000007,
} as const;

/** Dollars a second for an instance that is up: its memory and disk, used or not. */
const UP_PER_SECOND =
  INSTANCE.memoryGiB * PRICES.memoryGiBSecond + INSTANCE.diskGB * PRICES.diskGBSecond;
/** Dollars a second for its CPU, at most: all of it, used the whole time it is at work. */
const WORKING_PER_SECOND = INSTANCE.vcpu * PRICES.vcpuSecond;

/** The Container's time for one job, and the most it can have cost. */
export type ContainerCost = {
  /** How long the Container was up for this job: at work, then waiting to sleep. */
  containerMs: number;
  /** In dollars, at most: every second of work counted as using the whole CPU. */
  containerDollars: number;
};

/**
 * The Container's time and cost for one job's fetches. Each is counted from
 * when it was asked to when it was answered (a start included), then the time
 * the Container stays up with nothing to do (`IDLE_MS`), or until the job's
 * next fetch if that came sooner. A fetch that reached no Container counts
 * nothing. Another import in the same minutes shares the waiting, so a job's
 * figure is the most it can have added.
 */
export function containerCost(fetches: readonly FetchRecord[]): ContainerCost {
  const spans = fetches
    .filter((fetch) => fetch.reached)
    .map((fetch) => {
      const end = Date.parse(fetch.at);
      return { start: end - fetch.milliseconds, end, working: fetch.milliseconds };
    })
    .filter((span) => Number.isFinite(span.end))
    .sort((a, b) => a.start - b.start);
  let working = 0;
  let waiting = 0;
  spans.forEach((span, index) => {
    working += span.working;
    const next = spans[index + 1];
    waiting += next === undefined ? IDLE_MS : Math.min(IDLE_MS, Math.max(0, next.start - span.end));
  });
  const dollars =
    ((working + waiting) / 1000) * UP_PER_SECOND + (working / 1000) * WORKING_PER_SECOND;
  return { containerMs: Math.round(working + waiting), containerDollars: dollars };
}
