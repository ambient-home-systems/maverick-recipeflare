import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

/**
 * The Phase 1 tables, as described in docs/implementation-plan.md §4.3.
 *
 * Conventions: IDs are text UUIDs made in the Worker; timestamps are ISO 8601
 * UTC text; booleans are integers; JSON is text, checked by the shared schema
 * on the way in and out. Enumerations that will grow (asset role, job kind,
 * job status) have no CHECK, because changing one means rebuilding the table.
 *
 * Not here, because drizzle-kit does not model them: the `recipes_fts` virtual
 * table and its triggers, and the version-guard trigger. They are hand-written
 * migrations beside the generated one.
 */

const id = () => text("id").primaryKey();
const createdAt = () => text("created_at").notNull();
const updatedAt = () => text("updated_at").notNull();

/** One row, created at first sign-in. */
export const household = sqliteTable(
  "household",
  {
    id: id(),
    singleton: integer("singleton").notNull().default(1).unique(),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    createdAt: createdAt(),
    /** The set of AI models the owner chose in the app. Null when none was: the install's own setting holds. */
    aiProfile: text("ai_profile"),
  },
  (t) => [check("household_singleton", sql`${t.singleton} = 1`)],
);

export const members = sqliteTable("members", {
  id: id(),
  /** Lowercased. Null for a member who signs in with a passkey only (Phase 6). */
  email: text("email").unique(),
  displayName: text("display_name").notNull(),
  /** `owner` or `member`. */
  role: text("role").notNull(),
  /** A disabled member cannot sign in. */
  disabledAt: text("disabled_at"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const recipes = sqliteTable(
  "recipes",
  {
    id: id(),
    slug: text("slug").notNull().unique(),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    servings: real("servings"),
    yieldQuantity: real("yield_quantity"),
    yieldUnit: text("yield_unit"),
    prepTimeSeconds: integer("prep_time_seconds"),
    cookTimeSeconds: integer("cook_time_seconds"),
    totalTimeSeconds: integer("total_time_seconds"),
    /** JSON object of schema.org nutrition keys, values as printed. */
    nutrition: text("nutrition"),
    /** "From": who or where the recipe came from. */
    sourceName: text("source_name"),
    sourceUrl: text("source_url"),
    /** Optimistic concurrency: a save must raise it by exactly one. See the version-guard trigger. */
    version: integer("version").notNull().default(1),
    createdBy: text("created_by")
      .notNull()
      .references(() => members.id, { onDelete: "restrict" }),
    updatedBy: text("updated_by")
      .notNull()
      .references(() => members.id, { onDelete: "restrict" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("recipes_updated_at_idx").on(t.updatedAt),
    index("recipes_created_at_idx").on(t.createdAt),
    index("recipes_title_idx").on(sql`${t.title} COLLATE NOCASE`),
    index("recipes_source_url_idx").on(t.sourceUrl),
  ],
);

export const labels = sqliteTable("labels", {
  id: id(),
  name: text("name").notNull(),
  nameKey: text("name_key").notNull().unique(),
  color: text("color"),
  /** Aisle order in Phase 4. */
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const foods = sqliteTable(
  "foods",
  {
    id: id(),
    name: text("name").notNull(),
    nameKey: text("name_key").notNull().unique(),
    pluralName: text("plural_name"),
    description: text("description").notNull().default(""),
    /** JSON array of strings. */
    aliases: text("aliases").notNull().default("[]"),
    labelId: text("label_id").references(() => labels.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("foods_label_id_idx").on(t.labelId)],
);

export const units = sqliteTable("units", {
  id: id(),
  name: text("name").notNull(),
  nameKey: text("name_key").notNull().unique(),
  pluralName: text("plural_name"),
  abbreviation: text("abbreviation"),
  pluralAbbreviation: text("plural_abbreviation"),
  useAbbreviation: integer("use_abbreviation", { mode: "boolean" }).notNull().default(false),
  /** Show quantities as fractions (1½ cups) instead of decimals (1.5 kg). */
  fraction: integer("fraction", { mode: "boolean" }).notNull().default(true),
  description: text("description").notNull().default(""),
  /** JSON array of strings, compared as written: "t" is a teaspoon and "T" a tablespoon. */
  aliases: text("aliases").notNull().default("[]"),
  /** `us`, `metric` or null: a line already in the measures chosen is not converted. */
  system: text("system"),
  /** With `standard_unit` (`ml` or `g`), how much one of the unit is. */
  standardQuantity: real("standard_quantity"),
  standardUnit: text("standard_unit"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** One row per ingredient line. Replaced on every save; nothing may reference these rows. */
export const recipeIngredients = sqliteTable(
  "recipe_ingredients",
  {
    id: id(),
    recipeId: text("recipe_id")
      .notNull()
      .references(() => recipes.id, { onDelete: "cascade" }),
    /** Order within the recipe, across sections. */
    position: integer("position").notNull(),
    /** Section title. Consecutive lines with the same value form one section. */
    section: text("section"),
    /** The line exactly as typed or imported. Parsing never changes it. */
    originalText: text("original_text"),
    quantity: real("quantity"),
    unitId: text("unit_id").references(() => units.id, { onDelete: "restrict" }),
    foodId: text("food_id").references(() => foods.id, { onDelete: "restrict" }),
    note: text("note").notNull().default(""),
  },
  (t) => [
    uniqueIndex("recipe_ingredients_position_idx").on(t.recipeId, t.position),
    index("recipe_ingredients_food_id_idx").on(t.foodId),
    index("recipe_ingredients_unit_id_idx").on(t.unitId),
    check(
      "recipe_ingredients_not_empty",
      sql`${t.originalText} IS NOT NULL OR ${t.foodId} IS NOT NULL OR ${t.note} <> ''`,
    ),
  ],
);

export const recipeSteps = sqliteTable(
  "recipe_steps",
  {
    id: id(),
    recipeId: text("recipe_id")
      .notNull()
      .references(() => recipes.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    section: text("section"),
    text: text("text").notNull(),
    /** Written from Phase 2 (step details). */
    durationSeconds: integer("duration_seconds"),
    /** JSON array of `recipe_ingredients.id`. Written from Phase 2. */
    ingredientRefs: text("ingredient_refs").notNull().default("[]"),
  },
  (t) => [uniqueIndex("recipe_steps_position_idx").on(t.recipeId, t.position)],
);

export const recipeNotes = sqliteTable(
  "recipe_notes",
  {
    id: id(),
    recipeId: text("recipe_id")
      .notNull()
      .references(() => recipes.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    title: text("title").notNull().default(""),
    text: text("text").notNull(),
  },
  (t) => [uniqueIndex("recipe_notes_position_idx").on(t.recipeId, t.position)],
);

/** Categories, tags and tools: one table, because their shape and behavior are the same. */
export const organizers = sqliteTable(
  "organizers",
  {
    id: id(),
    kind: text("kind").notNull(),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    /** A category's divider stock: buff, salmon, sky, mint or lilac. Null for tags and tools. */
    color: text("color"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("organizers_kind_slug_idx").on(t.kind, t.slug),
    // A closed set, so a CHECK is safe here.
    check("organizers_kind", sql`${t.kind} IN ('category', 'tag', 'tool')`),
  ],
);

export const recipeOrganizers = sqliteTable(
  "recipe_organizers",
  {
    recipeId: text("recipe_id")
      .notNull()
      .references(() => recipes.id, { onDelete: "cascade" }),
    organizerId: text("organizer_id")
      .notNull()
      .references(() => organizers.id, { onDelete: "cascade" }),
  },
  (t) => [
    primaryKey({ columns: [t.recipeId, t.organizerId] }),
    index("recipe_organizers_organizer_idx").on(t.organizerId, t.recipeId),
  ],
);

/**
 * The log of AI calls: one row for every time a model was asked, whatever
 * for. What it was for, which model, how long it took, how much it read and
 * wrote and how it ended. Never what was asked or answered.
 *
 * It names the import it was for without a foreign key: the log outlives an
 * import that is discarded.
 */
export const aiCalls = sqliteTable(
  "ai_calls",
  {
    id: id(),
    at: text("at").notNull(),
    /** Who asked: `import`, `comparison`, `editor` or `check`. */
    source: text("source").notNull(),
    /** The AI task: `read`, `build`, `details`, `translate`, `listen`. */
    task: text("task").notNull(),
    /** Which wording of the prompt was used. Null for the connection check. */
    prompt: text("prompt"),
    profile: text("profile").notNull(),
    model: text("model").notNull(),
    milliseconds: integer("milliseconds").notNull(),
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    /** For a call that listened to audio: how many seconds of it. A speech model is billed by them. */
    audioSeconds: real("audio_seconds"),
    /** How many times the model was asked before its answer fitted. Nought for a call that gave none. */
    tries: integer("tries").notNull(),
    /** `ok`, `cut_short` for an answer cut off at its limit and kept, or why the call failed. */
    outcome: text("outcome").notNull(),
    /** More about a failure: the service's words and where a cut-off answer stopped. */
    detail: text("detail"),
    importJobId: text("import_job_id"),
  },
  (t) => [index("ai_calls_at_idx").on(t.at)],
);

/** Described in docs/implementation-plan.md §7. */
export const importJobs = sqliteTable(
  "import_jobs",
  {
    id: id(),
    /** `url` in Phase 1; `photo`, `text` and `video` later. */
    kind: text("kind").notNull(),
    status: text("status").notNull(),
    /** Current pipeline stage, for progress and for resuming. */
    stage: text("stage"),
    sourceUrl: text("source_url"),
    /** JSON: kind-specific input and options. */
    input: text("input").notNull(),
    /** JSON: the draft, its issues and source details. */
    result: text("result"),
    /** JSON: what a staged import has gathered so far, and the model calls it made. */
    work: text("work"),
    /** JSON: how far the saved recipe was from the draft. Written when the cook saves. */
    review: text("review"),
    errorCode: text("error_code"),
    errorMessage: text("error_message"),
    attempts: integer("attempts").notNull().default(0),
    /** Set when the cook confirms the import. */
    recipeId: text("recipe_id").references(() => recipes.id, { onDelete: "set null" }),
    createdBy: text("created_by")
      .notNull()
      .references(() => members.id, { onDelete: "restrict" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    finishedAt: text("finished_at"),
  },
  (t) => [
    index("import_jobs_status_idx").on(t.status, t.createdAt),
    index("import_jobs_created_at_idx").on(t.createdAt),
    index("import_jobs_source_url_idx").on(t.sourceUrl),
  ],
);

/** Images and attachments, owned by a recipe, by an import job, or by each in turn. */
export const assets = sqliteTable(
  "assets",
  {
    /** Also the R2 key prefix. */
    id: id(),
    recipeId: text("recipe_id").references(() => recipes.id, { onDelete: "cascade" }),
    importJobId: text("import_job_id").references(() => importJobs.id, { onDelete: "set null" }),
    /**
     * The made-it entry a photo of the dish belongs to (role `made`). Such a
     * photo is also its recipe's, so that it goes with the recipe, but it is
     * not one of the recipe's photos: a recipe's save leaves it alone.
     */
    madeItId: text("made_it_id").references(() => madeIt.id, { onDelete: "cascade" }),
    /** `cover`, `photo`, `original` (the paper card), `attachment`, or `made` (a made-it photo). */
    role: text("role").notNull(),
    position: integer("position").notNull().default(0),
    contentType: text("content_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    width: integer("width"),
    height: integer("height"),
    /** True once the resized WebP variants exist. */
    hasVariants: integer("has_variants", { mode: "boolean" }).notNull().default(false),
    originalFilename: text("original_filename"),
    createdBy: text("created_by")
      .notNull()
      .references(() => members.id, { onDelete: "restrict" }),
    createdAt: createdAt(),
  },
  (t) => [
    index("assets_recipe_idx").on(t.recipeId, t.role, t.position),
    index("assets_import_job_idx").on(t.importJobId),
    // A made-it entry has at most one photo.
    uniqueIndex("assets_one_made_photo_idx").on(t.madeItId),
    // A recipe has at most one cover.
    // The column is named bare: SQLite does not take a table-qualified name in an index's WHERE.
    uniqueIndex("assets_one_cover_idx").on(t.recipeId).where(sql`role = 'cover'`),
  ],
);

/**
 * A member's own marks on a recipe: whether it is a favorite, and their
 * rating, one to five. Made the first time either is set.
 */
export const memberRecipes = sqliteTable(
  "member_recipes",
  {
    memberId: text("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    recipeId: text("recipe_id")
      .notNull()
      .references(() => recipes.id, { onDelete: "cascade" }),
    favorite: integer("favorite", { mode: "boolean" }).notNull().default(false),
    /** One to five, or null for none. Checked by the shared schema. */
    rating: integer("rating"),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.memberId, t.recipeId] }),
    index("member_recipes_recipe_idx").on(t.recipeId),
  ],
);

/** A cookbook: a name for a saved list search. Household-wide. */
export const cookbooks = sqliteTable("cookbooks", {
  id: id(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  /** JSON: the search it shows (`CookbookSearch`), organizers and foods by ID and by the name they had. */
  search: text("search").notNull(),
  position: integer("position").notNull().default(0),
  createdBy: text("created_by")
    .notNull()
    .references(() => members.id, { onDelete: "restrict" }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** A member's comment on a recipe. Not part of the recipe: never printed, shared or searched. */
export const recipeComments = sqliteTable(
  "recipe_comments",
  {
    id: id(),
    recipeId: text("recipe_id")
      .notNull()
      .references(() => recipes.id, { onDelete: "cascade" }),
    memberId: text("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "restrict" }),
    text: text("text").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("recipe_comments_recipe_idx").on(t.recipeId, t.createdAt)],
);

/** One time a recipe was made: when, by whom, and a note. A photo of it is an asset (`made_it_id`). */
export const madeIt = sqliteTable(
  "made_it",
  {
    id: id(),
    recipeId: text("recipe_id")
      .notNull()
      .references(() => recipes.id, { onDelete: "cascade" }),
    memberId: text("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "restrict" }),
    /** The cook's own day, `YYYY-MM-DD`. */
    madeOn: text("made_on").notNull(),
    note: text("note").notNull().default(""),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("made_it_recipe_idx").on(t.recipeId, t.madeOn)],
);

/**
 * One row of search text per recipe, written by the save. Three triggers keep
 * the `recipes_fts` index in step with it. `doc_id` is an explicit integer key
 * because FTS5 addresses content by rowid and implicit rowids are not stable.
 */
export const recipeSearch = sqliteTable("recipe_search", {
  docId: integer("doc_id").primaryKey(),
  recipeId: text("recipe_id")
    .notNull()
    .unique()
    .references(() => recipes.id, { onDelete: "cascade" }),
  title: text("title").notNull().default(""),
  /** The description, followed by the source name so that "Grandma" finds her recipes. */
  description: text("description").notNull().default(""),
  /** One line per ingredient: the food name if set, then the original text or note. */
  ingredients: text("ingredients").notNull().default(""),
  /** Names of the recipe's categories, tags and tools. */
  organizers: text("organizers").notNull().default(""),
});

/**
 * A member's passkey: the public half of a WebAuthn credential (docs/sign-in-plan.md §4.1).
 * The private half never leaves the member's device or password manager.
 */
export const passkeys = sqliteTable(
  "passkeys",
  {
    id: id(),
    memberId: text("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    /** The credential's own ID, base64url, as the phone names it when signing in. */
    credentialId: text("credential_id").notNull().unique(),
    /** The COSE public key, base64url. */
    publicKey: text("public_key").notNull(),
    /** The signature counter the passkey last reported. Kept, not enforced: synced passkeys report nought. */
    counter: integer("counter").notNull().default(0),
    /** How the phone said it can be reached (`internal`, `hybrid`, …), as a JSON array. */
    transports: text("transports").notNull().default("[]"),
    /** Whether a password manager keeps a copy, so a new phone may have it. */
    backedUp: integer("backed_up", { mode: "boolean" }).notNull().default(false),
    /** What the member calls it; at first, the device it was made on. */
    name: text("name").notNull(),
    createdAt: createdAt(),
    lastUsedAt: text("last_used_at"),
  },
  (t) => [index("passkeys_member_idx").on(t.memberId)],
);

/**
 * A device signed in with a passkey. The cookie holds a random token; this row holds
 * only its SHA-256, so a read of the database cannot sign anyone in.
 */
export const sessions = sqliteTable(
  "sessions",
  {
    id: id(),
    memberId: text("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    /** Where it began, in words ("Safari on iPhone"), for the member's list of sessions. */
    deviceName: text("device_name").notNull(),
    createdAt: createdAt(),
    lastUsedAt: text("last_used_at").notNull(),
    /** Moved on as the session is used, at most once a day. */
    expiresAt: text("expires_at").notNull(),
  },
  (t) => [index("sessions_member_idx").on(t.memberId)],
);

/**
 * A challenge the Worker gave a phone to sign: used once, within five minutes, for
 * the purpose it was given for. `member_id` is who a passkey is being made for; it has
 * no foreign key, because setting up an empty install names a member not yet made.
 */
export const authChallenges = sqliteTable("auth_challenges", {
  id: id(),
  challenge: text("challenge").notNull().unique(),
  /** `sign-in`, `setup`, `register` or `invite`. */
  purpose: text("purpose").notNull(),
  memberId: text("member_id"),
  /** The invite a passkey is being made with, for `invite` challenges. */
  inviteId: text("invite_id"),
  expiresAt: text("expires_at").notNull(),
});

/**
 * A link the owner made for someone to make a passkey with (docs/sign-in-plan.md §5.1):
 * a new member, or a member who has lost every passkey. The link holds a random token;
 * this row holds only its SHA-256. Used once, within seven days, unless canceled.
 */
export const invites = sqliteTable("invites", {
  id: id(),
  tokenHash: text("token_hash").notNull().unique(),
  /** The member it adds a passkey for. Null for an invite that makes a new member. */
  memberId: text("member_id").references(() => members.id, { onDelete: "cascade" }),
  /** Who it is for, as the owner put it; a new member's name to start from. */
  name: text("name"),
  createdBy: text("created_by")
    .notNull()
    .references(() => members.id, { onDelete: "cascade" }),
  createdAt: createdAt(),
  expiresAt: text("expires_at").notNull(),
  usedAt: text("used_at"),
  /**
   * The passkey using the invite made: also how a batch knows its own claim of the invite
   * went ahead, since two answers can arrive within one millisecond. No foreign key: the
   * passkey can be removed later and the invite stays used.
   */
  passkeyId: text("passkey_id"),
  canceledAt: text("canceled_at"),
});

/**
 * A device token (docs/sign-in-plan.md §6): what the iPhone Shortcut sends, as
 * `Authorization: Bearer`, in place of a passkey it cannot use. Like a session's, the
 * token is kept only as its SHA-256. It does not run out; its member removes it, which
 * deletes the row, or the owner disables its member.
 */
export const deviceTokens = sqliteTable(
  "device_tokens",
  {
    id: id(),
    memberId: text("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    /** What the member calls it: the phone it is for. */
    name: text("name").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    /** What it may do. `import` (send a link to import) is the only scope, validated in the schema. */
    scope: text("scope").notNull(),
    createdAt: createdAt(),
    /** Written at most once an hour. */
    lastUsedAt: text("last_used_at"),
  },
  (t) => [index("device_tokens_member_idx").on(t.memberId)],
);
