import {
  type Asset,
  Cookbook,
  type CookbookInput,
  type CookbookSearch,
  type CookbookUpdate,
  type FieldIssue,
  type MadeIt,
  type MadeItInput,
  type Member,
  type MineInput,
  type MineResponse,
  newId,
  type RecipeComment,
  slugify,
} from "@recipeflare/schema";
import { eq, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { drizzle } from "drizzle-orm/d1";
import { isForeignKey, isUnique } from "./lists";
import { type MarkRow, marksColumns, marksOf } from "./marks";
import { cookbooks, madeIt, memberRecipes, recipeComments } from "./schema";

/**
 * What a household keeps beside its recipes (Phase 5 plan, §4): each member's
 * favourites and ratings, comments, the made-it timeline and cookbooks.
 *
 * None of it is part of a recipe. Nothing here changes a recipe's row, its
 * version or its search text, and a recipe's save touches none of it.
 */

type Statements = [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]];

/** Who is asking: their ID, and whether they are the owner. */
export type Asker = Pick<Member, "id" | "role">;

export type CollectionResult<T> =
  | { ok: true; value: T }
  | { ok: false; reason: "not_found" }
  /** Only the one who wrote it (or, to delete it, the owner) may. */
  | { ok: false; reason: "forbidden" }
  /** The name is taken by `existingId`. */
  | { ok: false; reason: "duplicate"; existingId: string }
  | { ok: false; reason: "invalid"; issues: FieldIssue[] };

const NOT_FOUND = { ok: false, reason: "not_found" } as const;
const FORBIDDEN = { ok: false, reason: "forbidden" } as const;

const recipeExists = (id: string) => sql`SELECT r.id FROM recipes AS r WHERE r.id = ${id}`;

// --- Favourites and ratings ---

/**
 * Sets the asking member's favourite, rating or both on a recipe, and nothing
 * else: the recipe's row is not touched, so its version stays as it was. One
 * batch writes the mark and reads the household's ratings back.
 */
export async function setMine(
  db: D1Database,
  recipeId: string,
  memberId: string,
  input: MineInput,
): Promise<CollectionResult<MineResponse>> {
  const orm = drizzle(db);
  const updatedAt = new Date().toISOString();
  const changes = {
    updatedAt,
    ...(input.favourite === undefined ? {} : { favourite: input.favourite }),
    ...(input.rating === undefined ? {} : { rating: input.rating }),
  };
  try {
    const [, marks] = await orm.batch([
      orm
        .insert(memberRecipes)
        .values({
          memberId,
          recipeId,
          favourite: input.favourite ?? false,
          rating: input.rating ?? null,
          updatedAt,
        })
        .onConflictDoUpdate({
          target: [memberRecipes.memberId, memberRecipes.recipeId],
          set: changes,
        }),
      orm.all<MarkRow>(sql`SELECT ${marksColumns(sql`${recipeId}`, memberId)}`),
    ]);
    const row = marks[0];
    if (!row) {
      return NOT_FOUND;
    }
    const { mine, ratings } = marksOf(row);
    return { ok: true, value: { mine, ratings } };
  } catch (error) {
    // The recipe is not there (or went while this was asked).
    if (isForeignKey(error)) {
      return NOT_FOUND;
    }
    throw error;
  }
}

// --- Comments ---

type CommentRow = {
  id: string;
  recipe_id: string;
  member_id: string;
  member_name: string;
  text: string;
  created_at: string;
  updated_at: string;
};

const COMMENTS = sql`SELECT c.id, c.recipe_id, c.member_id, w.display_name AS member_name,
                            c.text, c.created_at, c.updated_at
                     FROM recipe_comments AS c JOIN members AS w ON w.id = c.member_id`;

