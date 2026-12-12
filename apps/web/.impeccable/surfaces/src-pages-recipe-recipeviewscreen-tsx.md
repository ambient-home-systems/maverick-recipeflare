---
version: 1
slug: "src-pages-recipe-recipeviewscreen-tsx"
primary_target: "src/pages/recipe/RecipeViewScreen.tsx"
related_targets: ["src/pages/recipe/PhotoViewer.tsx","src/mock/MockRecipe.tsx"]
---

# Recipe view

Scope: one recipe shown for reading (task T0.8), built as real components in `src/pages/recipe/` and drawn at `/mock/recipe/<slug>` from the fixture recipes. Mode: Operate.

Audience and job: someone deciding whether to cook this, checking what it needs, or reading it at the counter before cook mode. They want the ingredients quickly, the amounts for the number they are feeding, and the original card when the typed version is in doubt.

Constraints: everything in the shell brief (`src-shell-appshell-tsx.md`). Most recipes have a photographed card and no photograph of the dish. A recipe may be nothing but a title, or 25 ingredients and 15 steps. Read-only offline.

## Direction contract

This screen extends the shell's contract; it does not open a new one. THESIS, OWN-WORLD, SIGNATURE and RAISES apply unchanged.

STORY: the cook pulls one card out from behind its divider, reads it, and can always see the card it was typed from.

FIRST VIEWPORT, on a phone: navy header; the divider links "All recipes" and the recipe's category in its stock; the title on the red rule; description and "From"; small pictures for photos and the original card; the facts row; the Ingredients band with the scale switch; and the action bar with Cook and Edit above the navigation.

DECISIONS:
- The signature carries over as wayfinding: the recipe stands behind its category's divider, and the divider is the way back. No divider is drawn selected.
- No large photo. Pictures are thumbnails that open full screen, and the original card has equal standing with the dish photo, because for most of this household's recipes the card is the picture.
- Only what is stated is drawn. No empty sections.
- Scaling lives on the Ingredients band as a four-way switch and is kept in the address. Lines with no amount are marked "as written" only while scaled.
- Cook and Edit are a bar that sticks above the navigation, so the main action is under the thumb however long the recipe is. Delete is at the end of the page and asks first.
- The viewer is tin navy, full screen, with the browser's own zoom.

FINISH: reviewed by the finish reviewer on 22 Nov 2026, verdict "ship after fixes", eight fixes, all made: a scaling note that is true and counts the lines left as written; an action bar that sticks only on a tall screen; times that break between hours and minutes; ingredients beside steps on a wide card; Edit as the main action on a title-only recipe; one statement of a loading failure; viewer buttons that dim without looking hovered and keep the arrow keys; a skeleton in the page's shape. The amount on each ingredient line was set heavier, from the review's ceiling note. DESIGN.md is updated for the components this screen adds (divider links, section head and facts, photo thumbnails and viewer, action bar).


## The household's marks, timeline and comments (T5.2)

Drawn at `/mock/recipe/<slug>`, with the scenes "As Alex" and "Changes refused". Extends this screen's contract; nothing above changes.

DIRECTION CONTRACT (extension):
- THESIS: what the household did with a card is written on the card's back, not on its face. The recipe reads first; the marks are small and beside it.
- DECISIONS: the heart sits at the right of the title on the red rule, an icon-only toggle, so a long title wraps beside it. The stars and the household's line sit under the rule, in body small, before the description. Made it and Comments come after the recipe's own content, as ruled rows under section heads. Ink only: no gold stars, no red hearts, because colour is kept for categories and red for the title and adding a recipe. A refusal is the problem band; offline the marks are dimmed and shown.
- FIRST VIEWPORT: unchanged but for one line of stars and one of household words above the description.
- RAISES: the recipe's own content keeps its place; nothing in the first viewport asks for attention by colour.

FINISH (T5.2): reviewed by the finish reviewer on 12 Dec 2026, first asking for wide and section captures, then verdict "fix", six fixes, all made: the heart and stars keep focus while a change is under way, ignore a second press, and the arrows send only where they rest; closing cook mode's made-it sheet by its Close, Escape or the backdrop goes back to the cooking (only "Just close" and a save leave); offline, the comment box and button are replaced by a sentence; "No comments yet." is a ruled row at body size, as Made it's is; "Post comment" is never dimmed, and an empty box is refused under it; the title-only recipe's empty state no longer doubles the space under the marks. Taste note left to the owner: five filled stars are the heaviest mass in the first viewport after the title; outlined stars, or one step smaller, would let the description read first.

## Unresolved

- Attachments such as a PDF: listed by file name per the spec, not drawn because no fixture has one.
- Dates ("added", "last changed") are not shown.
