import { drizzle } from "drizzle-orm/d1";
import { household } from "./schema";

/**
 * What the household has set in the app. A setting is a column of the one
 * `household` row, null until it is set; whoever reads it says what holds then.
 */

/** The set of AI models chosen in the app, by its name, or null when none was. */
export async function chosenAiProfile(db: D1Database): Promise<string | null> {
  const rows = await drizzle(db).select({ aiProfile: household.aiProfile }).from(household);
  return rows[0]?.aiProfile ?? null;
}

/** Keeps the choice. Null takes it back to never having been made. */
export async function chooseAiProfile(db: D1Database, profile: string | null): Promise<void> {
  await drizzle(db).update(household).set({ aiProfile: profile });
}