const comment = (row: CommentRow): RecipeComment => ({
  id: row.id,
  recipeId: row.recipe_id,
  member: { id: row.member_id, displayName: row.member_name },
  text: row.text,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

const oneComment = (id: string) => sql`${COMMENTS} WHERE c.id = ${id}`;

/** A recipe's comments, oldest first. Null when there is no such recipe. */
export async function listComments(
  db: D1Database,
  recipeId: string,
): Promise<RecipeComment[] | null> {
  const orm = drizzle(db);
  const [found, rows] = await orm.batch([
    orm.all<{ id: string }>(recipeExists(recipeId)),
    orm.all<CommentRow>(
      sql`${COMMENTS} WHERE c.recipe_id = ${recipeId} ORDER BY c.created_at, c.id`,
    ),
  ]);
  return found[0] ? rows.map(comment) : null;
}

export async function addComment(
  db: D1Database,
  recipeId: string,
  memberId: string,
  text: string,
): Promise<CollectionResult<RecipeComment>> {
  const orm = drizzle(db);
  const id = newId();
  const now = new Date().toISOString();
  try {
    const [, rows] = await orm.batch([
      orm
        .insert(recipeComments)
        .values({ id, recipeId, memberId, text, createdAt: now, updatedAt: now }),
      orm.all<CommentRow>(oneComment(id)),
    ]);
    return rows[0] ? { ok: true, value: comment(rows[0]) } : NOT_FOUND;
  } catch (error) {
    if (isForeignKey(error)) {
      return NOT_FOUND;
    }
    throw error;
  }
}

/** Only the one who wrote a comment changes its words. */
export async function updateComment(
  db: D1Database,
  id: string,
  asker: Asker,
  text: string,
): Promise<CollectionResult<RecipeComment>> {
  const orm = drizzle(db);
  const [current] = await orm.all<CommentRow>(oneComment(id));
  if (!current) {
    return NOT_FOUND;
  }
  if (current.member_id !== asker.id) {
    return FORBIDDEN;
  }
  const updatedAt = new Date().toISOString();
  await orm
    .update(recipeComments)
    .set({ text, updatedAt })
    .where(sql`${recipeComments.id} = ${id} AND ${recipeComments.memberId} = ${asker.id}`);
  return { ok: true, value: comment({ ...current, text, updated_at: updatedAt }) };
}

/** The one who wrote a comment deletes it, and the owner may delete any. */
export async function deleteComment(
  db: D1Database,
  id: string,
  asker: Asker,
): Promise<CollectionResult<null>> {
  const orm = drizzle(db);
  const [current] = await orm.all<{ member_id: string }>(
    sql`SELECT c.member_id FROM recipe_comments AS c WHERE c.id = ${id}`,
  );
  if (!current) {
    return NOT_FOUND;
  }
  if (current.member_id !== asker.id && asker.role !== "owner") {
    return FORBIDDEN;
  }
  await orm.delete(recipeComments).where(eq(recipeComments.id, id));
  return { ok: true, value: null };
}

// --- Made it ---

type MadeRow = {
  id: string;
  recipe_id: string;
  member_id: string;
  member_name: string;
  made_on: string;
  note: string;
  created_at: string;
  updated_at: string;
  photo_id: string | null;
  photo_role: string | null;
  photo_position: number | null;
  photo_content_type: string | null;
  photo_size_bytes: number | null;
  photo_width: number | null;
  photo_height: number | null;
  photo_has_variants: number | null;
  photo_original_filename: string | null;
  photo_created_at: string | null;
};

// Columns that share a name across the joined tables are named apart, since a
// batch gives rows keyed by column name.
const ENTRIES = sql`SELECT d.id, d.recipe_id, d.member_id, w.display_name AS member_name,
                           d.made_on, d.note, d.created_at, d.updated_at,
                           a.id AS photo_id, a.role AS photo_role, a.position AS photo_position,
                           a.content_type AS photo_content_type, a.size_bytes AS photo_size_bytes,
                           a.width AS photo_width, a.height AS photo_height,
                           a.has_variants AS photo_has_variants,
                           a.original_filename AS photo_original_filename,
                           a.created_at AS photo_created_at
                    FROM made_it AS d
                    JOIN members AS w ON w.id = d.member_id
                    LEFT JOIN assets AS a ON a.made_it_id = d.id`;

const oneEntry = (id: string) => sql`${ENTRIES} WHERE d.id = ${id}`;

function entry(row: MadeRow): MadeIt {
  const photo: Asset | null =
    row.photo_id === null
      ? null
      : {
          id: row.photo_id,
          role: "made",
          position: row.photo_position ?? 0,
          contentType: row.photo_content_type ?? "",
          sizeBytes: row.photo_size_bytes ?? 0,
          width: row.photo_width,
          height: row.photo_height,
          hasVariants: Boolean(row.photo_has_variants),
          originalFilename: row.photo_original_filename,
          createdAt: row.photo_created_at ?? row.created_at,
        };
  return {
    id: row.id,
    recipeId: row.recipe_id,
    member: { id: row.member_id, displayName: row.member_name },
    madeOn: row.made_on,
    note: row.note,
    photo,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

type PhotoRow = {
  id: string;
  role: string;
  recipe_id: string | null;
  import_job_id: string | null;
  made_it_id: string | null;
};

const photoRow = (id: string) =>
  sql`SELECT a.id, a.role, a.recipe_id, a.import_job_id, a.made_it_id FROM assets AS a WHERE a.id = ${id}`;

const PHOTO_GONE: CollectionResult<never> = {
  ok: false,
  reason: "invalid",
  issues: [{ path: ["photoId"], message: "This photo is no longer there" }],
};

/**
 * Whether an upload may become this entry's photo: a photo of the dish (role
 * `made`) that nothing has yet, or that this entry already has.
 */
const mayAttach = (photo: PhotoRow | undefined, entryId: string) =>
  photo?.role === "made" &&
  photo.import_job_id === null &&
  ((photo.recipe_id === null && photo.made_it_id === null) || photo.made_it_id === entryId);

/** Gives a photo to an entry, and to its recipe, so that it goes with either. */
const attachPhoto = (photoId: string, entryId: string, recipeId: string) =>
  sql`UPDATE assets SET recipe_id = ${recipeId}, made_it_id = ${entryId}
      WHERE id = ${photoId} AND role = 'made'
        AND ((recipe_id IS NULL AND made_it_id IS NULL) OR made_it_id = ${entryId})`;

/** A recipe's timeline, newest first. Null when there is no such recipe. */
export async function listMade(db: D1Database, recipeId: string): Promise<MadeIt[] | null> {
  const orm = drizzle(db);
  const [found, rows] = await orm.batch([
    orm.all<{ id: string }>(recipeExists(recipeId)),
    orm.all<MadeRow>(
      sql`${ENTRIES} WHERE d.recipe_id = ${recipeId}
          ORDER BY d.made_on DESC, d.created_at DESC, d.id DESC`,
    ),
  ]);
  return found[0] ? rows.map(entry) : null;
}

export async function addMade(
  db: D1Database,
  recipeId: string,
  memberId: string,
  input: MadeItInput,
): Promise<CollectionResult<MadeIt>> {
  const orm = drizzle(db);
  const id = newId();
  if (input.photoId) {
    const [photo] = await orm.all<PhotoRow>(photoRow(input.photoId));
    if (!mayAttach(photo, id)) {
      return PHOTO_GONE;
    }
  }
  const now = new Date().toISOString();
  try {
    const results = await orm.batch([
      orm.insert(madeIt).values({
        id,
        recipeId,
        memberId,
        madeOn: input.madeOn,
        note: input.note,
        createdAt: now,
        updatedAt: now,
      }),
      ...(input.photoId ? [orm.run(attachPhoto(input.photoId, id, recipeId))] : []),
      orm.all<MadeRow>(oneEntry(id)),
    ] as Statements);
    const rows = results.at(-1) as MadeRow[];
    const row = rows[0];
    if (!row) {
      return NOT_FOUND;
    }
    // Taken by something else between the check and the write: say so, and keep no entry.
    if (input.photoId && row.photo_id !== input.photoId) {
      await orm.delete(madeIt).where(eq(madeIt.id, id));
      return PHOTO_GONE;
    }
    return { ok: true, value: entry(row) };
  } catch (error) {
    if (isForeignKey(error)) {
      return NOT_FOUND;
    }
    throw error;
  }
}

/** What a change to an entry did: the entry as it is, and the photo it let go of, if any. */
export type MadeChange = { entry: MadeIt; removedAssetIds: string[] };

/**
 * Only the one who made an entry changes it. A photo it had and no longer
 * names is deleted.
 */
export async function updateMade(
  db: D1Database,
  id: string,
  asker: Asker,
  input: MadeItInput,
): Promise<CollectionResult<MadeChange>> {
  const orm = drizzle(db);
  const [[current], [photo]] = await orm.batch([
    orm.all<MadeRow>(oneEntry(id)),
    orm.all<PhotoRow>(photoRow(input.photoId ?? "")),
  ]);
  if (!current) {
    return NOT_FOUND;
  }
  if (current.member_id !== asker.id) {
    return FORBIDDEN;
  }
  if (input.photoId && !mayAttach(photo, id)) {
    return PHOTO_GONE;
  }

  const letGo = current.photo_id !== null && current.photo_id !== input.photoId;
  const updatedAt = new Date().toISOString();
  const results = await orm.batch([
    orm
      .update(madeIt)
      .set({ madeOn: input.madeOn, note: input.note, updatedAt })
      .where(eq(madeIt.id, id)),
    // The old photo goes before the new one comes: an entry has one.
    ...(letGo ? [orm.run(sql`DELETE FROM assets WHERE id = ${current.photo_id}`)] : []),
    ...(input.photoId ? [orm.run(attachPhoto(input.photoId, id, current.recipe_id))] : []),
    orm.all<MadeRow>(oneEntry(id)),
  ] as Statements);
  const row = (results.at(-1) as MadeRow[])[0];
  if (!row) {
    return NOT_FOUND;
  }
  return {
    ok: true,
    value: {
      entry: entry(row),
      removedAssetIds: letGo && current.photo_id ? [current.photo_id] : [],
    },
  };
}

/**
 * The one who made an entry deletes it, and the owner may delete any. Its
 * photo's row goes with it; the route deletes the file.
 */
export async function deleteMade(
  db: D1Database,
  id: string,
  asker: Asker,
): Promise<CollectionResult<{ removedAssetIds: string[] }>> {
  const orm = drizzle(db);
  const [current] = await orm.all<MadeRow>(oneEntry(id));
  if (!current) {
    return NOT_FOUND;
  }
  if (current.member_id !== asker.id && asker.role !== "owner") {
    return FORBIDDEN;
  }
  await orm.delete(madeIt).where(eq(madeIt.id, id));
  return { ok: true, value: { removedAssetIds: current.photo_id ? [current.photo_id] : [] } };
}

// --- Cookbooks ---

/** An organizer or a food as a cookbook keeps it: by ID, and by the name it had when saved. */
type KeptRef = { id: string; name: string };

/** The search a cookbook keeps (the `search` column). */
type KeptSearch = {
  q: string;
  category: KeptRef | null;
  tags: KeptRef[];
  tools: KeptRef[];
  foods: KeptRef[];
  favourites: boolean;
  minRating: number | null;
  sort: CookbookSearch["sort"];
};

type OrganizerRow = { id: string; kind: string; name: string; slug: string };
type FoodRow = { id: string; name: string };

type CookbookRow = {
  id: string;
  name: string;
  slug: string;
  search: string;
  position: number;
  created_at: string;
  updated_at: string;
};

const COOKBOOKS = sql`SELECT k.id, k.name, k.slug, k.search, k.position, k.created_at, k.updated_at
                      FROM cookbooks AS k`;

const inJson = (column: ReturnType<typeof sql.raw>, ids: readonly string[]) =>
  sql`${column} IN (SELECT value FROM json_each(${JSON.stringify(ids)}))`;

const organizersIn = (ids: readonly string[]) =>
  sql`SELECT o.id, o.kind, o.name, o.slug FROM organizers AS o WHERE ${inJson(sql.raw("o.id"), ids)}`;
const foodsIn = (ids: readonly string[]) =>
  sql`SELECT f.id, f.name FROM foods AS f WHERE ${inJson(sql.raw("f.id"), ids)}`;

/** Every organizer and food a kept search names. */
function namedIds(search: KeptSearch) {
  return {
    organizers: [
      ...(search.category ? [search.category.id] : []),
      ...search.tags.map((ref) => ref.id),
      ...search.tools.map((ref) => ref.id),
    ],
    foods: search.foods.map((ref) => ref.id),
  };
}

/**
 * A kept search as it stands now: each organizer and food by its current name,
 * and the names of those since deleted, which the cookbook has lost.
 */
function resolve(
  kept: KeptSearch,
  organizers: Map<string, OrganizerRow>,
  foods: Map<string, FoodRow>,
): { search: CookbookSearch; lost: string[] } {
  const lost: string[] = [];
  const organizer = (kind: string) => (ref: KeptRef) => {
    const found = organizers.get(ref.id);
    if (found?.kind === kind) {
      return [{ id: found.id, name: found.name, slug: found.slug }];
    }
    lost.push(ref.name);
    return [];
  };
  const food = (ref: KeptRef) => {
    const found = foods.get(ref.id);
    if (found) {
      return [{ id: found.id, name: found.name }];
    }
    lost.push(ref.name);
    return [];
  };
  const search: CookbookSearch = {
    q: kept.q,
    category: kept.category ? (organizer("category")(kept.category)[0] ?? null) : null,
    tags: kept.tags.flatMap(organizer("tag")),
    tools: kept.tools.flatMap(organizer("tool")),
    foods: kept.foods.flatMap(food),
    favourites: kept.favourites,
    minRating: kept.minRating as CookbookSearch["minRating"],
    sort: kept.sort,
  };
  return { search, lost };
}

function cookbook(
  row: CookbookRow,
  organizers: Map<string, OrganizerRow>,
  foods: Map<string, FoodRow>,
): Cookbook {
  const { search, lost } = resolve(JSON.parse(row.search) as KeptSearch, organizers, foods);
  return Cookbook.parse({
    id: row.id,
    name: row.name,
    slug: row.slug,
    position: row.position,
    search,
    lost,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  });
}

const byId = <T extends { id: string }>(rows: readonly T[]) =>
  new Map(rows.map((row) => [row.id, row]));

/** Every cookbook, in the household's order. */
export async function listCookbooks(db: D1Database): Promise<Cookbook[]> {
  const orm = drizzle(db);
  const rows = await orm.all<CookbookRow>(sql`${COOKBOOKS} ORDER BY k.position, k.name, k.id`);
  if (rows.length === 0) {
    return [];
  }
  const named = rows.map((row) => namedIds(JSON.parse(row.search) as KeptSearch));
  const [organizers, foods] = await orm.batch([
    orm.all<OrganizerRow>(organizersIn(named.flatMap((ids) => ids.organizers))),
    orm.all<FoodRow>(foodsIn(named.flatMap((ids) => ids.foods))),
  ]);
  const organizerMap = byId(organizers);
  const foodMap = byId(foods);
  return rows.map((row) => cookbook(row, organizerMap, foodMap));
}

/**
 * Turns a search as sent into what is kept: each ID checked against the
 * household's lists, of the right kind, and kept with its name. An ID that is
 * not there is a refusal on its field.
 */
function keep(
  input: CookbookInput["search"],
  organizers: Map<string, OrganizerRow>,
  foods: Map<string, FoodRow>,
): { ok: true; search: KeptSearch } | { ok: false; issues: FieldIssue[] } {
  const issues: FieldIssue[] = [];
  const organizer =
    (kind: string, field: string) =>
    (id: string, index?: number): KeptRef[] => {
      const found = organizers.get(id);
      if (found?.kind === kind) {
        return [{ id, name: found.name }];
      }
      issues.push({
        path: ["search", field, ...(index === undefined ? [] : [index])],
        message: `There is no such ${kind}`,
      });
      return [];
    };
  const search: KeptSearch = {
    q: input.q,
    category: input.categoryId
      ? (organizer("category", "categoryId")(input.categoryId)[0] ?? null)
      : null,
    tags: input.tagIds.flatMap((id, index) => organizer("tag", "tagIds")(id, index)),
    tools: input.toolIds.flatMap((id, index) => organizer("tool", "toolIds")(id, index)),
    foods: input.foodIds.flatMap((id, index) => {
      const found = foods.get(id);
      if (found) {
        return [{ id, name: found.name }];
      }
      issues.push({ path: ["search", "foodIds", index], message: "There is no such food" });
      return [];
    }),
    favourites: input.favourites,
    minRating: input.minRating,
    sort: input.sort,
  };
  return issues.length > 0 ? { ok: false, issues } : { ok: true, search };
}

/** The reads a cookbook's save makes first: the lists its search names, and a cookbook with its slug. */
function readsForSave(
  orm: ReturnType<typeof drizzle>,
  input: CookbookInput,
  slug: string,
  id: string | null,
) {
  const organizerIds = [
    ...(input.search.categoryId ? [input.search.categoryId] : []),
    ...input.search.tagIds,
    ...input.search.toolIds,
  ];
  return [
    orm.all<OrganizerRow>(organizersIn(organizerIds)),
    orm.all<FoodRow>(foodsIn(input.search.foodIds)),
    orm.all<{ id: string }>(
      sql`SELECT k.id FROM cookbooks AS k WHERE k.slug = ${slug} AND k.id <> ${id ?? ""}`,
    ),
  ] as const;
}

/** New cookbooks go at the end. */
export async function createCookbook(
  db: D1Database,
  input: CookbookInput,
  memberId: string,
): Promise<CollectionResult<Cookbook>> {
  const orm = drizzle(db);
  const slug = slugify(input.name);
  const [organizers, foods, clashes] = await orm.batch(readsForSave(orm, input, slug, null));
  if (clashes[0]) {
    return { ok: false, reason: "duplicate", existingId: clashes[0].id };
  }
  const organizerMap = byId(organizers);
  const foodMap = byId(foods);
  const kept = keep(input.search, organizerMap, foodMap);
  if (!kept.ok) {
    return { ok: false, reason: "invalid", issues: kept.issues };
  }

  const id = newId();
  const now = new Date().toISOString();
  try {
    const [, rows] = await orm.batch([
      orm.insert(cookbooks).values({
        id,
        name: input.name,
        slug,
        search: JSON.stringify(kept.search),
        position: sql`(SELECT COALESCE(MAX(position), -1) + 1 FROM cookbooks)`,
        createdBy: memberId,
        createdAt: now,
        updatedAt: now,
      }),
      orm.all<CookbookRow>(sql`${COOKBOOKS} WHERE k.id = ${id}`),
    ]);
    const row = rows[0];
    if (!row) {
      throw new Error("A cookbook just made could not be read back");
    }
    return { ok: true, value: cookbook(row, organizerMap, foodMap) };
  } catch (error) {
    const winner = isUnique(error)
      ? (
          await orm.all<{ id: string }>(sql`SELECT k.id FROM cookbooks AS k WHERE k.slug = ${slug}`)
        )[0]
      : undefined;
    if (!winner) {
      throw error;
    }
    return { ok: false, reason: "duplicate", existingId: winner.id };
  }
}

/**
 * Renames a cookbook, changes its search, or moves it: the others are
 * numbered again around it, from nought, so the order has no gaps.
 */
export async function updateCookbook(
  db: D1Database,
  id: string,
  input: CookbookUpdate,
): Promise<CollectionResult<Cookbook>> {
  const orm = drizzle(db);
  const slug = slugify(input.name);
  const [organizers, foods, clashes, order] = await orm.batch([
    ...readsForSave(orm, input, slug, id),
    orm.all<{ id: string; position: number }>(
      sql`SELECT k.id, k.position FROM cookbooks AS k ORDER BY k.position, k.name, k.id`,
    ),
  ]);
  if (!order.some((row) => row.id === id)) {
    return NOT_FOUND;
  }
  if (clashes[0]) {
    return { ok: false, reason: "duplicate", existingId: clashes[0].id };
  }
  const organizerMap = byId(organizers);
  const foodMap = byId(foods);
  const kept = keep(input.search, organizerMap, foodMap);
  if (!kept.ok) {
    return { ok: false, reason: "invalid", issues: kept.issues };
  }

  const others = order.filter((row) => row.id !== id).map((row) => row.id);
  const ids = [...others];
  ids.splice(Math.min(input.position, others.length), 0, id);
  const moved = ids.flatMap((cookbookId, position) =>
    cookbookId !== id && order.find((row) => row.id === cookbookId)?.position !== position
      ? [orm.update(cookbooks).set({ position }).where(eq(cookbooks.id, cookbookId))]
      : [],
  );

  const updatedAt = new Date().toISOString();
  try {
    const results = await orm.batch([
      orm
        .update(cookbooks)
        .set({
          name: input.name,
          slug,
          search: JSON.stringify(kept.search),
          position: ids.indexOf(id),
          updatedAt,
        })
        .where(eq(cookbooks.id, id)),
      ...moved,
      orm.all<CookbookRow>(sql`${COOKBOOKS} WHERE k.id = ${id}`),
    ] as Statements);
    const row = (results.at(-1) as CookbookRow[])[0];
    return row ? { ok: true, value: cookbook(row, organizerMap, foodMap) } : NOT_FOUND;
  } catch (error) {
    const winner = isUnique(error)
      ? (
          await orm.all<{ id: string }>(
            sql`SELECT k.id FROM cookbooks AS k WHERE k.slug = ${slug} AND k.id <> ${id}`,
          )
        )[0]
      : undefined;
    if (!winner) {
      throw error;
    }
    return { ok: false, reason: "duplicate", existingId: winner.id };
  }
}

/** Deletes a cookbook. Its recipes are untouched: it only ever named a search. */
export async function deleteCookbook(db: D1Database, id: string): Promise<boolean> {
  const removed = await drizzle(db)
    .delete(cookbooks)
    .where(eq(cookbooks.id, id))
    .returning({ id: cookbooks.id });
  return removed.length > 0;
}
