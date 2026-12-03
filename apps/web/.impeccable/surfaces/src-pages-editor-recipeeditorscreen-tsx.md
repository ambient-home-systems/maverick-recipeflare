---
version: 1
slug: "src-pages-editor-recipeeditorscreen-tsx"
primary_target: "src/pages/editor/RecipeEditorScreen.tsx"
related_targets: ["src/pages/editor/IngredientList.tsx","src/mock/MockEditor.tsx"]
---

# Recipe editor and review

Scope: typing a new recipe, changing a saved one, and reviewing what an import found (task T0.9). Built as real components in `src/pages/editor/` and drawn at `/mock/new`, `/mock/edit/<slug>` and `/mock/review` from the fixtures. Mode: Operate.

Audience and job: someone at a desk or with a phone, copying a paper card into the app. They type what the card says, line after line, and want to see that the app understood without being made to fill in a form. In review they check a draft against where it came from before it becomes a recipe.

Constraints: everything in the shell brief (`src-shell-appshell-tsx.md`). Every action works on a phone. Reordering works by touch. The words on the card are never replaced by what the app read. Nothing is created or saved without the cook's say.

## Direction contract

This screen extends the shell's contract; it does not open a new one. THESIS, OWN-WORLD, SIGNATURE and RAISES apply unchanged.

STORY: the cook copies the card a line at a time, glances at what the app made of each line, and corrects only the ones it got wrong.

FIRST VIEWPORT, on a phone: navy header; a divider-shaped back button naming where it leads; "Edit recipe", "New recipe" or "Review import" on the red rule; the title box; and the action bar with Save and Cancel above the navigation.

DECISIONS:
- The editor is the recipe view made changeable: one card, in the view's order, with the view's section bands.
- Typing comes first. One box under the list takes a line and Enter; the list above shows each line as typed with what was read under it. There is no four-box form per ingredient.
- A row is closed until pressed, and one row is open at a time. This keeps a 25-line recipe short on a phone and leaves the whole row as the target.
- A section is a titled row in the same list, so a line is moved into a section by dragging it there.
- Reordering is a handle at the row's left edge, with Up and Down on the open row.
- Units, foods, categories, tags and tools are chosen in a full-height sheet with its search box at the top.
- State is marked with a word in a small outline ("check", "new", "as written", "cover"), never with colour. A problem sits under its own box in the notice colours.
- Review is the same screen with a list of what to check, the word "check" where each is, and the original beside the draft: taking turns on a phone, side by side on a wide card.
- Save and Cancel are the action bar. Leaving with changes asks first; discarding an import always asks.

FINISH: reviewed by the finish reviewer on 22 Nov 2026, verdict "ship after fixes", eight fixes, all made: the problem summary and the review's checks became rows that go to what they name; the entry box stays clear of the action bar and takes text uncorrected; the Serves and Makes problems sit under their boxes; the time fields keep "min" on their line at tablet width; the handle no longer blocks scrolling and sits on the row's first line; the Recipe and Original switch sticks and remembers each pane's place; the duplicate message is a notice band; and three wording and spacing slips. From the ceiling notes, the entry hints show only for the first row and the photos band no longer repeats its first label. DESIGN.md is updated for the components this screen adds (form fields, marks, editor rows, picker, divider back).

## Step details (T2.9)

Scope: a step's time and the ingredient lines it uses, shown on the step and corrected there. Drawn at `/mock/new`, `/mock/edit/<slug>` and `/mock/review`.

Job: the cook types a step as the card has it. The app reads the time it states and the ingredients it names, as it reads an ingredient line, and the cook glances at what it made of the step and corrects only what is wrong.

DECISIONS:
- A closed step says what was read under its words, in the small weight a line's reading has: "30 min · butter, flour". A step with nothing read shows nothing more.
- The open step has the two things under its text, under a legend that says where they are seen: "What cook mode shows with this step". The cook is not asked to file a step; they are shown what the stove will show.
- Time is one short box that takes a time as it is said ("20 min", "1 hr 30 min") or a bare number of minutes. Not two boxes: a step's time is short and typed once.
- Ingredients are chips named by their food, each taken off with its own cross, and "Choose ingredients" opens the same full-height sheet the units and foods use, staying open while several are chosen. Two lines of the same food are told apart there by the line as written.
- What the cook sets is theirs: changing the step's words reads it again only where they had not corrected it.
- With no ingredients typed yet the step says to add them first. It does not show a button that opens an empty sheet.

FINISH (step details): reviewed by the finish reviewer on 24 Nov 2026, verdict "fix", five fixes, all made: a closed step names three ingredients and counts the rest, and a line with no food is called by its words up to the first comma, so the note stays shorter than the step; the legend became a sentence ("Cook mode shows these with the step.") where it had read as a third label over two labelled fields; the Time box is short inside a field of the row's width, so its problem does not wrap in a column, and the problem is said when the box is left, not while it is typed; the picker's title is "Used in this step", which fits one line on a phone. The fixes were looked at in a browser afterwards; the reviewer has not seen them.

## Reviewing a video (T3.6)

Scope: review of a video import, written up by a model or kept as a link, and the website a post names. Drawn at `/mock/review` in five scenes: `video-post`, `video-heard`, `video-refused`, `video-bookmark` and `video-site`, from invented fixtures. Phase 3 plan, §8 "Review".

Job: the cook checks a draft against what the video gave. A video's words come from up to four places, and a transcript mishears. So the cook needs to see where each word came from and which lines were only heard.

DECISIONS:
- It is the same review. Nothing new is drawn for a video beyond the original's parts. The line at the top, "Open the video", the list of things to check, the "check" marks, the original beside the draft and the named site's box all work as they do for a page or a card.
- The line at the top says which parts the draft was written from, after the video it came from: "Written up by AI from a YouTube video: its post text, what was said in it and the words on screen." It names only the parts the video actually gave.
- In the original, the words are shown part by part. Each part sits under a small heading ("Post text", "Captions on the video", "Said in the video", "Words on screen"), in the order the model was given them, with the boxed text of a pasted original. A post text alone has no heading: it is the same as pasted text. The video's picture comes after the words, because the words are what the cook checks against.
- The original pane stays in view beside the recipe on a wide card. A long transcript scrolls inside it rather than running off below the action bar.
- A line only heard, and a line whose amount the video says otherwise, are things to check like any doubt. Each is marked "check" on its row and listed with the reason. Nothing changes the line.
- A video that could not be had, or had no recipe, is a bookmark. The note at the top says why ("The site turned the app away for this video."), nothing is listed to check, and the post's text is the original.
- A website the post names is offered before the recipe, in the box from T3.3. Pressing Import starts an ordinary link import.
- The words a draft was written from are kept with the recipe as an attachment, "From the video.txt" (decision 7 of the Phase 3 plan). It shows in Photos and files as any attachment does, where the cook can remove it before saving. A bookmark keeps no file.

## Unresolved

- The owner approved the step details on 24 Nov 2026 and expects they may want adjusting later. Adding and removing a link and correcting a time on a phone are not recorded as tried.
- A step and an ingredient are linked by the food's name. A step that says "the dry ingredients" is linked by hand.

- Attachments are not drawn; no fixture has one.
- Uploading: the mock shows a chosen photo from the device and sends it nowhere. Progress and failure of a real upload are drawn with T1.10.
- The browser's own back button and a reload are not guarded in the mock; the real editor (T1.8) must guard them.
- Whether the open row should scroll itself into view on a small phone.
- Video review (T3.6) has not been through the finish reviewer. The owner going through the five scenes on a phone is its check. Only placeholder drawings stand in for a video's picture.
