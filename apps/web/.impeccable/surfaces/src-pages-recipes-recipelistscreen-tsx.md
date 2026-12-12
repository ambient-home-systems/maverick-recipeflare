---
version: 1
slug: "src-pages-recipes-recipelistscreen-tsx"
primary_target: "src/pages/recipes/RecipeListScreen.tsx"
related_targets: ["src/pages/add/AddScreen.tsx","src/mock/MockList.tsx"]
---

# Recipe list and search

Scope: the app's home screen (search, category dividers, filters, sort, recipe rows, imports in progress) and the Add screen that feeds it. Built first as mock screens at `/mock/list` and `/mock/add` from fixture recipes (task T0.7); the same components become the real screens in Phase 1. Mode: Operate.

Audience and job: a cook with a phone on the counter who wants one recipe out of a few hundred. They find it by remembering a word in it, by thumbing to its category, or by what is in the cupboard. Success is the recipe on screen in a couple of taps.

Constraints: everything in the shell brief (`src-shell-appshell-tsx.md`), which this screen sits inside. Search text, category, filters and sort live in the page address. Most recipes have no photo. The list is read-only offline.

## Direction contract

This screen extends the shell's contract; it does not open a new one. The shell brief's FIRST VIEWPORT describes this screen, and its THESIS, OWN-WORLD, SIGNATURE and RAISES apply unchanged.

STORY: the cook types a word or taps a divider, and the tin shows only the cards that fit.

FIRST VIEWPORT, as built: navy header with the wordmark and a full-width search field; divider tabs, the selected one joined to the stack; the stack's title on the red rule with the count beside it; one toolbar row (Filter, Sort); then ruled recipe rows, six or more to a phone screen.

DECISIONS:
- Category is chosen with the divider tabs, one at a time. Tags, tools and foods are chosen in a filter sheet, any number, and every one must match. This keeps the signature doing real work and keeps the sheet short.
- The filter sheet applies each choice at once; its primary button says how many recipes are left. Filters in use sit above the list as chips that are pressed to remove.
- A row's one line is time, category, "From", then up to two tags in the heavier weight. It never wraps; what does not fit ends in an ellipsis. Behind a category's divider the category is left out of the line. On a phone, a recipe with a source or tags leaves the category word to the tile's colour, so that the tags the plan asks for stay on the one line.
- A recipe with a photo shows it at the letter tile's size and shape, with a band of its category's stock along the top so that a photo row keeps its colour. A recipe without one keeps its letter tile; there is no "missing photo" look.
- Imports are rows on a sunk ground above the recipes, with a link tile in plain stock: they are not recipes yet and take no category colour. They step aside while the list is narrowed.
- Adding is one destination, the red Add in the navigation. Its page offers typing a recipe and importing from a link. The populated list carries no second Add control; the first-run state offers both ways directly.
- On the first run there is nothing to search or filter, so the search field, the dividers and the toolbar are absent.
- The placeholder in the search field is ink at regular weight; typed text is semibold. There is no grey placeholder.
- From tablet width the search field sits on the ground above the dividers, because the navy header is replaced by the rail.

FINISH: reviewed by the finish reviewer on 22 Nov 2026, verdict "ship after fixes", seven fixes, all made: the one-line meta, a warning icon on every problem, the failed import's wording and layout, shorter sort labels with a sort icon, placeholder drawings on neutral grounds, a spoken count in the filter sheet, and one name and a plus for "Type a recipe". The sheet's rise was added from the review's ceiling note. DESIGN.md is updated for the components this screen adds (search field, chips, sheet, import row).

## Videos coming in (T3.6)

Drawn at `/mock/list?scene=videos`. A video's row is an import row like the rest, with the clapperboard tile. Until it has a title it is called by its platform ("YouTube video"). While it runs it says which stage it is at, in the words the Phase 3 plan gives: "Reading the post", "Fetching the video", "Listening to the video", "Reading the words on screen", "Writing it up". A video's audio is heard a piece at a time, but the row does not count pieces: the list says only what is happening, not how far along it is.


## Cookbooks, favourites and ratings (T5.2)

Drawn at `/mock/list`. A cookbook is a saved search, so it is a way into the list: a line of chips under the title rule that scrolls sideways, shown when the list is not narrowed or a cookbook is open. The open cookbook names the stack and is a filled chip with a cross. Its search shows as the usual chips in use. A cookbook that lost a tag says so in a band. "Save as a cookbook" ends the chips in use where the list is narrowed, and opens a sheet that says what it will show. A row shows only the member's heart, at its right (the owner's choice); ratings are a filter group ("Household rating") and a sort ("Best rated"), with "Last made" beside it.

## Unresolved

- Whether the search field should stay in view while the list scrolls.
- How a search result shows why it matched when the match is in an ingredient.
- The real thumbnails: sizes and how they load are decided with images and attachments (T1.10).
