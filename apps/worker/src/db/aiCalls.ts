import {
  type AiLogEntry,
  type AiLogResponse,
  type AiLogSum,
  aiJobOf,
  newId,
} from "@recipeflare/schema";
import { desc, gte } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { costOf } from "../ai/cost";
import { aiCalls } from "./schema";

/**
 * The log of AI calls: written once for every call, read back added up. See
 * the `ai_calls` table. Nothing that was asked or answered ever reaches it.
 */

/** Writes one call down. */
export async function recordAiCall(db: D1Database, entry: AiLogEntry): Promise<void> {
  await drizzle(db)
    .insert(aiCalls)
    .values({ id: newId(), ...entry, detail: entry.detail?.slice(0, 500) ?? null });
}

/** How many calls the log is added up from, at most: the newest. */
const READ_AT_MOST = 5000;
const DAY_MS = 24 * 60 * 60 * 1000;

const median = (sorted: readonly number[]) =>
  sorted.length === 0 ? 0 : (sorted[Math.floor((sorted.length - 1) / 2)] ?? 0);

/**
 * The calls of the last `days` days: added up for each job and model, with
 * what they cost, the ten slowest and the ten latest that gave no answer.
 */
export async function aiLog(
  db: D1Database,
  days: number,
  now: number = Date.now(),
): Promise<AiLogResponse> {
  const since = new Date(now - days * DAY_MS).toISOString();
  const rows = await drizzle(db)
    .select()
    .from(aiCalls)
    .where(gte(aiCalls.at, since))
    .orderBy(desc(aiCalls.at))
    .limit(READ_AT_MOST);
  const entries = rows.map(({ id: _id, ...entry }) => entry as AiLogEntry);

  const groups = new Map<string, AiLogEntry[]>();
  for (const entry of entries) {
    const key = `${aiJobOf(entry)}\n${entry.model}`;
    groups.set(key, [...(groups.get(key) ?? []), entry]);
  }
  const sums: AiLogSum[] = [...groups.entries()]
    .map(([key, calls]) => {
      const [job = "", model = ""] = key.split("\n");
      const times = calls.map((call) => call.milliseconds).sort((a, b) => a - b);
      return {
        job,
        model,
        calls: calls.length,
        failed: calls.filter((call) => call.outcome !== "ok" && call.outcome !== "cut_short")
          .length,
        cutShort: calls.filter((call) => call.outcome === "cut_short").length,
        medianMs: median(times),
        slowestMs: times.at(-1) ?? 0,
        ...costOf(calls),
      };
    })
    .sort(
      (a, b) => b.calls - a.calls || a.job.localeCompare(b.job) || a.model.localeCompare(b.model),
    );

  return {
    since,
    calls: entries.length,
    sums,
    ...costOf(entries),
    slowest: [...entries].sort((a, b) => b.milliseconds - a.milliseconds).slice(0, 10),
    failures: entries
      .filter((entry) => entry.outcome !== "ok" && entry.outcome !== "cut_short")
      .slice(0, 10),
  };
}
