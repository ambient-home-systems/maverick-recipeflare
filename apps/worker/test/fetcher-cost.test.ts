import { describe, expect, it } from "vitest";
import type { FetchRecord } from "../src/db/importJobs";
import { IDLE_MS } from "../src/fetcher/container";
import { containerCost, INSTANCE, PRICES } from "../src/fetcher/cost";

/** A fetch answered at `at`, having taken `milliseconds`. */
const fetched = (
  at: string,
  milliseconds: number,
  changes: Partial<FetchRecord> = {},
): FetchRecord => ({
  what: "probe",
  milliseconds,
  startedIn: null,
  reached: true,
  at,
  ...changes,
});

/** Dollars a second for the instance up, and for its whole CPU at work. */
const UP = INSTANCE.memoryGiB * PRICES.memoryGiBSecond + INSTANCE.diskGB * PRICES.diskGBSecond;
const CPU = INSTANCE.vcpu * PRICES.vcpuSecond;

describe("what a video's Container time cost", () => {
  it("is nothing when no Container was asked anything", () => {
    expect(containerCost([])).toEqual({ containerMs: 0, containerDollars: 0 });
  });

  it("counts a fetch's time, then the time the Container waits before it sleeps", () => {
    const { containerMs, containerDollars } = containerCost([
      fetched("2026-12-03T10:00:10.000Z", 10_000),
    ]);

    expect(containerMs).toBe(10_000 + IDLE_MS);
    expect(containerDollars).toBeCloseTo(130 * UP + 10 * CPU, 12);
  });

  it("counts the time between two fetches once, up to when it would have slept", () => {
    // A probe, then a download 30 s later: up the whole time between.
    expect(
      containerCost([
        fetched("2026-12-03T10:00:10.000Z", 10_000),
        fetched("2026-12-03T10:01:00.000Z", 20_000, { what: "download" }),
      ]).containerMs,
    ).toBe(10_000 + 30_000 + 20_000 + IDLE_MS);
    // A retry an hour later: it slept in between, after its two minutes.
    expect(
      containerCost([
        fetched("2026-12-03T11:00:20.000Z", 20_000, { what: "download" }),
        fetched("2026-12-03T10:00:10.000Z", 10_000),
      ]).containerMs,
    ).toBe(10_000 + IDLE_MS + 20_000 + IDLE_MS);
  });

  it("counts nothing for a fetch no Container answered", () => {
    expect(
      containerCost([
        fetched("2026-12-03T10:00:00.000Z", 50, { reached: false, failed: "unavailable" }),
      ]),
    ).toEqual({ containerMs: 0, containerDollars: 0 });
  });

  it("costs a minute at work less than a tenth of a cent past what Workers Paid includes", () => {
    // A probe that started the Container and a download: about a minute at work in all.
    const { containerDollars } = containerCost([
      fetched("2026-12-03T10:00:15.000Z", 15_000, { startedIn: 8_000 }),
      fetched("2026-12-03T10:01:00.000Z", 45_000, { what: "download" }),
    ]);
    expect(containerDollars).toBeGreaterThan(0.0004);
    expect(containerDollars).toBeLessThan(0.001);
  });
});
