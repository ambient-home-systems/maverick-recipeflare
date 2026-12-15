# CLAUDE.md

Guidance for Claude Code working in this repository.

## What this is

Maverick Recipeflare (Recipeflare for short) is a household recipe app on Cloudflare: one TypeScript Worker serving a React PWA and a JSON API, with D1, R2, Queues and, in later phases, Workers AI and Durable Objects. One household per install. Licensed AGPL-3.0-only.

**Status: Phase 0 is complete (T0.1 to T0.13); its gate passed on 23 Nov 2026. Phase 1 is complete (T1.1 to T1.16): the recipe repository, the recipes API with search and filters, the API for organizers, foods, units and labels, the ingredient line parser, the recipe list, the recipe view, the editor, the manage screens and cook mode on real data, photos, importing a recipe from a link through the import jobs, installing the app and using it offline, and the end-to-end run. The owner declared its gate passed on 24 Nov 2026. Phase 2 is complete (T2.1 to T2.14); the owner declared its gate passed on 2 Dec 2026, on the twenty-six cards run on staging, so the app is usable in the build plan's word: T2.1 (the AI binding and the model runner), T2.2 (imports in stages, with a daily limit), T2.3 (a draft from pasted text), T2.4 (a link whose page has no recipe data), T2.5 (the screen for photographing a sitting of cards), T2.6 (importing those photographed cards), T2.7 (ingredient lines the rules cannot read, read by a model), T2.8 (organizers a model suggests from the household's own), T2.9 (each step's time and the ingredients it uses, in the editor and in cook mode), T2.10 (translating a draft into English, asked for in review), T2.11 (the record a save keeps of what review changed, the import report, and running saved cards again under another profile), T2.12 (the screens importing with AI added or changed, in the accessibility check) and T2.13 (what an import costs, in the import report and the AI log: about 280 Neurons, $0.0031, a photographed card; the owner saw both limits hold on staging) are built, and since 2 Dec 2026 the owner chooses the set of AI models in the app. The owner has checked T2.1 to T2.10 with a real model, and on 1 Dec 2026 ran T2.11's comparison on twenty-six of the household's cards and chose `standard` as the default profile; `docs/phase-2-plan.md`, "As built", has the numbers and says what is still open: an Android phone, and how many of the cards were handwritten.** **Phase 3 is complete (T3.1 to T3.12); the owner declared its gate passed on 12 Dec 2026**, on seventeen videos from TikTok, Instagram and YouTube imported on production (`docs/phase-3-plan.md`, "As built"). The acceptance checks of T3.7, T3.8 and T3.9 (a link by the Android share sheet, the iPhone Shortcut and email) are still to be run, when Access is replaced; they are not done. The workspace, a Worker with a health route, CI, the feature spec, the shared schema package, the deploy pipeline, the web app's shell, design tokens and mock harness, all four core screens (recipe list, recipe view, recipe editor, cook mode) drawn as mock screens, the database schema with its migrations, and sign-in (the auth middleware, the Access and dev providers, `/api/v1/me`) exist. The recipe list at `/`, the recipe view at `/recipes/<slug>`, the editor at `/recipes/new` and `/recipes/<slug>/edit`, cook mode at `/recipes/<slug>/cook`, the manage screens at `/manage`, importing from a link or from pasted text at `/add`, photographing cards at `/add/photos`, a link shared from another app at `/add/shared`, an import's review at `/imports/<id>/review`, the import report at `/manage/import-report`, the AI log at `/manage/ai-log` and the choice of AI models at `/manage/ai-models` are connected to data, photos and attachments included. Recipes and the photos that have been shown are kept on the device, so the list, a recipe and cook mode open with no connection. When a pull request changes a command or path below, it updates this file in the same pull request.

## Read first

- `docs/build-plan.md` is the design doc: scope, architecture, roadmap, phase gates and the nine decisions. On 3 Dec 2026 the owner moved Phase 4 (meal planning, shopping lists and the Home Assistant API) to the end of the roadmap as a decision point: it is not committed, and Phase 5 follows Phase 3. **Its decisions are made. Do not reopen them.** If something in it conflicts with a fact you can verify, stop and say so; do not work around it quietly.
- `docs/implementation-plan.md` covers Phases 0 and 1: framework, repo layout, data model, shared schema, auth, import jobs, testing and deploys, and the task list (T0.1–T0.13, T1.1–T1.16). Its "Decisions since the build plan" section records later decisions by the owner; where one amends the build plan, it wins.
- `docs/phase-2-plan.md` is the plan for Phase 2 (AI import): how a staged import runs, the rules every AI step follows, the owner's decisions and their defaults, and tasks T2.1 to T2.14. The owner approved it on 23 Nov 2026 and said to build T2.1 to T2.5 ahead of the Phase 1 gate, and then T2.6. The Phase 1 gate has since passed, and on 24 Nov 2026 the owner said to go on with T2.7 to T2.10, and then with T2.11 and T2.12 together. On 2 Dec 2026 the owner said to start T2.13 and then T2.14, the gate run, and the same day declared the gate passed on the run already made on staging: Phase 2 is complete. A workaround met in ordinary use becomes an issue.
- `docs/phase-3-plan.md` is the plan for Phase 3 (social-media video import, the fetcher in a Cloudflare Container, and the share sheet, the iPhone Shortcut and email-a-link), with tasks T3.1 to T3.12. The owner said on 2 Dec 2026 to go on to Phase 3, and decided the same day that nothing may depend on something installed at home; the owner approved the plan the same day, with its defaults. T3.1 tried the Container on real links; the owner settled it on six posts across the four platforms, all reached, and said the same day to go on to T3.2 to T3.5, which are built, and on 3 Dec 2026 to T3.6, T3.7, T3.8 and T3.9, which are built. The owner also said they will evaluate replacing Cloudflare Access with the app's own sign-in, managed in the app by a signed-in admin; nothing is decided, and Access stays until it is. The acceptance checks of T3.7, T3.8 and T3.9 (a link by the Android share sheet, the iPhone Shortcut and email, on production) are moved to that work: whoever replaces Access runs them, and gives the Shortcut a way to sign in without Access. Do not count them as done, and do not let them be dropped. T3.10 (the end-to-end run and the accessibility check for videos) is built, and so is T3.11 (what a video costs: the fetcher's time kept with each import, and the import report saying what it cost); its figures are the owner's to measure. On 3 Dec 2026 the owner said to start T3.12, the gate run. It is the owner's, on production, with links pasted on Add; `docs/operations.md` has its steps and sheet. On 12 Dec 2026, after the fixes it found, the run's count met decision 8, and the owner declared the gate passed: Phase 3 is complete. `docs/phase-3-plan.md`, "As built", has the sheet.
- `docs/phase-5-plan.md` is the plan for Phase 5 (household extras: favorites, ratings, cookbooks, comments, the made-it timeline, conversions, print, share links, many links at once, importers from files, and export), with tasks T5.1 to T5.13. The owner approved it on 12 Dec 2026 with every default. T5.1 (the collections in the API: favorites, ratings, cookbooks, comments and the made-it timeline, with the list's new filters and sorts) is built, and T5.2 (their design) is drawn on the mock screens (`/mock/recipe/<slug>`, `/mock/list`, `/mock/cook/<slug>`). T5.3 has connected favorites, ratings and cookbooks to the real recipe view and list, T5.4 the comments, the made-it timeline and cook mode's Done, T5.5 shows a recipe in US or metric measures, and T5.6 prints one. Its decision 6 amends the rule below that nothing an importer produces is saved until a person confirms it on review: drafts read from a file with no model and nothing to check may be confirmed together, by a person, from their batch. The rule's wording changes when T5.10 builds it.
- `docs/sign-in-plan.md` is the plan for replacing Cloudflare Access on our install with the app's own sign-in (passkeys, invites from the owner, sessions, a device token for the iPhone Shortcut, the setup secret), brought forward from Phase 6 at the owner's request of 12 Dec 2026, with tasks T6.1 to T6.7. It ends with the checks of T3.7 to T3.9 on production. The owner approved it on 12 Dec 2026 with every default. T6.1 (passkeys and sessions in the API), T6.2 (invites and members in the API) and T6.3 (device tokens for the iPhone Shortcut) are built, T6.4 (the design) is drawn on the mock screens (`/mock/sign-in`, `/mock/setup`, `/mock/invite`, `/mock/your-sign-in`, `/mock/members`), and T6.5 has connected it: Sign in at `/sign-in`, Setup at `/setup`, an invite at `/invite`, Your sign-in at `/manage/sign-in` and Members at `/manage/members`, the band's sign-in in place, and signing out clearing the device. None of it is used on staging or production until the cutover (T6.6) sets `AUTH_PROVIDERS` there. T6.6 is prepared: the app tells Access's redirect from its own 401 (`useSignedOutBy()`), so the band offers a passkey only where one can get in, and `docs/operations.md` is written for an install with no Access, with the cutover as the owner's checklist ("The cutover from Access"). Its steps, and their checks, are the owner's to run, staging first; until a hostname is cut over, Access stays in front of it. Phase 5's share links (T5.7) wait for its cutover.
- `PRODUCT.md` records who the app is for and what it must preserve. `apps/web/DESIGN.md` records the visual system, "Recipe tin", which the owner chose. Read both before any UI work. `apps/web/.impeccable/` holds the design workflow's surface briefs and the design system's machine-readable sidecar.
- `docs/operations.md` describes deploys and the one-time setup. It names settings and never gives their values.
- `docs/feature-spec.md` decides how the Phase 1 screens behave. Build screens from it, and change it in the same pull request when a screen has to differ.

## How to work

- One task from the implementation plan per pull request. Put the task ID in the title, for example `T1.4 Search and filters`.
- A task is done when its acceptance checks in the plan pass. Say which you ran and which you could not.
- Stay inside the current phase. A missing Phase 2 feature is not a bug in Phase 1.
- If a task needs a change to the data model, the shared schema or a rule below, update `docs/implementation-plan.md` in the same pull request.
- Check Cloudflare specifics against the live docs before relying on them. Limits and package names move: the Vitest integration was renamed during planning. The plan's first table lists what was verified and when.

## Layout

```text
wrangler.jsonc        Worker config at the repo root (the Deploy button needs it there)
apps/worker/          Hono API, queue consumer, auth, Drizzle schema, migrations
  src/app.ts          createApp(): the routes, and which of them need a member
  src/auth/           The auth middleware, one file per identity provider, members;
                      session.ts (passkey sessions and their cookie), webauthn.ts (what a passkey must answer),
                      device.ts (the Shortcut's device tokens and what their scope lets through)
  src/routes/auth.ts  The app's own sign-in: setup, sign-in, sign-out, invites used, a member's passkeys and sessions
  src/routes/members.ts  The owner's members and invites
  src/db/schema.ts    The tables. Change it, then run pnpm db:generate
  src/routes/         One file per resource, mounted in createApp()
  src/http.ts         jsonBody(), queryParams(), the shared error body
  src/db/recipes.ts   The recipe repository: createRecipe, updateRecipe, loadRecipe, deleteRecipe
  src/db/lists.ts     Organizers, foods, units and labels
  src/db/marks.ts     A recipe's marks (the member's favorite and rating, the household's ratings,
                      last made), read as columns beside the recipe or the list's rows
  src/db/collections.ts  Phase 5's collections: marks set, comments, the made-it timeline, cookbooks
  src/db/importJobs.ts  Import jobs: create, claim, advance to the next stage, finish, fail, requeue;
                      comparisons (startComparisons, finishComparison) and the report (importReport)
  src/db/assets.ts    The rows behind photos and attachments
  src/ai/             The model runner: runner.ts (one call, checked), profiles.ts (which model does what),
                      failure.ts (what a failed call means), prompts.ts (what each job is told, with a version),
                      log.ts (the runner with every call written down), standIn.ts (a scripted model for
                      localhost), cost.ts (what calls cost, from their tokens). The only code that uses env.AI
  src/db/aiCalls.ts   The log of AI calls: recordAiCall, and aiLog, which adds it up
  src/db/settings.ts  What the household set in the app: the set of AI models the owner chose
  src/email.ts        A link sent by email: receiveEmail(), the Worker's email() handler (Email Routing)
  src/media.ts        Files in R2: store (with the two smaller sizes), remove, sweep; sniffType();
                      a video import's fetched media under import-media/ (keepImportMedia, removeImportMedia)
  src/fetcher/        The video fetcher: container.ts (the Durable Object that starts the Container),
                      index.ts (fetcherFor(), the tool the rest of the Worker asks), standIn.ts (a scripted
                      fetcher for localhost), cost.ts (what its time cost). The only code that uses env.FETCHER
  src/imports/        runner.ts (the queue handler and one stage of one run), handlers.ts (one handler per kind), url.ts (a link),
                      text.ts (pasted text), photo.ts (a photographed card), build.ts (a draft from text, by a model),
                      sourceCheck.ts (is it in the text?), picture.ts (the picture a link's page names),
                      details.ts (lines the rules cannot read, read by a model and checked against the line),
                      organizers.ts (which of the household's own organizers fit, asked beside the write-up),
                      translate.ts (a draft's words in English, with its amounts checked)
                      video.ts (a video import: the post's text through the fetcher, the download, listening,
                      the words on screen and the write-up, or a bookmark; following a short link)
                      captions.ts (a caption file's words), heard.ts (lines only heard, amounts said otherwise)
                      start.ts (startLinkImport() and enqueue(): a link's import, however it arrived)
                      oembed.ts (what a platform's oEmbed says of a post; the owner's fetcher check asks it,
                      imports do not: the post text comes from the fetcher, Phase 3 plan decision 14)
  migrations/         One folder per migration; applied by Wrangler, in order
apps/web/             Vite React PWA; builds to apps/web/dist, served as static assets
  src/styles/         tokens.css (the design tokens) and app.css (Tailwind theme, base styles)
  src/api/            client.ts (api(), the three errors), queries.ts (TanStack Query hooks), session.ts,
                      saveRecipe.ts (the editor's save), assets.ts (assetUrl(), uploads, making a photo smaller)
                      persist.ts (the cache kept on the device), sync.ts (copying every recipe to the device),
                      sentPage.ts (the bookmark, and reading a page it sent)
                      passkeys.ts (the browser's half of a passkey, each step a SignInOutcome),
                      signOut.ts (signing out, and what it clears on the device), clipboard.ts (Copy and Share)
  src/sw.ts           The service worker; src/sw/rules.ts holds what it keeps, as plain functions
  public/             The manifest and the icons
  src/shell/          The frame every screen sits in: header, navigation, the signed-out band
                      (SignedOutBand.tsx: the band, and the sheet that signs in again where the page is)
  src/ui/             Shared components: Button, DividerTabs, RecipeRow, Page, Notice, Sheet, Chip, Field, Picker
  src/pages/          Product screens. A screen is given its data as props and fetches nothing itself.
                      A page (RecipesPage.tsx) is the container that fetches and hands the screen its data.
                      CapturePage.tsx holds a sitting's pile of cards and sends it.
                      signin/ is Sign in, Setup and an invite: the pages before sign-in, full screen;
                      manage/YourSignInScreen.tsx and manage/MembersScreen.tsx are the rest of sign-in;
                      SignInPages.tsx, YourSignInPage.tsx and MembersPage.tsx connect them
                      report/ is the import report and the AI log; their words and sums are plain functions
                      in reportWords.ts and aiLogWords.ts
  src/mock/           The /mock harness: the same screens fed from fixtures, for design review
packages/schema/      @recipeflare/schema: Zod schemas, types, formatting, fixtures
scripts/              Small Node scripts used by the root package scripts
e2e/                  The end-to-end run (Playwright): the main path, accessibility, load time;
                      passkeys/ is signing in, against a server with passkeys only
services/fetcher/     The video fetcher: a Dockerfile (yt-dlp, Deno, ffmpeg, gallery-dl) and the small
                      Node program in it that answers the Worker. Runs as a Cloudflare Container
docs/                 Build plan, implementation plan, feature spec, operations
```

## Commands

Run from the repository root. Needs Node 22.12 or later and pnpm 10 (`corepack enable` picks the pinned version).

| Command | Does |
| --- | --- |
| `pnpm install` | Install dependencies |
| `pnpm dev` | Worker (`wrangler dev --local`, port 8787) and web app (Vite, port 5173) together. Open `http://localhost:5173`; Vite proxies `/api` to the Worker. No Cloudflare account is needed, and no model can be reached |
| `pnpm build` | Build the web app into `apps/web/dist` |
| `pnpm lint` | Biome lint and format check. `pnpm format` applies fixes. Markdown is not formatted |
| `pnpm test` | All Vitest projects once: `schema` (Node), `worker` (Workers runtime), `web` (happy-dom), `fetcher` (Node). `pnpm test:watch` re-runs on change |
| `pnpm test --project worker` | One project. A file path or `-t "name"` narrows it further |
| `pnpm e2e` | The end-to-end run: builds the app, serves it from a local Worker on port 8799 with an empty database of its own, and drives it in a phone-sized Chromium. The sign-in specs (`e2e/passkeys/`, the project `passkeys`) run against a second Worker on port 8798, with passkeys only and a database of its own; `--project phone` or `--project passkeys` runs one half. Needs `pnpm exec playwright install chromium` once, or `PLAYWRIGHT_CHROMIUM_PATH` set to a Chromium already on the machine. A file path narrows it |
| `pnpm typecheck` | Regenerate the Worker's types, then run TypeScript in every package and in `e2e/` |
| `pnpm types` | Regenerate `apps/worker/worker-configuration.d.ts` from `wrangler.jsonc`. The file is git-ignored; run this after changing bindings |
| `pnpm db:generate --name <what_changed>` | Write a migration for a change to `apps/worker/src/db/schema.ts`. Add `--custom` for an empty one to write by hand |
| `pnpm db:check` | Fail if the schema has a change with no migration. CI runs it |
| `pnpm db:migrate:local` | Apply migrations to the local database that `pnpm dev` uses |
| `pnpm run deploy --dry-run` | Build and bundle the Worker without contacting Cloudflare. Add `--env staging` for the staging config. CI runs both |
| `pnpm run deploy:staging`, `pnpm run deploy` | Real deploys. They run from GitHub Actions, not from a laptop; see `docs/operations.md`. Use `pnpm run`: bare `pnpm deploy` is a different pnpm command |

To see the built app served by the Worker alone, as in production: `pnpm build`, then `pnpm dev:worker`, then open `http://localhost:8787`.

To be signed in locally, copy `.dev.vars.example` to `.dev.vars` and run `pnpm db:migrate:local` once. The same file sets `AI_MODE=stand-in`, which answers an import that needs a model with a scripted reading, and `FETCHER_MODE=stand-in`, which answers a video import with a scripted fetcher, on localhost only. `AUTH_MODE=dev` signs you in as `DEV_MEMBER_EMAIL`, on localhost only: the app opened from a phone by the computer's network address is not signed in. Without `.dev.vars` every API route except health answers 401.

## Rules that are easy to break

### Shared schema

- `packages/schema/src` holds one module per concern: `recipe.ts` (the three recipe shapes), `draft.ts` (importer output, `checkDraft`, `draftToInput`), `parse-ingredient.ts` (the line parser), `matching.ts` (`unitMatcher`, the lists a name is matched against), `lists.ts` (organizers, foods, units, labels, members, assets), `sections.ts`, `format.ts`, `slug.ts`, `url.ts` (`canonicalUrl()`; `videoLink()` and `canonicalVideo()`: whether a link is a video, and its one address; `withoutLinks()`: words with every address written "[link]"), `name-key.ts`, `duration.ts` (ISO durations, and `readStatedDuration()` for a time in words), `step-details.ts` (`statedStepTime()` and `namedIngredients()`: what a step says about itself), `id.ts`, `import-job.ts` (`firstLink()`: the link among a share's or an email's words), `json-ld.ts` (`findRecipe`), `language.ts` (`looksEnglish()`, `draftText()`), `review.ts` (`compareWithDraft()`: how far a saved recipe is from a draft; `isMinorFixes()`), `post-text.ts` (`postHasRecipe()`, `namedSites()`: what a video's post text holds and names; `videoSource()` and `videoSourceParts()`: a video's words, labeled by part, and read back; `fromTheVideo()`: whether they include anything from the video itself, said or shown), `fetcher.ts` (what the video fetcher answers), `ai.ts` (the AI tasks and the check route), `api.ts`, `collections.ts` (marks, comments, the made-it timeline, cookbooks), `convert.ts` (`convertLine()`, `stepTemperatures()`, `stepInUnits()`: a recipe in US or metric measures, and an oven's other scale). Import from `@recipeflare/schema`.
- Fixture recipes, lists and import jobs are imported from `@recipeflare/schema/fixtures`, never from the main entry, so they stay out of production bundles. Six are invented and three come from sample cards the owner supplied (ingredient lines as written, steps reworded, no photos). Do not add text copied from a site or a book.
- Size caps live in `LIMITS` in `primitives.ts`. The one-batch save depends on them; change one only together with the plan's save section.
- The JSON Schema export of `RecipeDraft` has a snapshot test. When you change the draft on purpose, review the diff and update it with `pnpm test -u`.
- "From" on a recipe is `sourceName` in the API and `source_name` in the database.
- Match unit names with `unitMatcher()`. A one-letter unit matches by exact case only ("t" is a teaspoon, "T" a tablespoon); do not lowercase unit text before matching.
- Every recipe shape comes from `@recipeflare/schema`. The API validates with it, the editor uses it as its form resolver, and import output is validated with it. Do not define a second recipe type anywhere.
- `RecipeDraft` must stay exportable to JSON Schema: plain objects, arrays, strings, numbers and nullables only. Cross-field checks go in `checkDraft()`.
- A draft's `doubts` are what the importer was unsure of. Review lists each one; do not drop them on the way to the editor.
- An ingredient line keeps its `originalText`. Parsing fills the structured fields beside it and never overwrites it.
- The ingredient parser in the shared package is rules only in Phase 1 and must run in the browser with no network. It never creates foods or units.
- The parser reads only what it is sure of; a wrong reading is worse than none. It never takes a food from inside a longer name ("peanut butter" is not butter). A change to its rules comes with corpus lines in `parse-ingredient.test.ts`, including lines the new rule must leave alone.

### Design

- Colors, type sizes, radii and touch sizes come from the tokens in `apps/web/src/styles/tokens.css`, through Tailwind classes such as `bg-surface` and `text-ink`. Do not write a hex color or a `dark:` variant in a component; the tokens switch with the theme.
- A new color token needs its pairings added to `tokens.test.ts`, which checks WCAG contrast in both themes.
- One ink for all text. Hierarchy comes from size and weight; there is no gray or "soft" text token, and a test fails if one is added.
- Rule red has two jobs: the line a title sits on, and adding a recipe. Save, cook and confirm use the primary button. Delete is a quiet button with an icon. Problems go in the `Notice` band with an icon, never in red text.
- A category keeps one divider color wherever it appears. Get it from `stock.ts`; do not pick colors per screen. The color is stored on the category (`Organizer.color`), chosen by the API when the category is created.
- Rows are ruled, not carded: hairlines in ruling blue, no shadows. No paper textures, handwriting fonts or serif display type.
- Every link, button and tab is at least 44 by 44 CSS pixels. Use `min-h-touch` and `min-w-touch`.
- Fonts and icons are self-hosted. Nothing is fetched from a font or icon service, because the app must work offline.
- Mock screens live under `/mock`, load on demand, and are the only code that imports fixtures. Nothing in the app links to them: they are reached by typing the address. A mock screen renders the product screen from `src/pages/` with fixture data; do not draw a second copy of a screen for the mock. `src/mock/scenes.ts` loads with the router, so it must not import fixtures.
- Text boxes have no gray placeholder. A placeholder is ink at regular weight; a label above the box is better.
- A panel over the page is the `Sheet` component, a native modal dialog. It is the only thing that casts a shadow.
- The recipe prints as itself: Tailwind's `print:` classes on the recipe view leave out the shell, the tabs, every control and what the household keeps beside it, and `tokens.css` restates the light colors under `@media print`, so the paper is ink on white in either theme (`tokens.test.ts` holds them to the light values). Something new on the recipe view that is a control, or the household's, gets `print:hidden`; `e2e/print.spec.ts` fails on a button that prints.
- A screen's main actions go in a bar that sticks to the bottom at `bottom-[var(--rf-nav-height)]`, so it sits on top of the phone's navigation bar. The navigation takes its height from the same token; change one only through the token.

### Web data

- Every request goes through `api()` in `apps/web/src/api/client.ts`, with a schema from `@recipeflare/schema` for the answer. Do not call `fetch` for the API anywhere else, and do not import the Worker's types into the web app.
- Server state lives in TanStack Query, through hooks in `queries.ts`. A screen in `src/pages/<area>/` still fetches nothing: its page component calls the hooks and passes props.
- `api()` uses `redirect: "manual"`. That is how a session that has run out is told from a dropped connection; do not change it.
- A session that has run out is handled in one place: `api()` marks it, and the shell shows the band with "Sign in again". `api()` marks how: Access's redirect (`"redirect"`) or the app's own 401 (`"refused"`). Only after a 401 does the band offer a passkey, or send a device to Sign in: a request Access turned away is turned away again until Access's own sign-in. A screen may take a `signedOut` prop to say what it cannot show; it does not offer its own way back in.
- A route that needs no member (the install's sign-in state, an invite, a passkey's options, signing in) is asked with `beforeSignIn`: its 401 is a refused passkey, thrown as an `ApiError`, and its answer neither shows nor takes away the band. A step that signs someone in calls `markSignedIn()` itself.
- A page that holds work found nowhere else (a pile of photographed cards, an unsaved edit) says so with `holdWork()` from `api/session.ts`, and releases it when that is no longer so. Where Access signs people in, while any page does, the band's sign-in opens in a new tab: the plain link would take the page away, and a phone does not ask before leaving. The band asks the server again when the tab is come back to. Where passkeys do, the band signs in in a sheet over the page and nothing is left.
- The app opens from the device whether or not the session is still good. A page where a lot is done before anything is sent asks the server once as it opens (`fetchMe()`), as the capture page does, so that being signed out is said before the work and not after.
- What a list shows (search, filters, sort) is in the page address, read with the route's `validateSearch` and written with `navigate({ search, replace: true })`. A recipe's scale and its measures (`?units=metric`) are in its address the same way, on the recipe and in cook mode (`recipeSearch()` in `pages/recipe/recipeFacts.ts`).
- A screen offers an action only when it is given the handler for it: the recipe view shows Cook and Edit when it has `onCook` and `onEdit`. Do not show a button that does nothing.
- What the household keeps beside a recipe reaches a screen as one prop: `household` on the recipe view (`pages/recipe/household.ts`), `collections` on the list (`pages/recipes/Cookbooks.tsx`), `madeIt` on cook mode. Without it the screen shows none of it, and with it each change is offered only with its handler, which answers with an outcome (`{ ok }` or a message the screen shows) and never throws. A page turns a mutation into one with `outcomeOf()` (`api/outcome.ts`). `household` without `timeline` or `comments` shows neither; the recipe page hands over `undefined` for either when it could not be fetched and nothing of it is on the device, and `null` while it loads. The list's address holds `favorites`, `minRating` and `book` (the cookbook open, by slug); a cookbook stays open while only the sort changes (`changedState()`).
- A change (a delete, a save) is a mutation hook in `queries.ts` that invalidates what it made stale. The screen is told when it is under way and when it failed, and says so in a `Notice`.

### Offline

- The service worker (`src/sw.ts`) keeps the app's own files and photos, and nothing else. It never answers a request for the API's JSON, and never a page load under `/api/` or `/cdn-cgi/`.
- `/cdn-cgi/` is Cloudflare's, on the app's own hostname. Access ends a sign-in with a page load there, and that page load sets the session. `servesApp()` in `src/sw/rules.ts` leaves it to the network; answered with the app, nobody whose session has run out can sign in again, and a device in that state cannot fetch a fix. `e2e/sign-in-again.spec.ts` holds it. Do not widen what the worker answers on a page load without thinking of addresses that are not ours.
- Whether an answer may be kept is `mayKeep()` in `src/sw/rules.ts`: a plain 200 from this origin, not redirected. Do not loosen it. A session that has run out arrives as a redirect to the sign-in page, and that must never be stored in place of a file.
- The rules the worker follows are plain functions in `src/sw/rules.ts`, with tests. Put a new rule there, not in the event handlers.
- A new version of the app never takes over under someone using a page. It takes over only when a page asks it to (`registerServiceWorker.ts`): a page that has just loaded and has not been touched, or the next page load. Every open page then loads itself again, so none runs half old and half new. Do not call `skipWaiting()` at install, and do not ask for a takeover from anywhere else.
- Recipe data offline is the query cache, kept by `persist.ts`. Only whole recipes (`["recipes", "one", slug]`), the household's lists (`["lists", …]`, the cookbooks among them) and what the household keeps beside a recipe (`["household", …]`: its timeline and its comments) are kept. What is read back is not checked against the schema, so a change to a kept shape raises `KEPT_SHAPE`.
- `sync.ts` copies every recipe to the device through the ordinary list and recipe routes. A recipe whose last change is newer than its copy is fetched again; one whose marks (`mine`, `ratings`, `lastMade`) differ takes them from its list row, because marks never change a recipe's `updatedAt`. A copy written while its fetch was on its way (a mark just set) is newer and stays. It runs only in the real app, where `App` is given a persister; `renderAt()` gives none, so tests never start it.
- Offline the list is answered by `listOffline()` from the copies on the device. A device with no copies shows the could-not-load state, not "No recipes yet".
- The icons in `public/` are drawn from `icon.svg`. Change the SVG and redraw them; do not edit a PNG.

### Photographing cards

- The capture screen (`apps/web/src/pages/capture/`) is at `/add/photos`, reached from Add, "From photos". `CapturePage.tsx` holds the pile and sends it; `/mock/capture` draws the same screen and sends nothing.
- A sitting is a list of cards, each a list of sides, changed only through the plain functions in `captureState.ts`. The screen holds no pile of its own: it is handed the cards and says what the cook did.
- Import sends one card at a time: its photos (`uploadAsset(file, "original")`), then `POST /imports` with `{ kind: "photo", photos, card }`. A card that has gone leaves the pile, and `sentSides` is what stops a second try from sending a photo twice. Do not send a sitting as one request: a dropped connection must lose nothing already sent.
- A card keeps its number. The page sends its place in the sitting (`card`), the list calls an untitled card by it ("Card 7"), and the cards left after a partial send are numbered from `numberFrom`. That number is how a failed card says which paper card to photograph again.
- A card's photos become the import's own `original` assets when the import is created (`createPhotoImportJob()`), front first. From there they go the way every import picture does: the save gives them to the recipe as its original card, and removing the import deletes them. `keepPicture()` clears only a job's `cover`; do not let it or anything else clear a job's other assets.
- A card is read in two stages, one model call each (`imports/photo.ts`): `read` copies out what is written and says which words it was unsure of, and `build` is the same code as for pasted text. Do not make a draft straight from the pictures: the check against invented words needs the text in between.
- A reading cut off at its limit is kept only when every side was written out whole and it was the list of doubts that ran on (`salvageReading()` in `imports/photo.ts`). The card then goes on with the doubts that were finished and one more saying the list was cut off. A reading cut off inside the card's own text fails: half a card must not pass for a whole one.
- The reader is told to keep its list of doubts to ten. On 1 Dec 2026 eight of the owner's twenty-three cards failed at the read stage with an answer cut off at its limit, each time it was tried.
- The reader is shown a JPEG or a PNG as it was sent; the phone has already made it smaller. A card with nothing readable fails with `unreadable`; it is not guessed at.
- The reader is waited for three minutes (`READ_TIMEOUT_MS`), twice as long as other calls: on the first real cards it was often still at work when the usual wait ran out. A call asks for its own wait with `timeoutMs` on the request.
- In review, the original of a card is its photos and no text, and Save is "Save and next card" while another photographed card waits: it goes to the oldest one waiting (`nextCardAfter()` in `EditorPage.tsx`). Which one is asked of the imports list as it stands after the save, not as the page was drawn. After the last card, Save goes to the recipe list, not to the recipe. A card waiting to be typed in by hand is not next.
- The camera is a file input with `capture`, so every photo leaves the page and comes back. Do not replace it with a live viewfinder: this works on both phones, behind sign-in, with no permission to ask for.
- The two buttons pressed for every card, "Add the back" and "Next card", are the action bar. "Import" sits at the end of the pile. Do not move Import into the bar or the capture buttons out of it.
- Nothing is sent until Import.
- The pile is kept on the device as it is made (`apps/web/src/api/pileStore.ts`, a database of its own beside the recipes' copy): each photo by itself, as it will be sent, and the pile's shape beside them. `CapturePage` reads it back as it opens and writes every change. A sitting must survive a reload, a phone dropping the page while its camera is open, and signing in again: on 1 Dec 2026 the owner lost more than twenty photographed cards to a pile that lived only in the page. Do not go back to holding it only in memory.
- Which sides reached the server (`sentSides`) is kept with the pile, so that a second try after a reload does not send a photo twice. A card that was sent or removed is let go of, photos and all (`keepPile()` sweeps them).
- `kept` on the screen says the device is keeping the pile. Only when it is not (a private window, no room) does leaving ask first, and does the page hold work (`holdWork()`) so that signing in again opens beside it. Do not ask a question whose every answer keeps the cards.
- When what is kept changes shape, raise `SHAPE` in `pileStore.ts`; a pile in the old shape is then let go, not misread.

### Manage screens

- All six lists use one screen, `ManageListScreen`. A list differs only in its words and in the boxes an entry has (`ManageField`), which `ManagePage.tsx` supplies. Do not write a seventh screen for a new list.
- The screen is told how a change went (`ManageOutcome`) and shows a refusal where it belongs: a taken name under the name box, anything else in a `Notice` in the sheet.
- A food or unit that recipes use has no Delete button; the sheet says why. Do not offer a button and then refuse.
- Saving a unit sends every field the API takes, including those with no box yet, so nothing is reset by a rename.

### Recipe editor

- The editor's value is `EditorValue` in `apps/web/src/pages/editor/editorState.ts`. It is not the saved shape: numbers are the text typed, and ingredients and steps are flat lists in which a section is a divider row. `checkEditorValue()` turns it into `RecipeInput` and ties every problem to a field or a row. Validation rules stay in the shared schema; the editor only adds what the schema cannot see, such as "lots" typed for servings.
- There is no form library. Do not add one for a single field.
- A closed row is one button. It is named by a hidden word or two (`ClosedRow`'s `label`: "Edit", "Edit step 2:") followed by everything the row shows. Do not give it an `aria-label`: that would replace what the row shows, and a screen reader would never say how a line was read.
- A picker's button is named by its label and by the value it shows, together (`aria-labelledby` with both IDs: "Unit cup"). Named by the label alone, saying what is on the button does not press it, and the accessibility check fails.
- Rows are reordered with dnd-kit through `SortableRows`. Dragging starts from the handle only, so a row scrolls the page as usual.
- A food the household does not have is a name on the line (`newFood`) until the cook confirms it at save. Typing never creates a food. Units are created only from the unit picker.
- "Read with AI" is offered only on a line that is as written, only when the screen is handed `onReadLine`, and only when the cook presses it. The handler answers with a `LineReading` and never throws; the row says what came of it. What it fills in is undone by "Keep as written".
- A model's reading arrives as names. They are matched to the household's own with `matchReading()` from the shared package, in the editor and in review alike: a food it lacks rides on the line as `newFood`, a unit it lacks is left out.
- A step's time and its ingredients are read from its words by the shared rules (`stepReader()` in `editorState.ts`), when it is typed and when an import's review opens. No model is asked. The rules read only what they are sure of: one stated time, and an ingredient the step names; two times, a range, or a name two lines share give nothing. Do not make them choose.
- A step is read again only through `retextStep()`, when its words change: what the cook set by hand is kept, and a step with neither a time nor an ingredient counts as never read. Nothing reads the steps of a recipe that is merely opened and saved; a test holds that.
- `checkEditorValue()` takes a deleted ingredient line off the steps that used it. The schema refuses a step that names a line the recipe does not have.
- The editor reads a line with `ingredientParser()` from the shared package, handed to it as the `parse` prop. `ParsedLine` and `LineParser` are the shared package's types.
- A unit or an organizer made in a picker exists only in the editor until the save (`EditorPage.tsx`). `saveRecipe()` in `apps/web/src/api/saveRecipe.ts` then creates what the recipe still uses, creates the confirmed foods, swaps the editor's own IDs for the server's, and saves the recipe. Do not post to the lists from a picker: an abandoned recipe must leave nothing behind.
- Creating is "create or find": a name that is already taken answers with the entry that has it, and the save uses that. This is what makes a save safe to try again.
- The page asks before the cook leaves with unsaved changes, by any way out: `useBlocker` for the navigation and the back button, and the browser's own question for closing the tab. It reads the unsaved state from a ref.
- A conflict offers three ways on and takes none by itself: reload theirs, save over it from their version, or keep editing.

### Sign-in screens

- Sign in, Setup and an invite fill the screen, like cook mode: `isSignInPage()` in `shell/nav.ts`, which `isFullScreen()` asks, names their addresses (and their mocks'). Nothing on them leads into the app, which they come before. They sit in `SignInFrame`: the navy band with the app's name, one card, and the passkey as the card's primary button (`PasskeyStep`).
- A sign-in handler answers with a `SignInOutcome` (`pages/signin/signInOutcome.ts`) and never throws. A refusal of one box goes under that box; a prompt closed without a passkey is said quietly, with no alarm.
- The sign-in page names the app and nothing of the household, by the owner's decision: anyone can open it.
- A token or an invite's link is shown once, as it is made, read-only, with Copy (and Share for a link). Closing its sheet lets go of it; do not keep it anywhere to show again.
- Every passkey step goes through `api/passkeys.ts`, which hands the phone the server's options as they are and maps every way it can end to a `SignInOutcome`. Do not call `navigator.credentials` anywhere else.
- A signed-out device that keeps no recipes goes to Sign in (`?return=` the page it was on, checked by `safeReturn()`), once; one that keeps recipes stays on them, with the band. Where passkeys are on, the band's Sign in again is the sheet; where only Access is, its link.
- Signing out (`signOut()` in `api/signOut.ts`) ends the session on the server first, then lets go of everything the device keeps of the household's: the query cache but `["auth", …]`, the recipes' copy, the photos the service worker kept, cook mode's ticks and the pile of photographed cards, which the sign-out sheet asks about first. Something new the device keeps of the household's is let go of there too. A session that runs out clears nothing.
- What the install says of itself and of who is signed in right now is under `["auth", …]` in the query cache, never kept on the device: an invite asks the server who is signed in, not the copy.

### Cook mode

- Cook mode fills the screen. `isFullScreen()` in `apps/web/src/shell/nav.ts` decides which addresses have no header and no navigation: one that ends in `/cook`.
- The shell asks `isFullScreen()` of the page that is on screen (`resolvedLocation`), not of the address being gone to. If the frame changes before the page does, the page is mounted a second time inside the new frame; cook mode then starts a fresh session just as the cook leaves, which undoes Done.
- Ticks and the scale live on the device, not on the server, in `localStorage` under `recipeflare:cook:<recipe id>` (`cookSession.ts`). They expire twelve hours after the last change and are cleared by Done. Do not send them to the API.
- A hidden input inside a scrolling list needs a `relative` parent. Without it the input is placed against the page, does not scroll with the list, and makes the whole page scroll. `CheckRow` and the scale switch do this.
- A step that is not ticked shows, under its words and inside its row, the time it states and the ingredients it uses, each written by `IngredientText` (`pages/recipe/measures.tsx`) at the session's scale and in its measures, as the ingredient list writes it. Do not format a step's ingredient a second way: its amount and the list's must never disagree. Nothing under a step is pressed.
- A done step is never faded. It takes the sunk ground and the ordinary text size, and its tick is an outline, not a filled box.
- `beside:` and `short:` are this app's own Tailwind variants, defined at the top of `app.css`: a screen wide enough for ingredients beside steps (a tablet or a phone on its side), and a screen too short to spare a line.

### Conversions

- A recipe in other measures is a rule in the shared package (`convert.ts`), run in the browser: nothing is sent and nothing saved changes. A line is converted only from a unit of the household's with a standard (`standardsOf()` on the units list), volume to volume and weight to weight. Never volume to weight: that needs a food's density, and a wrong amount is worse than none.
- A range ("1-2 cups") is kept as written: the parser keeps its first number, so the rule asks `statesRange()` of the line's own words. A US or metric unit with no usable standard is kept as written and marked so; a unit that is no system's (a clove, a can) is left as it is, unmarked.
- A converted amount reads "≈ 30 ml" with the recipe's own amount beside it (`MeasuresMark`), and a band says which measures are shown and that nothing saved changes. Do not show a converted amount without its mark.
- An oven temperature a step states with its scale gets the other scale beside it, never in its place (`stepInUnits()`), and only when it is not already in the measures chosen. A range of temperatures is left alone.
- The switch is offered only for a recipe with something to convert and once the units list is on hand. A unit's system and standard are set in Manage, Units, both halves of a standard or neither. The seeded measures' standards come from the migration `seed_unit_standards`, which fills only what the household left empty.

### Database (D1)

- A recipe save is at most two reads and one `db.batch()`. As built it is one batch of reads, then one batch that writes and reads the result back. Do not add statements outside the batch that the save depends on; a test counts the round trips.
- At most 100 bound parameters per statement. Chunk multi-row inserts with `chunkRows()` and state every column of each row, so the count per row is known. Pass `IN` lists as one JSON parameter expanded with `json_each` (`inJson()`).
- Columns that share a name across joined tables need their own names in a batched select, because a D1 batch returns rows keyed by column name. Booleans come back from a batch as 0 and 1.
- A recipe's search text is assembled only by `buildSearchText()`. Anything that changes a name the text contains rewrites the row through it.
- Never build SQL by concatenating values; bind them. Never pass user text to FTS `MATCH` without the query builder, `ftsQuery()` in `apps/worker/src/db/ftsQuery.ts`.
- `LIKE` patterns are capped at 50 bytes. Use the FTS index or a range scan.
- A recipe's children (ingredients, steps, notes, organizer links) are replaced on every save with their IDs preserved. No table may have a foreign key to those child rows.
- What the household keeps beside a recipe (`member_recipes`, `recipe_comments`, `made_it`, `cookbooks`) is not part of it. A recipe's save never reads or writes those tables, and nothing done to them raises a recipe's version. A recipe's `mine`, `ratings` and `lastMade` are read-only and outside `RecipeInput`; they are read in the load's one batch by `marksColumns()` (`db/marks.ts`), so `loadRecipe()` takes the asking member.
- A photo of the dish (role `made`) belongs to its made-it entry (`assets.made_it_id`) and to its recipe, so that it goes with either. It is never one of the recipe's assets: a save cannot name it (`AssetPlacement` refuses the role), place it or delete it, and the load leaves it out. Do not widen a save's asset statements to take it in.
- A comment, or an entry of the timeline, is changed only by the member who wrote it, and deleted by them or by the owner.
- IDs are UUIDv7 text generated in the Worker. The only planned exception is the Phase 4 meal-plan table.
- Enumerations that will grow are validated in the schema, not with `CHECK`.

### Migrations

- Forward only. Never edit a migration that has been applied; add a new one.
- Generate with `pnpm db:generate --name <what_changed>` (Drizzle 1.0, one folder per migration, named by time). Virtual tables, triggers and seed data are hand-written: `pnpm db:generate --custom --name <what>` makes the empty folder.
- `drizzle-orm` and `drizzle-kit` are pinned to one exact release candidate. Move both together, and rerun `pnpm db:check` and the Worker tests when you do.
- Do not edit a generated `migration.sql` or `snapshot.json`, and do not let a formatter touch them. Biome skips the folder.
- The schema file does not hold the search index, its triggers or the version guard. drizzle-kit cannot model them; they are the hand-written migrations.
- Never rename or move a migration folder; Wrangler records migrations by path.
- Never run `drizzle-kit push`.
- A migration must work with the previously deployed code, because it is applied before the new code goes live. Dropping or renaming a column takes two releases.
- Do not rebuild a parent table without the procedure in the plan's migration section.
- Every install starts with units (`seed_units`) and with common foods under two labels (`seed_common_foods`). A food added to that list goes in a new migration, written the same way: inserted only when no food already there has its name, its plural or one of its other spellings, as a name, a plural or an alias. A seed must never change or double what a household has entered. An alias is another spelling of the same thing, never a wider or a narrower one.
- The D1 binding is `DB`. Do not rename it.

### Auth

- Route handlers read the member from the request context with `c.get("member")`. They never read identity from headers, cookies or tokens; that is the middleware's job.
- A route is registered in `createApp()` after the two middleware lines, so it needs a member and its writes are checked for coming from the app. Only the health route and the sign-in routes (`authPublicRoutes` in `routes/auth.ts`: `/auth/state`, sign-in, setup and using an invite) sit above the member check, and the sign-in routes still sit below the write check. Each of them is behind the rate limit (`AUTH_LIMIT`, keyed by the caller's address) and answers 404 unless `AUTH_PROVIDERS` names `session`, given route by route (`whenPasskeys`), never to the whole of `/auth`, which Access's `/auth/refresh` shares.
- A new way to sign in is a new identity provider in `apps/worker/src/auth/`, not a branch in a route.
- The dev provider must stay refused off localhost.
- A bad Access token is refused; the request never falls through to another provider.
- A passkey session (`auth/session.ts`, the `session` provider) is read from its cookie alone: `__Host-recipeflare`, HttpOnly, Secure, SameSite=Lax, with a `Max-Age`, set by the Worker and never by script; on localhost it is `recipeflare` without `Secure`. The database keeps only the token's SHA-256. An ordinary request is one read, the session joined to its member; its end moves on at most once a day. A cookie whose session is unknown or has ended is refused with the cookie cleared, and never falls through to Access.
- Passkeys are checked by `@simplewebauthn/server` only (`auth/webauthn.ts`): discoverable, user verified, attestation `none`. The relying party is the hostname the request came to and the origin the request's own (with a localhost page's origin on localhost), so no hostname is written anywhere. A challenge is kept in D1, for one purpose and five minutes, and spent by the `DELETE … RETURNING` that finds it. The library's reason for a refusal is never passed on or logged: it can quote what was sent.
- The setup secret (`SETUP_SECRET`, at least 24 characters, compared in constant time) makes the first owner of an empty install and adds a passkey to the owner of one that has one. It never makes a second member.
- An invite (`routes/members.ts` makes it, `routes/auth.ts` uses it) is the owner's to make, list and cancel, as every `/members` and `/invites` route is (`ownerOnly`). Its token is shown once and kept only as a SHA-256; the app writes the link (`inviteLink()`, the token after `#`). It is used in one batch that claims it by writing the new passkey's ID on it, and inserts the member and the passkey only where the invite names that ID: do not claim it by time, which two answers can share. Disabling a member deletes their sessions in the same batch, and the owner is never disabled.
- A device token (`auth/device.ts`, the `device` provider) is what the iPhone Shortcut sends, as `Authorization: Bearer`. It is kept only as a SHA-256, shown once, and has no end date: its member removes it (`DELETE /me/devices/{id}`), or the owner disables its member. Its scope `import` lets through `POST /api/v1/imports` and nothing else (`inScope()`, which the Access service token asks too). An unknown token, or one asked to do more, is refused and never falls through; it never makes a member. Do not widen a scope: a new use is a new scope.
- Worker tests make passkeys with the software authenticator in `test/softPasskey.ts` (from NoteFlare, MIT), and send `Sec-Fetch-Site: same-origin` as a browser does.
- An iPhone signs in with an Access service token of its own (`auth/serviceToken.ts`), asked before the Access provider whenever `access` is on. It takes only a token that names a client ID (`common_name`) and no email, maps it to a member's email through `ACCESS_SERVICE_TOKENS`, and refuses an unknown one without falling through. The token may only `POST /api/v1/imports`, and never makes a member. Do not widen what it may do.
- Auth settings (`ACCESS_TEAM_DOMAIN`, `ACCESS_AUD`, `ACCESS_SERVICE_TOKENS`, `AUTH_MODE`, `DEV_MEMBER_EMAIL`, `AUTH_PROVIDERS`, `AUTH_AUTO_ENROLL`, `SETUP_SECRET`) are secrets or local variables and are typed by `AuthSettings`, not by `wrangler.jsonc`.
- Our API lives under `/api/v1`. Bare `/api/...` paths are reserved for the Mealie-compatible subset in Phase 4.

### API routes

- A route's body goes through `jsonBody(Schema)` and its query through `queryParams(Schema)`, with a schema from `@recipeflare/schema`. Do not parse a body by hand in a handler.
- Chain routes (`new Hono().get(...).post(...)`) and mount them with `.route()` in `createApp()`, so they stay in `AppType` for the typed client.
- A new route gets its row in the plan's "The API as built" table.
- Tests reach the API through `signedIn()` in `test/helpers.ts`.

### Import jobs

- Every import kind uses the `import_jobs` table and the import queue. Do not add Workflows or a second job mechanism.
- Queue messages carry a job ID and nothing else of substance. Handlers are idempotent and take `fetch` as a parameter.
- Nothing an importer produces is saved as a recipe until a person confirms it on the review screen.
- A handler is a function of the job, its input and its tools, registered in `imports/handlers.ts`. It returns a draft and saves nothing. It says how it failed by what it throws: `RetryableImportError`, or `PermanentImportError` with a code the list can explain (`ImportRow.tsx` holds the words for each code).
- A run starts by claiming the job. Do not run a handler for a job that could not be claimed: that is what makes a message delivered twice harmless.
- The link importer's first stage reads only what the page states in schema.org JSON-LD and guesses nothing; a page that states a recipe never reaches a model, unless the cook asks in review for it to be translated. A page that states none hands its words to the `build` stage, where a model copies the recipe out as it does for pasted text. Every address the importer asks for, redirects included, goes through `checkedUrl()`; do not let `fetch` follow redirects by itself.
- The importer asks for a page with a browser's request headers (`BROWSER_HEADERS` in `url.ts`), by the owner's decision. That is the limit. A site's refusal is final for that try: do not add retries of a refusal, a choice of identities, proxies, or anything else meant to get past a block.
- A link can arrive by email (`src/email.ts`), routed by Email Routing to the Worker's `email()` handler. It is imported only when the first `Authentication-Results` field, written by `mx.cloudflare.net`, says `dmarc=pass` for the From address's domain, and that address is a member's who is not disabled; it never makes a member. Do not read a later `Authentication-Results` field or the envelope sender instead: anyone can write those. A refusal is `setReject()` with a reason and imports nothing; a failure of our own is thrown, so the sender's server tries again. The log names no address and no link. The import is made by `startLinkImport()`, as a pasted link's is.
- A link can arrive from Android's share sheet, at `/add/shared` (the manifest's `share_target`). The page takes the link with `sharedLink()` (`pages/add/sharedLink.ts`) and imports it only when Import is pressed: any site can open that address. As it opens it asks only `GET /imports/link`, which says what the household already has of the link and changes nothing; a failed check still offers Import.
- A page can arrive from the cook's own browser, by the "Send to Recipeflare" bookmark (`apps/web/src/api/sentPage.ts`): its recipe blocks, or its words when it has none. It comes in the address after the `#`, and the Add page asks before importing it. Never import a sent page unasked: any site can open that address. The bookmark's script is made from `window.location.origin` at run time; do not write an address into it.
- A video import's first stage asks the fetcher for the post's metadata only, through `tools.fetcher`; a handler never touches `env.FETCHER`. The post text is written up only when `postHasRecipe()` says it holds a recipe, and no oEmbed is asked (Phase 3 plan, decision 14). When the write-up then finds no recipe in it, the video is fetched (`download`), as for a post the rule said no to: a wrong "yes" costs a model call, never the video. Only once the video has been fetched (`work.files` is set) does finding no recipe make a bookmark. Anything a video does not give, a refusal, an install with no fetcher, a post text with no recipe, a model that finds none, ends as a bookmark, never as a failure: a handler returns `new LinkOnly(draft, note, sourceText, namedSites)`. A fetcher that failed in a way that may pass is tried again until `isLastAttempt()`; a refusal is not.
- A video with captions is fetched for them and not for its audio, unless they cannot be had: then the fetcher fetches the audio (`audioIfNoCaptions`, set by `wantFor()`). A platform lists captions it does not always hand over; without this a fetch can bring back nothing.
- After `download` a video is read one stage at a time: `listen:<n>` for each ten-minute piece of audio (a retry goes on from the piece that failed), `frames` for the words on screen, then `build` from every part, labeled. Captions are read from their file by `captionsText()`, with no model. `heardDoubts()` marks a line only the sound has and an amount the video says otherwise; do not drop those doubts, and do not make them change a line.
- Review shows a video's words part by part, read back from their labels by `videoSourceParts()`; the Worker writes them only with `videoSource()`. Do not change a label in one place. The words a draft was written from go with the recipe as the attachment "From the video.txt" (`videoWordsFile()` in `pages/editor/videoWords.ts`), added in review and sent at Save like any attachment, so the cook can remove it. A bookmark keeps none.
- A bookmark (`readBy: "link"`) is the video's title, address and picture. Like a draft typed in by hand, review lists nothing to check for it and the save keeps no review record for it. Its note says why it is one, and a video that gave no words is told from one whose words held no recipe; for the second, the bookmark's `sourceText` is those words, labeled, so review shows what was heard and seen. It still keeps no words file.
- The websites a video's post text names (`namedSites()`) are offered in review, in a box the cook can correct, and become an ordinary link import only when pressed. Never fetch a named site unasked.
- A link to a video on TikTok, Instagram, YouTube or Facebook is a `video` import, decided by `videoLink()` in `POST /imports`; the cook does not choose. A video is kept by its one address (`canonicalVideo()`, which `canonicalUrl()` uses), so a recipe and an import of the same video compare equal however each was linked. A short link is followed by its redirects alone, through `checkedUrl()`, and kept as given when it cannot be. A page sent from the cook's browser is that page, even at a video's address.
- The JSON-LD finder, `findRecipe()`, is in the shared package, because the web app reads a sent page with it too. The mapping to a draft stays in the Worker.
- An import becomes a recipe only through `POST /recipes` with its `importJobId`, which completes the job in the save's own batch. Do not mark a job `completed` anywhere else.
- Review is the editor in review mode, opened by `ReviewImportPage` on a copy made by `prepareReview()`. Discard removes the import; leaving any other way keeps it.
- Worker tests have no network: `vitest.config.ts` answers every outbound request with a 503. A test that needs a page passes the importer its own `fetch`.
- An import with more than one step runs in stages, one queue message each. A handler is called for one stage (`job.stage`, and `work` for what earlier stages kept) and returns the draft or `new NextStage(stage, work)`. It does not loop over stages or send messages itself.
- A stage must be safe to run twice: it reads `work`, does one thing, and returns. A message says which stage it is for, and one for a stage the job has left is dropped; do not remove `stage` from the message.
- "Try again" keeps a failed job's stage and work, so it takes up where it failed. Do not reset them.
- The runner wraps `tools.ai` for each job: it records every call in `work.calls`, one that gave no answer included (`failed` says why), checks the daily limit before a job's first call, and turns a failed call into the job's outcome. `GET /imports/{id}` shows the calls: times and token counts, never what was asked or answered.
- The jobs of a batch run side by side (`handleImportBatch`), four to a batch. Do not go back to running them in turn: the queue adds consumers only between batches, so the cards of one sitting would wait for each other. A handler lets an `AiFailure` pass; it does not catch one to retry or to pick its own code.
- A draft a model wrote goes on to one more stage, `details`, only when it has ingredient lines the rules cannot read (`afterBuild()` in `imports/details.ts`). A draft read from a page's own recipe data never does: that import reaches no model.
- `details` is an extra and cannot fail an import. It is one of two places a handler catches an `AiFailure` (the other is a video's method, `writeMethod()`): the draft is already written, so it goes to review with those lines as written. Do not copy this into a stage whose answer the draft depends on.
- Translation is asked for in review (`POST /imports/{id}/translate`), which sends the job back to the queue at the `translate` stage with its draft in `work`. It is the one way a job leaves `needs_review` without being saved or removed. A draft that `looksEnglish()` is refused: the rule decides, not a model.
- A failed import of a photographed card or of pasted text can be handed to the cook to type in (`POST /imports/{id}/by-hand`, `typeByHand()`): it goes to `needs_review` with an empty draft and `readBy: "hand"`, beside what was sent. It is still an import, saved through `POST /recipes` with its `importJobId`, so its photos become the recipe's original card. Do not make a second way to turn a card's photos into a recipe. A link is not offered it.
- A draft with `readBy: "hand"` was read by nobody. Review lists nothing to check for it, the save keeps no review record for it (`reviewOfSave()`), and the report counts it apart. It is still run again in a comparison.
- `translate`, like `details`, cannot fail an import: with no answer the draft goes back to review as it was, saying so.
- The save that confirms an import writes its record in the same batch (`reviewOfSave()` in `db/recipes.ts`): how far what the cook saved is from the draft, worked out by `compareWithDraft()` from the shared package. It counts words, not judgment, and a record that cannot be made never stops a save. Change what it counts only with the hand-counted cases in `review.test.ts`.
- A comparison is an import job like any other, with `compare: { of, profile }` in its input: the same kind, input, queue and stages, run under the named profile. At its end the runner measures its draft against the recipe saved from the import it compares, and the job ends `compared`. It is never handed to a person: do not finish one with `finishImportJob()`, and keep comparisons out of `listOpenImportJobs()`.
- A comparison has no photos of its own. A photographed card's is shown the ones the saved recipe has (`photosOfSavedImport()`); do not copy or re-own assets for it.
- Only photographed cards and pasted text are run again. A link is not: its site would be asked for the page a second time.
- The import report's Videos section is the gate run's sheet (`videoLines()` and `videoTable()` in `reportWords.ts`): every video, saved or not (`unsavedVideos`), with its platform, what it was read from and why a bookmark is one, numbered as the table numbers it and opening its recipe or its review, and Copy as a table. The report never holds a link, and the table never has one: what is pasted may end up in the public repository. A title can hold one (a bookmark's title can be a post's whole text), so the report's titles and every cell of the table go through `withoutLinks()`.
- `POST /imports/compare` is the owner's, and only where `AI_COMPARE` is `on`. It is meant for staging: every run is billed. The report itself (`GET /imports/report`) is every member's, on every install.
- The Worker's default export is an object with `fetch`, `queue` and `email`; `index.ts` also exports the `Fetcher` Durable Object class, which the Wrangler file names. The dead-letter queue is told from the import queue by its name ending in `-dlq`; keep that ending when naming one.

### AI

- Only `apps/worker/src/ai/` uses `env.AI`. Everything else is handed the runner: an import handler as `tools.ai`, a route through `createApp({ ai })` or `aiFor(c.env)`.
- Tests, `pnpm dev` and the end-to-end run never reach a model: Workers AI has no local version and a real call is billed. The Worker tests set `remoteBindings: false` and Wrangler is started with `--local`; do not remove either, or CI, which has no Cloudflare credentials, stops. A test hands the runner a stand-in (`standInBinding()` and `chatAnswer()` in `test/helpers.ts`); a test that should not use a model passes `noAi`. The stand-in keeps the question about organizers apart from the answers it gives in order, because that question is asked beside another: its calls are under `organizerCalls`. A video's method is kept apart the same way, under `methodCalls`, and answered by default with no steps, which leaves the write-up's.
- The speech model (Whisper large v3 turbo) is the `listen` model of every set, asked through `transcribe()` on the runner, which is logged and counted like `run()`. It is billed by the audio minute: its price is `perMinute` beside it, and a call's cost is worked out in `ai/cost.ts` from its `audioSeconds`, never from tokens, which it reports none of.
- The speech model takes a bare language code from its own list: a platform's `en-US` fails the call (3030). `speechLanguage()` in `ai/runner.ts` turns what a platform said into one, or into none, and the model hears which.
- A model ID is a setting. It lives in a profile in `ai/profiles.ts` and nowhere else; do not write one into a handler, a prompt or a test of behavior.
- What a model must always be asked with lives beside its ID (`AiModel.input`), above all whether to reason: every model in a profile reasons at length unless told not to, by `chat_template_kwargs.enable_thinking` or by `reasoning_effort: "none"`, whichever its page gives. `toldNotToReason()` says whether one is, and a test fails for a model in a profile that is not. A model added to a profile gets that checked on its page first, and whether it needs a paid billing method (`paid`), and its price from the pricing page (`price`, Neurons for a million tokens read and written); a test fails for a model in a profile with no price. Left to reason, reading one card ran past three minutes; told not to, it took six seconds.
- A model's answer is checked against a Zod schema before anything uses it. An answer that does not fit is asked for once more and then fails; do not loosen the schema to let one through.
- An answer that ran to its limit and was cut off is used when it is whole all the same. Otherwise a caller may say what is whole of it (`AiRequest.salvage`), and what that returns is checked against the schema like any answer. Asked again, the same model with the same question runs on the same way, so a salvaged answer is not asked for twice.
- A call that fails on a cut-off answer says where it stopped (`AiFailure.detail`, from `describeCut()`): its length, which of our own fields it was in, and whether its end was white space or going round in circles. Never a word of the answer. It is kept with the job's calls, with what the call cost.
- Every call to a model is written to the log (`ai_calls`) by `loggedRunner()` in `ai/log.ts`: what it was for, which model, how long, what it cost and how it ended. A new place that asks a model wraps its runner the same way, with its own `source`. The log never holds what was asked or answered, and failing to write it never fails the call. `aiJobOf()` in the shared package names a call's job from its prompt's name, so a new prompt gets its words in `aiLogWords.ts`.
- What a call cost is worked out only in `ai/cost.ts`, from the tokens it read and wrote and its model's price, as the gateway works out its own. Nothing about cost is stored: the import report and the AI log add it up when asked. A call that cannot be counted (no token counts, a model with no price) is said to be uncounted, never counted as nothing.
- What a failed call means is decided in `ai/failure.ts`, from the service's own error code. A handler does not catch and retry a model call itself.
- Every call goes through the gateway and asks it not to keep what was asked and answered. `AI_LOG_CONTENT` is the only thing that changes that.
- AI settings (`AI_PROFILE`, `AI_GATEWAY`, `AI_LOG_CONTENT`, `AI_DAILY_IMPORTS`, `AI_COMPARE`) are deploy variables typed by `AiSettings`, not part of `wrangler.jsonc`.
- Which profile is in use is decided in one place, `profileInUse()` in `ai/index.ts`: the owner's choice in the app (`household.ai_profile`, set through `PUT /ai/models`), then `AI_PROFILE`, then the default. `aiFor()` builds the runner under it, which is why it is asked for with `await`. Do not read `AI_PROFILE` anywhere else.
- A profile's name (`standard`) is what it is kept by: in the household's row, the log, each import's record and `AI_PROFILE`. It is never shown. The app calls a set by its models' own names (`AiModel.name`, through `setTitle()` and `titleFor()` in `aiModelsWords.ts`), on the AI models page, the import report and the AI log. Do not rename a profile: what was kept under the old name would lose its set.
- A profile nobody has run on real cards is marked `untried`, and the page says so. Take the mark off only when someone has.
- What the app offers to choose from is the profiles in `ai/profiles.ts` and nothing else. Do not add a box for a model's name: a model must be asked in its own way, and that is checked before it goes into a profile. A kept name that is no longer a profile is passed over, not failed on.
- A call is made under the profile in use, unless the request names one (`AiRequest.profile`). Only a comparison does, through the runner's wrapper; a handler never picks a profile.
- Prompts are this project's own words, in `ai/prompts.ts`, each with a version that is kept with every call. Change the words, change the version. Nothing is copied from Mealie.
- A model copies; it does not write. It is asked for text as written (`Reading` in `imports/build.ts`), not for a `RecipeDraft`: amounts, units and foods are read from the lines by the same rules as a typed line, and a time from its words by `readStatedDuration()`. Do not ask a model to work out what code can read.
- One exception, by the owner's decision of 3 Dec 2026 (Phase 3 plan, decision 15): a video whose words include what was said, its captions or the words on screen (`fromTheVideo()`) has its steps and notes written in the model's own words, because speech copied as said, and words on screen copied a few at a time, are not a method. The write-up (`VIDEO_BUILD_PROMPT`) copies its ingredient lines; the method is then asked for in a call of its own (`METHOD_PROMPT`, `writeMethod()` in `imports/build.ts`), told those lines, because told to do both in one answer the model copied the transcript all the same. Like `details`, that call cannot fail an import: with no answer the write-up's steps stand. Steps still copied from what was said get a doubt (`copiedSpeech()`); do not drop it. A written step is checked for what it names, not its wording (`unsaid()` in `imports/build.ts`): a number or a household food the video did not give gets a doubt. The posted text is one of a video's parts like any other: the write-up and the method are told the recipe may be there alone, as a list or in sentences, while the video only shows it made (`build-video-2`, `method-2`); do not word them as if the video were only what was said and shown. Review says the steps are the model's words. Do not widen this to a post text alone, pasted text, a card or a page, and do not drop the check on what a step names.
- What a model wrote is checked against the text it was given (`imports/sourceCheck.ts`). A line, a step or a title with a word the text does not have is kept and gets a doubt; it is never dropped quietly and never accepted quietly. A yield, a time or a heading the text does not state is dropped. Do not loosen the check to make a model look better.
- A line the rules read is never sent to a model, in an import or from the editor. `unreadLines()` and the route decide that with the household's own parser; do not send a whole recipe's lines to save the check.
- A model's reading of a line is kept field by field (`checkReading()`): an amount only when it is the one amount the line states, a unit and a food only when the line has those words together and in order. A range states no one amount. What is not borne out is dropped and the line stays as written. Do not loosen this to keep more of what a model says: a wrong amount is worse than none.
- A model suggests organizers only from the household's own lists, which it is shown, and `ownOnly()` in `imports/organizers.ts` refuses any name that is not on them. It never creates one, and a household with none is not asked about. The question is put beside the write-up (`draftWithOrganizers()`), and like `details` it cannot fail an import.
- A model's organizers are offered in review and never chosen: `prepareReview()` is told a model wrote the draft and asks `draftToInput()` to offer. A page's own organizers are still chosen. Do not tick a model's guess for the cook.
- A translation never changes an amount. `sameAmounts()` in `imports/translate.ts` checks each translated piece against its original, number for number; a piece that fails stays as it was written and gets a doubt. Do not relax it to let a converted unit through. The words as written are kept as a note on the recipe.
- A doubt is a `{ where, why }` on the draft (`where` is `title`, `ingredient:3`, `step:0`, counted from zero across sections). `checkDraft()` turns each into an issue and review lists it. Text with no recipe in it fails with `too_thin`; it is not padded out.
- A draft a model made is returned as `new AiDraft(draft, sourceText)`, so that review shows the text beside it and says a model wrote it.
- The stand-in (`AI_MODE=stand-in`) is for localhost: `.dev.vars` and the end-to-end server set it, and the deploy script never does. Do not add it to `SECRET_NAMES` in `scripts/deploy.mjs`.

### Video fetcher

- The fetcher is yt-dlp in a Cloudflare Container, on the `durable_object` scheduling policy (`wrangler.jsonc`, both configurations). The policy cannot be changed once a Container exists. Nothing of Phase 3 runs at home: the owner decided on 2 Dec 2026 that nothing may depend on something installed there.
- Only `apps/worker/src/fetcher/` touches `env.FETCHER`. Everything else asks through the `FetcherTool` from `fetcherFor()`; a route takes one through `createApp({ fetcher })`, and tests hand in a stand-in or `null` for an install with none.
- The fetcher is optional, as `env.IMAGES` is. An install with no Container (the Deploy button makes none, a deploy without Docker builds none, `pnpm dev` and the tests start none) answers `unavailable`, and nothing may fail because of it.
- The stand-in fetcher (`FETCHER_MODE=stand-in`, `fetcher/standIn.ts`) is for localhost, like the stand-in model: `.dev.vars` and the end-to-end server set it, the deploy script never does, and `fetcherFor()` refuses it off localhost. It answers from the link alone: a link with `said` in it has its recipe only spoken, one with `refused` in it is turned away, any other video's post text holds the recipe. Do not add it to `SECRET_NAMES`. The stand-in model reads a video's labeled words by rule (`readVideoByRule()`).
- The program in `services/fetcher` has no dependencies and Node runs its TypeScript as written: syntax Node can strip only (`erasableSyntaxOnly`), imports that name the `.ts` file. It runs yt-dlp, ffmpeg and gallery-dl with `execFile` and a list of arguments, never a shell, and the link after `--`.
- What the fetcher answers is checked by the Worker against the shared schema (`FetcherProbe` in `packages/schema/src/fetcher.ts`). The program writes those shapes without the package; when one changes, change both, and the fetcher's tests and the Worker's together.
- A refusal by a platform (a bot check, 403, 429) is final for that try, as a recipe page's is. Do not add proxies, other addresses or retries of a refusal. yt-dlp's `curl-cffi` extra is installed by the owner's decision (Phase 3 plan, decision 3); nothing of ours chooses or changes an identity.
- yt-dlp comes from PyPI, never as a PyInstaller build, which carries GPL code. The image pins a version; the start script upgrades it at every cold start and keeps the pinned one if that fails.
- The fetcher asks yt-dlp for a section of a video (`--download-sections`) only for the frames of one past the hour: yt-dlp hands a section to ffmpeg, which YouTube slows to playing speed. The audio is fetched whole and cut at the hour as it is made into MP3. One fetch keeps inside `DEADLINE_MS` (ten minutes, leaving out the frames when short of time), and the Worker waits `DOWNLOAD_MS` (eleven), inside the queue consumer's fifteen; change one only with the other.
- What a video import fetches (captions, audio, frames, a picture post's pictures) goes to R2 under `import-media/<job>/`, through `keepImportMedia()`, and is never an asset or served to the app. Removing the import deletes it; the deploy script keeps a lifecycle rule on each bucket that deletes it after seven days. The program serves only the files it wrote for a fetch, by names it chose, and forgets them when the Worker has them.
- Every request a job makes to the fetcher is written down in `work.fetches` by the runner (`fetcherForJob()` in `imports/runner.ts`), as its model calls are in `work.calls`: how long it took and whether a Container answered, never the link. A handler is handed the wrapped fetcher and records nothing itself.
- What the Container's time cost is worked out only in `fetcher/cost.ts`, from those records, `IDLE_MS` and the `basic` instance's published prices, and is stored nowhere. It is the most it can have cost: the app cannot see what the CPU used, so every second at work counts the whole CPU. A change to the instance type or to `IDLE_MS` changes it there too.
- The Instagram cookies (`INSTAGRAM_COOKIES`, an optional secret) go into the Container as it starts and are used for Instagram links alone. Never put them in the image, a log or the repository.
- A deploy builds the image with Docker. The deploy script's dry run passes `--containers-rollout=none` and builds nothing; CI builds the image in a job of its own. `REQUIRE_FETCHER=true`, set by our workflows, makes a deploy without Docker fail rather than drop the fetcher.

### Photos and attachments

- A file is uploaded first (`POST /assets`) and belongs to nothing. A recipe's save attaches it: `assets` on the input is the recipe's whole list, in order, and an asset left out is deleted. Do not add a second way to attach, reorder or remove a recipe's own. The one other owner is a made-it entry, which takes a single photo of the dish (role `made`) by `photoId` and lets go of it the same way.
- The editor sends photos at Save, never when they are chosen. Until then a photo is shown from the device. `sentPhotos` is what stops a second try from sending one twice.
- Every address of a stored file comes from `assetUrl()` in `apps/web/src/api/assets.ts`. A screen is handed a `photoUrl` function and builds no address itself.
- R2 keys are derived from the asset's ID by `assetKey()` and never stored. A stored file never changes, which is why it is served as immutable.
- What a file is comes from `sniffType()`, never from the request's content type. Only the picture types it knows are served inline; anything else is a download. Do not serve SVG or HTML from the app's origin.
- The Images binding is optional in the code (`env.IMAGES?`). A picture whose smaller sizes could not be made is kept and served from its original; nothing may depend on `hasVariants` being true.
- Rows are deleted before files. A route that removes assets deletes their files after answering, with `waitUntil`.
- An import's picture is fetched by the runner (`imports/picture.ts`), through `fetchChecked()`. A handler still saves nothing.
- An attachment is a file with the role `attachment`: any kind, sent as it is, listed by `attachmentName()` and `formatFileSize()` from the shared package. It is offered as a download and never shown inside the app. The device does not keep attachments, so offline they are named and not offered.

### Licensing

- Do not copy code, components, prompt text or translations from Mealie. Build from the feature list in the build plan.
- Do not use the word Cloudflare or its flare shapes in the app's name or icon.
- New dependencies must be compatible with AGPL-3.0-only.

### Secrets and privacy

- No secrets in the repository, in `wrangler.jsonc` or in CI logs. Local secrets go in `.dev.vars`; deployed ones are Wrangler secrets.
- The repository is public. Do not commit the household's domain, hostnames, Zero Trust team domain, Access audience tags, Cloudflare account or resource IDs, or email addresses. Hostnames and Access settings are GitHub environment secrets, so they are masked in the public CI logs. This applies to docs, tests, commit messages and pull requests too.
- `wrangler.jsonc` names resources and never holds an ID, a route or a hostname. The top-level config is production for every install; `env.staging` is this project's own.
- Never print a secret or a hostname from a script or a workflow step.
- Do not commit real recipe pages fetched from other sites. Test fixtures for URL import are synthetic.

## Testing

- Four Vitest projects, run together from the root config: `packages/schema` (tests beside the source), `apps/worker` (tests in `apps/worker/test/`), `apps/web` (tests beside the source), `services/fetcher` (tests in `services/fetcher/test/`).
- Worker tests run in workerd through `@cloudflare/vitest-plugin` (`cloudflareTest()` in the Vitest config). Import `env` and `exports` from `cloudflare:workers` and call `exports.default.fetch()`; queue and migration helpers come from `cloudflare:test`.
- Web tests use Testing Library on happy-dom. Render a screen with `renderAt(path)` from `src/test-utils.tsx`, which mounts the whole app at an address with its own query cache and returns the `router` and the `queryClient`. Stub `fetch` with `vi.stubGlobal`; stubs and mocks are reset after each test by the config. `RecipesPage.test.tsx` shows how to stand in for the API, including a session that has run out.
- Test tooling (`vitest`, the Cloudflare plugin, happy-dom) is installed at the workspace root only. Do not add `vitest` to a package: a second copy breaks the run.
- Storage is isolated per test file, not per test. Use distinct IDs within a file, or reset and re-apply migrations.
- `test/helpers.ts` has `seedLists()`, which gives a test file the fixtures' member, foods, units, labels and organizers, and `countingDatabase()`, which counts round trips. It first removes the units, foods and labels the migrations seed. A test that inserts a food by hand in a database that still has them needs a name that is not one of theirs.
- A Worker test that needs a signed-in member builds its own app with `createApp({ fetchKeys })` and states every auth setting itself, as `test/auth.test.ts` does, so that a developer's `.dev.vars` cannot change the result. Test email addresses are at `example.com`.
- Worker tests apply the real migration files before each test file (`test/apply-migrations.ts`), so a schema change needs its migration before its tests can pass.
- New behavior comes with a test. A bug fix comes with a test that fails without it.
- The end-to-end run (`e2e/`) is Playwright, not Vitest: specs end in `.spec.ts`. They share one database and run in order, one at a time, so each spec starts by emptying the library (`emptyLibrary()`). It runs against the built app, service worker included, so going offline in a spec is real.
- The accessibility spec fails on a serious or critical axe finding on any screen it lists. A new screen is added to its list. A state the end-to-end library cannot reach is checked as the mock draws it. Its page is taller than any screen, so that nothing is judged while it sits under the action bar; if a longer screen is added, make it taller, do not drop the screen.
- `@playwright/test` is pinned to an exact version. Move it on purpose, and install the matching browser.
- CI (`.github/workflows/ci.yml`) runs lint, typecheck, the schema-drift check, test, build, a deploy dry run and the end-to-end run on every pull request and on pushes to `main`, and builds the video fetcher's image in a job of its own. On `main` it then deploys staging. `.github/workflows/deploy.yml` is the manual deploy.

## Style

- TypeScript throughout, strict mode. No `any` without a comment saying why.
- Database tables and columns are `snake_case`; API JSON is `camelCase`; timestamps are ISO 8601 UTC strings.
- API errors use the shared error body: `{ error: { code, message, issues? } }`.
- Web: mobile first at 390 px. Every screen handles loading, empty, error and offline.
- American spelling everywhere, by the owner's decision of 12 Dec 2026: documents, comments, names, tests, prompts and words on screen ("favorite", "color", "behavior", "canceled", "recognize", "labeled"). Three exceptions: a migration that has been applied keeps its words; a standard name keeps its own (`aria-labelledby`); and a British spelling the app must recognize in a recipe stays as an alias ("litre", "yoghurt", "chilli").
- The column `member_recipes.favourite` is still there, as a read-only copy of `favorite` for the code that was live while the rename was deployed. Drop it in a migration of its own once that release is on production (`docs/implementation-plan.md`, §8.3); nothing reads or writes it.
