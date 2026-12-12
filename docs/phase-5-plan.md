# Maverick Recipeflare — Implementation Plan (Phase 5: household extras)

12 Dec 2026. Companion to the [build plan](build-plan.md), which stays the source of truth for scope, architecture, roadmap and decisions except where this plan records the owner amending one; to the [implementation plan for Phases 0 and 1](implementation-plan.md), whose data model, API, auth, import jobs and rules this builds on; and to the [Phase 2](phase-2-plan.md) and [Phase 3](phase-3-plan.md) plans, whose staged imports and rules for every AI step carry over unchanged. This document turns Phase 5 into buildable work.

**Status. The owner approved this plan on 12 Dec 2026, with every default of [section 10](#10-decisions-for-the-owner) standing.** T5.1, the collections in the API, is built, T5.2 has designed them on the mock screens, T5.3 has connected favorites, ratings and cookbooks, T5.4 the comments and the made-it timeline, T5.5 has built conversions, and T5.6 print (see [As built](#as-built)). Phase 3's gate passed the same day. Phase 5 follows Phase 3 because the owner moved Phase 4 (planning and shopping) to the end of the roadmap on 3 Dec 2026. Nothing here depends on Phase 4. The checks of T3.7, T3.8 and T3.9 (the Android share sheet, the iPhone Shortcut and email) stay where Phase 3 left them, for when Access is replaced; they are not part of this phase. On 12 Dec 2026 the owner asked to replace Access first ([the sign-in plan](sign-in-plan.md)), so that share links (T5.7) are built for an app with its own sign-in and need no way around Access; T5.7 waits for that plan's cutover, and its §5.3 is amended then.

## Contents

- [1. What Phase 5 is](#1-what-phase-5-is)
- [2. What was checked, and what it changed](#2-what-was-checked-and-what-it-changed)
- [3. Conflicts with the build plan and earlier decisions](#3-conflicts-with-the-build-plan-and-earlier-decisions)
- [4. Collections: favorites, ratings, cookbooks, comments, made it](#4-collections-favorites-ratings-cookbooks-comments-made-it)
- [5. Conversions, print and share links](#5-conversions-print-and-share-links)
- [6. Many links at once, and recipes from files](#6-many-links-at-once-and-recipes-from-files)
- [7. Export](#7-export)
- [8. Changes to the data model, the shared schema and the API](#8-changes-to-the-data-model-the-shared-schema-and-the-api)
- [9. Screens, offline, testing, cost and privacy](#9-screens-offline-testing-cost-and-privacy)
- [10. Decisions for the owner](#10-decisions-for-the-owner)
- [11. Task list](#11-task-list)

## 1. What Phase 5 is

From the build plan's scope (tier 3, "Extras") and its roadmap. The roadmap gives it 60 to 100 hours.

| Feature | What it means here |
| --- | --- |
| Favorites | Each member marks the recipes they like. The list can show only theirs |
| Ratings | Each member gives a recipe one to five stars. The recipe shows the household's average and the member's own. The list can sort by it |
| Cookbooks | A cookbook is a saved search: a name for what the list shows (words searched, categories, tags, tools, foods, favorites, a sort). It is household-wide and stays up to date as recipes are added. A recipe is never put in a cookbook by hand |
| Comments | Members write short comments on a recipe ("less sugar next time"), signed and dated. A member edits or deletes their own |
| Made-it timeline | A dated entry each time a recipe is made, by whom, with a note and a photo if wanted. The recipe shows when it was last made; the list can sort by it |
| Conversions | A recipe's amounts shown in US or metric units, beside "as written", on the recipe and in cook mode. Volume to volume and weight to weight only. Nothing saved changes |
| Print | A clean printed page for a recipe: title, picture, ingredients and steps at the scale and units chosen, notes. No navigation, no buttons |
| Share links | A link to one recipe that anyone can open without signing in, read only, which the household can turn off |
| Many links at once | Several links pasted on Add become one import each, kept together as a batch in the list |
| Importers | Recipes from a file: this app's own export, schema.org JSON, a Paprika export and a Mealie export. No model reads them: they are data already |
| Export | Everything the household has, recipes, lists, photos and files, downloaded as one zip that this app can import again |

**Gate (from the roadmap):** "Full household feature set". [Decision 9](#10-decisions-for-the-owner) proposes how that is counted.

**Out of Phase 5**, so that gate testing does not log them: meal-plan webhooks to Home Assistant (the build plan ties them to Phase 4, which may not be built); a public library, the whole collection open to anyone (decision 4); editing offline; a cookbook made by picking recipes one by one (decision 2); conversions between volume and weight, which need each food's density; printing a whole cookbook; passkey login and invitations (Phase 6); a scheduled export.

## 2. What was checked, and what it changed

Cloudflare's pages were read on 12 Dec 2026. The rows marked *(not yet checked)* rest on what is generally said about a format. The task that uses them checks them against a real file before anything depends on them.

| Fact | Source | What it changes |
| --- | --- | --- |
| Access has **public path overrides**: one path pattern on a hostname in an existing self-hosted application is made public, with no second application. "Matching requests skip Access authentication and all Access policy checks. They do not fall through to a broader or catch-all Access application." A pattern has no implicit wildcard; `/share/*` matches what is under `/share/` | [Self-hosted public application](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/self-hosted-public-app/) | Share links need no second Access application. The owner adds one override, `/share/*`, to the app's existing application ([§5.3](#53-share-links)). The Worker handles those addresses without a member, because no Access token arrives with them |
| A Bypass policy is not logged. Where several path rules share a root, the more specific wins | [Policies](https://developers.cloudflare.com/cloudflare-one/access-controls/policies/), [application paths](https://developers.cloudflare.com/cloudflare-one/access-controls/policies/app-paths/) | The override is preferred to a second application with a Bypass policy. Either works the same for the Worker |
| Workers Paid: CPU time per request 30 seconds by default, up to 5 minutes with `limits.cpu_ms`; 10,000 subrequests per invocation by default; 128 MB of memory; no limit on a response body's size; a request body is capped by the zone's plan (100 MB on Free and Pro) | [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) | An export can be streamed to the browser in one response, reading photos from R2 one at a time and never holding the zip in memory ([§7](#7-export)). A file to import is uploaded in parts when it is over the request cap ([§6.2](#62-recipes-from-files)) |
| A queue consumer: 15 minutes' wall time, CPU 30 seconds by default and up to 5 minutes; a message is at most 128 KB; `delaySeconds` up to 24 hours | [Queues limits](https://developers.cloudflare.com/queues/platform/limits/) | Many links are paced to one site by delaying their messages ([§6.1](#61-many-links-at-once)). A file's recipes are imported one job each, never in one long run |
| R2 from a Worker: multipart uploads (`createMultipartUpload`, `uploadPart`, parts of one size except the last, up to 10,000 parts); a single put takes a stream only of known length; uncompleted multipart uploads are dropped after seven days | [R2 Workers API](https://developers.cloudflare.com/r2/api/workers/workers-api-reference/), [R2 limits](https://developers.cloudflare.com/r2/platform/limits/) | How a large file to import is stored ([§6.2](#62-recipes-from-files)) |
| D1: a query's result at most 50 MB; a row or a string at most 2 MB; 1,000 queries per Worker invocation on Paid. **`wrangler d1 export` does not export a database with virtual tables**, and this one has the full-text index | [D1 limits](https://developers.cloudflare.com/d1/platform/limits/), [import and export](https://developers.cloudflare.com/d1/best-practices/import-export-data/) | The export is the app's own, from its API shapes, not a database dump ([§7](#7-export)). It reads recipes a page at a time. Restoring a database is still D1's Time Travel, 30 days ([operations](operations.md)) |
| `CompressionStream` and `DecompressionStream` take `gzip`, `deflate` and `deflate-raw` in Workers | [Web standards](https://developers.cloudflare.com/workers/runtime-apis/web-standards/) | A zip can be written and read with no library: `deflate-raw` is the compression zip files use. Only the zip's directory and CRC-32 are code of our own ([§6.2](#62-recipes-from-files), [§7](#7-export)) |
| The `units` table already has `standard_quantity` and `standard_unit`, "used from Phase 5". The seeded units have neither filled in | `apps/worker/src/db/schema.ts`, `seed_units` | A migration fills them in for the seeded units ([§5.1](#51-conversions)) |
| The implementation plan reserves `Recipe.rating` and `lastMade` (null until Phase 5) for the Home Assistant mapping, and planned bulk import as "many jobs of kind `url`, grouped by an added batch column" | [Implementation plan](implementation-plan.md), §4 and §7.4 | Followed. The Home Assistant field is one number; this plan keeps ratings per member, and a Phase 4, if built, sends the household's average |
| *(Not yet checked)* A Paprika export (`.paprikarecipes`) is a zip of one gzip-compressed JSON file per recipe, with its photo inside as base64 | Descriptions of the format | Read with `DecompressionStream`. T5.11 checks it against a file Paprika makes |
| *(Not yet checked)* A Mealie backup is a zip of its database as JSON beside a folder of each recipe's images | Mealie's documentation | Read for its recipes and their pictures only. T5.11 checks it against a backup of the household's own Mealie (decision 7). The format is read; nothing of Mealie's code is copied |

## 3. Conflicts with the build plan and earlier decisions

- **Share links and Access.** The build plan has "public share links" in Phase 5; the implementation plan's open question 1 has the owner wanting "the option to make the library public", undecided. Today nothing on the hostname is reachable without Access. A share link is the narrower thing: one recipe, by an address nobody can guess, until it is turned off. It needs one public path, which Access now allows without a second application (§2). A public library would open every recipe and the list, and stays out of Phase 5 unless the owner says otherwise (decision 4).
- **Nothing an importer produces is saved until a person confirms it on review.** This is a core rule. A Mealie export may hold hundreds of recipes, and reviewing each one opened in the editor is too much for data that is already structured. This plan keeps the rule for anything a model wrote, and proposes that drafts read from a file with no model, and with nothing review would list, can be confirmed together, by a person, from the batch in the list (decision 6). That amends the rule; it is the owner's to decide.
- **Every import kind uses `import_jobs` and the import queue.** Kept. A file becomes one job, which splits into one job per recipe. The runner, not the handler, makes the jobs (§6.2), because a handler saves nothing.
- **A recipe's save is its whole list of assets, and an asset left out is deleted.** A made-it photo belongs to its entry, not to the recipe's photos. The save must leave assets of the new role `made` alone ([§4.5](#45-made-it)), and a test holds it.
- **Only the health route sits above the auth middleware.** The share page joins it, under `/share/`, outside `/api/`. It reads a recipe only by its share token and writes nothing except when the link was last opened.
- **Backups.** The implementation plan says backups are D1's Time Travel. That stays the way to undo a mistake within 30 days. The export is a copy the household holds itself, in a form this app and others can read; it does not replace Time Travel.
- **Webhooks.** The build plan's row "Webhooks and backup" has webhooks only if Phase 4 is built. Not built here.

## 4. Collections: favorites, ratings, cookbooks, comments, made it

### 4.1 Per member

Favorites and ratings are a member's own. One row per member and recipe, made the first time either is set:

- **`member_recipes`**: `member_id`, `recipe_id`, `favorite` (0 or 1), `rating` (1 to 5, or null), `updated_at`. The key is the pair. Removed with the recipe.

A recipe, as the API answers it, gains what the asking member set (`mine: { favorite, rating }`) and what the household did (`ratings: { average, count }`, `lastMade`). These are read-only, outside `RecipeInput`: a save never sends or changes them, so the save's batch is unchanged and a favorite is never a conflict with someone's edit.

`PUT /recipes/{id}/mine` sets either, and nothing else. It does not raise the recipe's version.

### 4.2 The list

The list's search (`RecipeListQuery`) gains `favorites` (the asking member's), `minRating` (the household's average), and two sorts, by rating and by last made. They live in the page's address, as every list setting does. The list rows gain a small mark for a favorite and the average rating.

### 4.3 Cookbooks

A cookbook is a name and a saved list search:

- **`cookbooks`**: `id`, `name`, `slug`, `query` (JSON: the `RecipeListQuery` it shows, with organizers and foods by ID), `position`, `created_by`, `created_at`, `updated_at`.

It is made from the list: "Save as a cookbook" takes what the list shows now. The list shows the cookbooks above it, and opening one is opening the list at its address. A cookbook whose category or tag is deleted keeps the rest of its search and says what it lost. `favorites` in a cookbook means the favorites of whoever opens it.

### 4.4 Comments

- **`recipe_comments`**: `id`, `recipe_id`, `member_id`, `text` (up to 2,000 characters), `created_at`, `updated_at`.

Shown under the recipe's notes, newest last, with the member's name and the date. A member edits or deletes their own; the owner may delete any. Comments are not in the recipe's search text, and a comment is not a note: notes are part of the recipe and are printed and shared, comments are not.

### 4.5 Made it

- **`made_it`**: `id`, `recipe_id`, `member_id`, `made_on` (a date, `YYYY-MM-DD`, the cook's own day), `note` (up to 2,000 characters), `created_at`, `updated_at`.
- A photo of the dish is an asset with the role `made` and a new column, `assets.made_it_id`. It is uploaded first, as every file is (`POST /assets`), and attached when the entry is saved. It is removed with its entry, and with the recipe.

"I made this" on the recipe adds today's entry; the note and the photo are optional. Cook mode's Done offers it, and does not add one unasked. The recipe shows its timeline, newest first, and the list can sort by last made. A made-it photo is not one of the recipe's photos, and a recipe's save leaves it alone (§3).

## 5. Conversions, print and share links

### 5.1 Conversions

A rule in the shared package, run in the browser with no network, like the ingredient parser:

- A line is converted only when its amount and its unit were read (the line is not "as written"), and the unit has a standard: `standard_quantity` of a base unit, milliliters or grams. A unit with no standard, a line with no amount, a range and every food's own words are shown as written.
- Volume to volume and weight to weight. Never volume to weight: that needs each food's density, and a wrong amount is worse than none.
- US shows cups, tablespoons, teaspoons, fluid ounces, pounds and ounces; metric shows milliliters, liters, grams and kilograms. The unit chosen is the one that gives the plainest number, rounded to amounts a cook measures (decision 3): grams and milliliters to the nearest 5 above 20, cups to a quarter, spoons to a half.
- `units` gains `system` (`us`, `metric` or null), so the rule knows which units are already right. A migration fills the system and the standard in for the 25 seeded units, by their seeded IDs, only where the household has not filled them in. A household's own unit takes a standard in Manage, Units.
- The choice is "as written", US or metric, in the address beside the scale (`?units=metric`), on the recipe and in cook mode. A converted amount is marked so that it is never taken for what the card said, and the line's own words are a tap away. Nothing saved changes.
- Oven temperatures in steps: decision 3. The default is to show the other scale beside a temperature the step states with its degrees and scale ("350°F", "180 °C", "350 degrees F"), by rule, never replacing it.

### 5.2 Print

The recipe page prints cleanly: a print stylesheet (`@media print`) that leaves out the header, the navigation, the action bar and every button, and sets the recipe in one column on paper: title, "From", cover picture small, yield and times, ingredients by section, steps by section, notes. It prints at the scale and in the units on screen, and says so ("Doubled", "In metric"). A Print button on the recipe calls the browser's own print. Comments, ratings and the made-it timeline are not printed. The printed colors come from the tokens, so the page is ink on white whatever the theme.

### 5.3 Share links

- **`share_links`**: `id`, `recipe_id`, `token` (32 random bytes, URL-safe), `created_by`, `created_at`, `revoked_at`, `last_opened_at`. A recipe has at most one link that is not turned off.
- "Share a link" on the recipe makes the link, or shows the one it has, with Copy and the phone's own share. "Turn off the link" revokes it at once; making it again gives a new address.
- The page at `/share/<token>` is HTML the Worker writes itself, not the app: one page, its CSS inline, the recipe as it is printed (§5.2), with a scale switch and the units switch working without script where it can (as links). It loads none of the app's code, needs no sign-in and holds no link back into the app. Photos are served under the same path (`/share/<token>/photos/<asset>`), only for that recipe, only the cover and its photos.
- What it never shows: the original card's photos and attachments (decision 5), comments, ratings, the made-it timeline, members' names, and who made the link. It sends `X-Robots-Tag: noindex` and `Referrer-Policy: no-referrer`, and is not kept by any cache past a revoke (`Cache-Control: no-store` on the page; photos are immutable but their addresses carry the token, which a revoke makes answer 404).
- The owner adds one public path override in Access, `/share/*`, on the production hostname ([operations](operations.md) gains the steps). Until it is added a share link asks the visitor to sign in, and the app says so when it makes one: it asks `/share/ping` with no credentials, which the Worker answers plainly and Access, if it is still in front of that path, answers with a redirect to its sign-in.
- The Worker runs first for `/share/*` (`run_worker_first`), so the app's own fallback page is never served there.
- A share page's address is a key to one recipe. The log never holds a token.

## 6. Many links at once, and recipes from files

### 6.1 Many links at once

Add gains "Several links": a box that takes any text, and finds every link in it (`allLinks()`, beside `firstLink()`), so a pasted list, a message or a page of bookmarks all work. It says how many links it found and how many the household already has (as `GET /imports/link` says for one), and Import makes one ordinary import for each link it did not already have, with a `batch_id` they share. A link to a video becomes a video import, as on its own.

- At most 50 links at a time (`LIMITS.batchLinks`).
- Links to the same site are paced: each import's message is delayed so that one site is asked at most once every ten seconds (decision 8). A site that refuses one is not asked again for the rest of the batch quicker for it, and a refusal is still final for that link: nothing goes round it.
- The daily AI limit holds for every import that reaches a model, as for one link. Pages with their own recipe data reach none.
- The list shows a batch as one row that opens to its imports, with how many are ready to review, waiting, failed and saved. Each is reviewed and saved as it is today.

### 6.2 Recipes from files

Add gains "From a file": one file, picked from the device. What it is comes from its contents, never its name: this app's export, a JSON file of schema.org recipes (one, a list, or `@graph`), a Paprika export, or a Mealie backup.

- The file is stored in R2 under `import-files/<job>/`, as a video's media are under `import-media/`, never as an asset. A file over the request cap is sent in parts (R2 multipart, through the Worker), as the capture page sends photos one at a time: a dropped connection loses only the part it was sending. The same seven-day lifecycle rule deletes what is left.
- It becomes one import job of the new kind `file`. Its one stage, `open`, reads the file's directory and finds its recipes, and returns `new Split(items)`: one item for each recipe, with where it lies in the file. The runner, not the handler, then makes one job of the kind `data` for each, in one batch, with the file job's `batch_id`, and finishes the file job as `split`. A file with no recipe in it fails with `no_recipe`.
- A `data` job reads its one recipe from the file in R2 by range (a zip's entry is read where the directory says it lies, and inflated with `DecompressionStream`), maps it to a `RecipeDraft` with no model, and goes to review with its pictures, as a page's recipe data does today. A Paprika photo, a Mealie image and an exported file become the import's own assets, as a card's photos do, and go to the recipe at the save.
- The mapping of each format to a draft is in the Worker, one module each (`imports/files/`), with invented fixtures. Ingredient lines are kept as written and read by the household's own parser, as a typed line is, and never sent to a model. Foods and units are matched to the household's own and never made unasked, as in every import.
- **This app's own export** maps back with everything it holds: sections, step details, notes, organizers by name, the original card, attachments, the made-it timeline and comments by member name where those members exist. Favorites and ratings come back only for members of the same email.
- **Confirming many at once** (decision 6): in a batch from a file, the drafts with nothing to check (no doubt, no issue, no model) can be saved together, by a person, with "Save these N as they are", after the batch row says what they are. The rest are reviewed one by one, with "Save and next" as for cards. A draft any model touched is always reviewed by itself.
- The same recipe twice is caught as it is for links: by its source address where it has one, and otherwise by title, which review warns of and does not refuse.

## 7. Export

"Export everything", in Manage, downloads one zip, written as it is sent, in one response:

- `recipeflare.json`: a version, the date, the household's name, and every recipe in the API's `Recipe` shape, with its organizers, foods, units and labels by name and by ID, the cookbooks, and, per recipe, the comments, the made-it timeline and each member's favorite and rating. Members are named by their display name and email, because the export is the household's own (decision 10).
- `files/<asset id>/<name>`: every photo, card and attachment as it was stored, the original only (the smaller sizes are made again on import).
- `recipes/<slug>.json`: each recipe also alone, as schema.org JSON-LD, so that another app that reads that can take them.

The Worker reads recipes a page at a time from D1 and each file from R2 one after another, and writes them into the zip as they come: the JSON compressed with `CompressionStream("deflate-raw")`, photos stored as they are, since they are already compressed. Nothing is held whole in memory, nothing is written to R2, and there is no job: the download is the export. The zip's directory and CRC-32 are a small module of our own (no dependency), tested against the zip readers of the operating systems the household uses (decision 11). The export of a household of a few hundred recipes is a few hundred subrequests, inside the 10,000.

Any member may export (decision 10). The AI log, the import list and the import report are not in it. Importing the export back is "From a file" (§6.2); T5.10's check is that what comes back is what went out.

## 8. Changes to the data model, the shared schema and the API

All additive. Nothing here rebuilds a table, and every migration works with the code deployed before it.

| Change | Where | Why |
| --- | --- | --- |
| `member_recipes` | Migration | Favorites and ratings (§4.1) |
| `cookbooks` | Migration | §4.3 |
| `recipe_comments` | Migration | §4.4 |
| `made_it`; `assets.made_it_id`; the asset role `made` | Migration; shared schema | §4.5 |
| `units.system`; the seeded units' standards | Two migrations: the column, then the seed, written as the seed rules say | §5.1 |
| `share_links` | Migration | §5.3 |
| `import_jobs.batch_id`, indexed | Migration | A batch of links, or a file's recipes (§6) |
| `Recipe.mine`, `Recipe.ratings`, `Recipe.lastMade`; the same on list rows | Shared schema | Read-only; not in `RecipeInput`. A kept shape changes, so `KEPT_SHAPE` is raised |
| `RecipeListQuery` gains `favorites`, `minRating`, sorts `rating` and `lastMade` | Shared schema | §4.2 |
| `ImportKind` gains `file` and `data`; `ImportStatus` gains `split`; `ImportJob.batchId` | Shared schema | §6 |
| `convertLine()`, `stepTemperatures()`, `allLinks()` | Shared package | Rules, tested on corpora |
| `PUT /recipes/{id}/mine` | API | §4.1 |
| `GET`, `POST /cookbooks`; `PUT`, `DELETE /cookbooks/{id}` | API | §4.3 |
| `GET`, `POST /recipes/{id}/comments`; `PUT`, `DELETE /comments/{id}` | API | §4.4 |
| `GET`, `POST /recipes/{id}/made`; `PUT`, `DELETE /made/{id}` | API | §4.5 |
| `GET`, `POST`, `DELETE /recipes/{id}/share-link` | API | §5.3 |
| `GET /share/{token}`, `GET /share/{token}/photos/{asset}`, `GET /share/ping` | Outside `/api/`, above the auth middleware | §5.3 |
| `POST /imports/batch` | API | §6.1 |
| `POST /imports/file`, and its parts | API | §6.2 |
| `POST /imports/batch/{id}/save` | API | Confirming many at once, if decision 6 allows it |
| `GET /export` | API | §7 |
| `run_worker_first` gains `/share/*` | `wrangler.jsonc` | §5.3 |
| The lifecycle rule covers `import-files/` | The deploy script | §6.2 |

Every new route gets its row in the implementation plan's "The API as built", and CLAUDE.md gains the rules this phase adds as each task builds them.

## 9. Screens, offline, testing, cost and privacy

**Screens.** New and changed surfaces go through the design workflow the project uses, as in Phases 2 and 3: a brief, mock screens under `/mock` drawn from fixtures, and the owner's review on a phone, before they are connected. Everything is drawn from "Recipe tin" ([DESIGN.md](../apps/web/DESIGN.md)).

- **The recipe.** A favorite mark and the member's stars near the title; the average beside them; "I made this" and the timeline; comments; Share a link; Print; the units switch beside the scale. The recipe is a reading screen first: these sit below the method or in its action bar, and the mock decides where.
- **The list.** The cookbooks above it; Favorites and rating in its filters; the two new sorts; a batch's row.
- **Cook mode.** The units switch; Done offers "I made this".
- **Add.** "Several links" and "From a file".
- **Manage.** Cookbooks (rename, reorder, delete), Export, and a unit's standard.
- **The share page.** Not part of the app: plain HTML, readable on any phone, printable.
- **The print page.** The recipe printed, checked on paper and as a PDF.

**Offline.** Favorites, ratings, last made and the cookbooks are read offline from what the device keeps, as recipes and lists are; the cookbooks join the kept lists. Setting them needs a connection, as every change does today, and says so. Comments and the made-it timeline are fetched with the recipe and kept with it. Conversions and print work offline. Export, share links and imports need a connection.

**Testing.**

- Every new table, route and rule is tested in the Worker and schema projects; every screen in the web project.
- The conversion rule, `stepTemperatures()` and `allLinks()` are tested on corpora, including lines they must leave alone.
- The zip writer is tested by reading what it writes with the zip reader of the import (round trip) and, in a test of its own, with Node's own tools, so that the two do not agree only with each other. The export's round trip, export then import, is a Worker test.
- Each file format is tested on invented fixtures in its shape. No real export of anyone's recipes goes into the repository.
- The share page is tested with no member: it answers without one, refuses a revoked or unknown token with 404, never serves a card photo or an attachment, and nothing else under `/share/` answers.
- The end-to-end run covers a favorite and a rating, a cookbook, a made-it entry with a photo, a comment, the units switch, the share page opened in a fresh browser context, several links imported at once, and an export imported back. The accessibility check covers each new screen and the share page, in both themes.

**Cost.** Nothing in Phase 5 reaches a model except the links of a batch that need one, which count against the daily limit like any link. The share page and the export are Worker requests and R2 reads, inside what Workers Paid includes at a household's pace.

**Privacy.**

- A share link makes one recipe public to whoever has its address. It shows no member's name, no comment, no card photo, no attachment, and says nothing of the app or the household. It is turned off with one press.
- The export holds members' names and emails, comments and the timeline: it is the household's own data, downloaded by a member. The app says so on the button.
- A file imported is kept in R2 only until its recipes are reviewed, seven days at most.

## 10. Decisions for the owner

Each has a default. Saying nothing accepts the defaults. **The owner approved the plan on 12 Dec 2026 with every default standing.**

| # | Decision | Default |
| --- | --- | --- |
| 1 | **Ratings: whose?** | Each member's own, one to five stars. The recipe shows the household's average with how many rated it, and your own. The list sorts and filters by the average |
| 2 | **Cookbooks: saved searches, or recipes picked by hand?** The build plan says saved filters | Saved searches only, as the build plan says. A tag does what a hand-picked cookbook would: tag the recipes, and make a cookbook of the tag |
| 3 | **Conversions: rounding, and oven temperatures** | Rounded to what a cook measures (§5.1), and marked as converted. Oven temperatures a step states are shown in the other scale beside them, never replaced |
| 4 | **A public library.** The open question of the implementation plan | Not in Phase 5. Share links, one recipe at a time, are. A public library can be planned later with the app's own sign-in (Phase 6), when Access may no longer be in front |
| 5 | **What a share link shows** | The recipe as printed, with its cover and photos. Not the original card's photos (a relative's handwriting), not attachments, comments, ratings or the timeline, and no names |
| 6 | **Confirming many recipes from a file at once.** Amends "nothing is saved until a person confirms it on review" | Allowed only for drafts read from a file with no model and nothing for review to list, by a person, from the batch's row, after it says how many and which. Everything else is reviewed one by one |
| 7 | **The importers.** The build plan lists them "for other households"; ours is mostly paper. But the household has a Mealie at home | All four in Phase 5, last. The Mealie importer is checked on a backup of the household's own Mealie, on staging, and is how anything worth keeping there comes over |
| 8 | **Pacing many links to one site** | One request to a site every ten seconds within a batch. Nothing else changes: the browser headers stay the limit, and a refusal is final |
| 9 | **How the gate is counted.** "Full household feature set" | On production, by the people who use the app, over a week of ordinary use: two members each favorite and rate recipes; a cookbook is made from a search; a recipe is made and logged with a photo; a comment is left; three recipes are read in the other units and printed; a share link is opened on a phone that is not signed in, and turned off; ten links are imported at once; and the export is downloaded and imported into staging, where it matches. Every workaround becomes an issue, as at the earlier gates |
| 10 | **Who may export, and what it holds** | Any member. Everything of the household's recipes, lists and files, with members' names and emails. Not the AI log or the import list |
| 11 | **Which zip readers the export must open in** | Windows' own, macOS's own, and Android's and iOS's Files apps. A household elsewhere can use any zip tool |

Things only the owner can do: the review of each new screen's mock on a phone; the public path override in Access for share links (T5.7); a backup of the household's Mealie and, if anyone has one, a Paprika export (T5.11); and the gate run.

## 11. Task list

Each task is one pull request with its ID in the title. Hours are estimates and sum to about 76, inside the roadmap's 60 to 100. "Needs you" marks a step in a dashboard, a decision, or a review on a phone. The collections come first because the household uses them most; the importers come last because the household needs them least.

| ID | Task | Acceptance checks | Hours |
| --- | --- | --- | --- |
| T5.1 | **Collections in the API.** The four tables and the asset role; the routes of §4; the recipe's and the list's new fields; the list's filters and sorts; `KEPT_SHAPE` | A member's favorite and rating are theirs alone and the average counts every member; setting one does not raise the version or touch the save's batch, and the save's round-trip test still counts the same; a recipe's save leaves a made-it photo alone; deleting a recipe removes its comments, entries, marks and photos; only a comment's writer or the owner deletes it; the list filters by favorites and rating and sorts by rating and last made, with paging | 8 |
| T5.2 | **The design for the collections** (needs you). Brief and mock for the recipe's additions, the list's cookbooks and filters, comments and the timeline, cook mode's Done | The owner has gone through the mock on a phone, in both themes: a recipe with and without ratings, a long timeline, comments, the list with cookbooks | 6 |
| T5.3 | **Favorites, ratings and cookbooks, connected** | Each works on real data through the hooks; a cookbook opens the list at its search and survives a deleted tag, saying what it lost; the list's address holds the filters; offline, the marks and the cookbooks show from the device and a change says it needs a connection | 6 |
| T5.4 | **Comments and the made-it timeline, connected** | A member adds, edits and deletes their own; the owner deletes any; an entry with a photo is added from the recipe and from cook mode's Done, and never unasked; last made shows on the recipe and sorts the list | 6 |
| T5.5 | **Conversions.** The rule, `units.system`, the seed migration, the units switch on the recipe and in cook mode, a unit's standard in Manage | The corpus: lines converted, lines left alone (no unit, unknown unit, a range, a volume to a weight); the seed fills only seeded units the household left empty; the switch is in the address; nothing saved changes; oven temperatures shown beside, per decision 3 | 7 |
| T5.6 | **Print** | Printed from Chrome and Safari, on paper or as a PDF: one column, no controls, at the scale and units chosen and saying so, ink on white in either theme | 3 |
| T5.7 | **Share links** (needs you, in Access). The table, the routes, the Worker's own page and photos, `run_worker_first`, the operations steps | With no member: the page answers; a revoked or unknown token is 404; no card photo, attachment, comment or name is served; nothing else under `/share/` answers; the headers of §5.3. On production: a link opened on a phone that is not signed in, then turned off | 7 |
| T5.8 | **Many links at once.** `allLinks()`, `batch_id`, `POST /imports/batch`, the pacing, the batch row in the list | Fifty links make fifty imports, and fifty-one are refused; links already in the household are left out and said; links to one site are spaced; a video link is a video import; the daily limit holds | 5 |
| T5.9 | **Export.** The zip writer, `GET /export`, the button in Manage | The round trip in the Worker test; the zip opens in Node's tools in the test, and on the owner's devices per decision 11; a household of three hundred recipes with photos exports inside the CPU and subrequest limits, measured on staging | 7 |
| T5.10 | **Recipes from files.** Upload in parts, the `file` and `data` kinds, `Split` in the runner, the zip reader, this app's export and schema.org JSON, confirming many at once if decision 6 allows | An export imported back matches what went out, photos, timeline and comments included; a JSON file of one recipe, a list and a `@graph` each import; a file with no recipe fails with `no_recipe`; a large file sent in parts survives a dropped part; drafts are saved together only when decision 6's conditions hold, by a person; nothing reaches a model | 10 |
| T5.11 | **Paprika and Mealie** (needs you, for the files). The two formats, checked against real exports first | The two rows of §2 confirmed or corrected; invented fixtures in each shape import with their photos; the household's own Mealie backup imports on staging and the owner reviews a sample | 6 |
| T5.12 | **End-to-end and accessibility** | The run of §9 passes; no serious or critical accessibility finding on the new and changed screens, or on the share page, in either theme | 3 |
| T5.13 | **Gate run** (needs you) | As decision 9 counts it | 2 plus fixes |

## As built

### T5.1 Collections in the API

The four tables, the asset role `made` and `assets.made_it_id` are one migration, `20261212112401_collections`, which adds tables and a column and rebuilds nothing. The routes of §4 are `apps/worker/src/routes/collections.ts`, over `apps/worker/src/db/collections.ts`; the shapes are `packages/schema/src/collections.ts`. The implementation plan's §4.3 has the tables and its "The API as built" the routes.

- **The recipe's new fields** (`mine`, `ratings`, `lastMade`) are read in the load's one batch, as a seventh select, and as columns of the list's page. The save's test still counts two round trips, and loading one.
- **The cookbook's column is `search`, not `query`**: it keeps each organizer and food by ID and by the name it had, so that a cookbook can say what it lost, and that is not a `RecipeListQuery`. Organizers come back with their slugs, which is what the list's address takes.
- **An entry has at most one photo**, by a unique index on `assets.made_it_id`.
- **`KEPT_SHAPE` is raised to `2`**: the copies of recipes kept on a device lack the new fields, and are fetched afresh.
- **Nothing is on screen yet.** The web app's recipe and list shapes carry the fields; T5.2 designs where they show and T5.3 and T5.4 connect them.

The acceptance checks are Worker tests in `apps/worker/test/collections.test.ts`: marks a member's own and an average of everyone's; no change of version or `updated_at`, and a save that keeps them; the mark set in one batch; a recipe's save that removes its own photo and leaves the dish's, and that may not name it as `made` or as `photo`; a recipe's delete that takes its comments, entries, marks and the dish's photos, rows and files; comments changed only by their writer and deleted by the writer or the owner; and the list filtered by favorites and by rating and sorted by rating and by last made, with the unrated and the never made last, across pages.

### T5.2 The design for the collections

Built as real components given their data as props, and drawn on the mock screens from fixtures (`packages/schema/src/fixtures/collections.ts`: Sam's and Alex's marks, a timeline of seven on the chili, comments, five cookbooks, one that lost a tag). Nothing is connected: the real recipe view, list and cook mode are not handed the new props, so they show none of it until T5.3 and T5.4. The feature spec, section 13, says what each screen does; `apps/web/DESIGN.md` has the components.

- **The recipe view** takes `household` (`pages/recipe/household.ts`): the member, today, the timeline, the comments and a handler for each change, each returning an outcome. `RecipeMarks.tsx` (the heart by the title, the stars, the household's line), `MadeItTimeline.tsx`, `MadeItSheet.tsx` and `RecipeComments.tsx` draw it. The mock's scenes add "As Alex" (a member, not the owner) and "Changes refused".
- **The list** takes `collections` (`pages/recipes/Cookbooks.tsx`): the cookbooks, where each leads, and saving one. Its address gains `favorites`, `minRating` and `book` (the cookbook open, by slug), and the sorts `rating` and `lastMade`; the real list does not yet send the first two to the API.
- **Cook mode** takes `madeIt`, and its Done offers the made-it sheet.

The owner chose on 12 Dec 2026: the marks by the title, the heart alone on a row, and Done as a sheet with optional extras. The acceptance check, the owner going through the mock on a phone in both themes, is the owner's.

### T5.3 Favorites, ratings and cookbooks, connected

The real recipe view and list are handed what T5.2 drew. The recipe page (`RecipePage.tsx`) hands the view `household` with the heart and the stars and no timeline or comments, which it then leaves out until T5.4 hands them over. The list page (`RecipesPage.tsx`) hands the list `collections`: the cookbooks, where each leads, and saving one. Each change goes through a hook in `queries.ts` and is turned into an outcome by `outcomeOf()` (`api/outcome.ts`).

- **A mark** (`useSetMine()`) writes the server's answer into every copy of the recipe in the cache and fetches the list again, which filters and sorts by it.
- **The list's address** sends `favorites` and `minRating` to the API, and with no connection `listOffline()` answers them from the copies on the device.
- **A cookbook is saved** (`useSaveCookbook()`) from what the list shows: its organizers and foods by ID, leaving out what the address names and the household does not have. The list then opens it. A taken name is said in the sheet: "There is already a cookbook called …".
- **The cookbooks are one of the lists** (`["lists", "cookbooks"]`), so the device keeps them and they show with no connection.
- **The device's copy of a recipe takes its marks from the list.** Marks do not change a recipe's `updatedAt`, so `sync.ts` compares them as well, and a copy whose marks differ from its row takes them without a fetch: a rating set on another phone reaches this one's copy. A copy written while the copy's own fetch was on its way (a mark just set) is newer and is not replaced. The end-to-end run found both.

The acceptance checks: page tests in `RecipePage.test.tsx` (the heart and the stars sent and kept, a refusal in a band, both shown and not offered with no connection) and `RecipesPage.test.tsx` (the filters sent, a cookbook opened at its search, one that lost a category saying so, a cookbook saved by ID and opened, a taken name); `offlineList.test.ts` and `sync.test.ts`; and the end-to-end `e2e/collections.spec.ts`, which sets a favorite and a rating, saves the favorites as a cookbook, opens it from the whole list, and then, with no connection, finds the marks and the cookbook as they were.

### T5.4 Comments and the made-it timeline, connected

The recipe page now hands the view the rest of `household`: who the member is (`useMe()`, so their own entries and comments, and the owner's Delete on anyone's, are told apart), the timeline (`useMadeIt()`) and the comments (`useComments()`), and a handler for each change. Cook mode is handed `madeIt`, so Done after the last step offers "I made this", and closing that sheet adds nothing.

- **A change** goes through one hook for each list, `useChangeMadeIt()` and `useChangeComment()`, which add, change or delete and fetch the list again. A change to the timeline also fetches the recipe and the list again, because it moves the recipe's `lastMade`, which the list sorts by.
- **A photo of the dish** is sent when the entry is saved, never when it is chosen (`madeItInput()` in `api/madeIt.ts`, role `made`), and is not sent twice when a save is tried again.
- **The timeline and the comments are kept on the device** (`["household", …]`, beside the lists), so a recipe opened with no connection shows them as they were, and offers no change. One that could not be fetched and was never kept is left out; one still on its way shows its outline.
- **Days are in American style**, by the owner's word on 12 Dec 2026: "Dec 7", and "Dec 24, 2025" in another year, on the recipe, the timeline, the comments, the import report and the AI log ("Dec 1, 6:50 PM"). `formatDay()` in `pages/recipe/household.ts` writes them. Dates in this repository's documents are left as they were written.

The acceptance checks: page tests in `RecipePage.test.tsx` (a comment posted, changed and deleted; nothing offered on another member's; the owner deleting another's; an entry added with a photo, the photo sent first, and the recipe then last made today; an entry changed, and the owner deleting another's; the sheet closed unsaved adds nothing) and `CookPage.test.tsx` (Done after the last step: Save adds today's entry and closes cook mode, "Just close" adds nothing); `household.test.ts` for the days; and the end-to-end `e2e/household.spec.ts`, which posts, changes and deletes a comment, marks a recipe as made with a note and a photo from the recipe and again from cook mode's Done, and sorts the list by last made.

### T5.5 Conversions

A rule in the shared package (`packages/schema/src/convert.ts`), run in the browser with no network, shows a recipe in US or metric measures beside "as written", on the recipe and in cook mode. Nothing saved changes, and no request is made for it.

- **A unit's measures.** `units` has `system` (`us`, `metric` or null) beside `standard_quantity` and `standard_unit` (`ml` or `g`). The migration `unit_system` adds the column, and `seed_unit_standards` fills the 13 seeded measures (teaspoon to gallon, milliliter, liter, ounce, pound, gram, kilogram) by their seeded IDs: the system only where it is empty, the standard only where neither its amount nor what it is counted in was set. The other 12 seeded units (a pinch, a clove, a can, a stick…) are counts and have no standard. US measures are the US customary ones. In Manage, Units, a unit has "Measures", "Counted in" and "How much one is"; both halves of a standard are sent, or neither, and a comma is read as a decimal point.
- **A line** (`convertLine()`) is converted only when it has an amount and a unit of the household's that has a standard and is not already in the measures chosen. A unit with no standard and no system (a clove) is left as it is, with no mark: it is the same in every system. A US or metric unit with no usable standard, and a range ("1-2 cups", read from the line's own words by `statesRange()`, because the parser keeps a range's first number), are kept as written and marked so. Volume stays volume and weight stays weight.
- **Rounding** (decision 3): milliliters and grams to 5 above 20, to 1 from 5 to 20, to a half below 5; liters and kilograms from 1000, to 0.05. Cups to a quarter, or spoons when a quarter cup would be more than a tenth out under a cup; tablespoons and teaspoons to a half (teaspoons to a quarter below one, and never under an eighth). Pounds to a quarter from 2 lb, ounces below. A US amount is written in fractions and a metric one in decimals. Fluid ounces, pints, quarts and gallons are converted from, but a US amount is written in cups and spoons, which is what a US cook measures with.
- **How a converted line reads**: "≈ 30 ml olive oil" with the recipe's own amount beside it ("2 tbsp"), so a converted amount is never taken for what the card said and the line's own words need no tap. A band under the switch says which measures are shown, how many lines are kept as written and why, and that nothing saved changes.
- **Oven temperatures** (`stepTemperatures()`): a temperature a step states with its scale ("350°F", "180 °C", "350 degrees F", "200 Celsius", or a bare "425F" in oven range) gets the other scale beside it in the measures chosen: "350°F (180 °C)" in metric. It is never replaced, a range of temperatures is left alone, and a temperature already in the scale chosen gets nothing. °C is rounded to 10 from 150, °F to 25 from 300.
- **The switch** ("As written", "US", "Metric") sits beside the scale and is in the address (`?units=metric`) on the recipe and in cook mode, and Cook and Done carry it across. It is offered only for a recipe with something to convert, and while the household's units are on hand; the units list is kept on the device, so it works with no connection. A step's ingredients in cook mode are written by the same `IngredientText` (now `pages/recipe/measures.tsx`) as the list. `KEPT_SHAPE` is 4, for the units' new field.

The acceptance checks: the corpus in `convert.test.ts` (lines converted; lines left alone: no unit, a unit the household does not have, a unit with no standard, a range; a volume never made a weight; the temperatures, including the ones left alone) and `statesRange()` in `parse-ingredient.test.ts`; `unit-standards.test.ts` for the seed, run again over a household's own values, and the API; page tests in `RecipePage.test.tsx` (the switch in the address, lines and a step's oven converted, nothing sent, back to as written, Cook keeping it, no switch with nothing to convert), `CookPage.test.tsx` and `ManagePage.test.tsx`; and the end-to-end `e2e/measures.spec.ts`, which shows a recipe in metric on the recipe and in cook mode, finds it unchanged on the server, and shows it again with no connection. The accessibility check has both screens in metric.

### T5.6 Print

The recipe page prints as the recipe alone. There is no page of its own: the recipe view carries the print stylesheet, as Tailwind's `print:` classes, and "Print" in its action bar calls the browser's own print (`onPrint`, handed by `RecipePage.tsx`; a title-only recipe has none). It needs no connection.

- **What is printed**: the title on its red rule, the description and "From", the cover picture small (its thumbnail, already fetched for the screen), the times and servings, the ingredients by section, the steps by section and the notes, in one column. A heading stays with what follows it, and a line or a step is not split across pages.
- **What is not**: the shell (navigation, header, the signed-out band), the divider tabs, every button and switch, the favorite and the stars, the made-it timeline, the comments, the attachments, nutrition, tags and tools, and the offline and failure bands. The mock screens' own control panels are left off too.
- **The scale and the measures**: the page prints as it is on screen, and the bands under Ingredients say so ("Doubled.", "In metric measures."), with "≈" and the recipe's own amount on each converted line and an oven's other scale in its step.
- **Ink on white**: `tokens.css` restates the light kitchen's colors under `@media print` for both themes, with white for the ground, and `tokens.test.ts` holds each to its light value. Type is set a little smaller on paper (`html` at 87.5%) with a 14 mm margin.

The acceptance checks: `e2e/print.spec.ts` prints a recipe from Chromium, doubled and in metric, in each theme: no button, box or navigation shows, the bands say how it is shown, the steps sit under the ingredients, the page and the card are white and the text is ink, and the PDF is made. Page tests in `RecipePage.test.tsx` (Print calls the browser's print, is offered with no connection, and not for a recipe that is only a title) and the token tests. **Not run here: printing from Safari**, on an iPhone or a Mac, which is the owner's to try; the stylesheet uses nothing Safari lacks.
