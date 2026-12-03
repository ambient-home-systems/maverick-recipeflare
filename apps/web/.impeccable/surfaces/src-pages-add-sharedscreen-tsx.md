---
version: 1
slug: "src-pages-add-sharedscreen-tsx"
primary_target: "src/pages/add/SharedScreen.tsx"
related_targets: ["src/pages/SharedPage.tsx","src/mock/MockShared.tsx","src/pages/add/sharedLink.ts"]
---

# A shared link

Scope: the page Android's share sheet opens when a link is shared to the installed app (task T3.7 of `docs/phase-3-plan.md`), at `/add/shared`. Built as a real component in `src/pages/add/` and drawn at `/mock/shared` from invented shares, where nothing is sent. Mode: Operate.

Audience and job: someone in TikTok, Instagram, YouTube or a browser who has just seen a recipe and pressed Share, then Recipeflare. They are half in the other app: the job is one look to see the right thing arrived, one press, and back to scrolling. Success is the import on the list without having typed or pasted anything.

Constraints: everything in the shell brief (`src-shell-appshell-tsx.md`). Any site can open this address with any link, so the page imports nothing until Import is pressed. Android puts the link in the shared text among words of its own, so what is shown is the link the page found, not what was sent.

## Direction contract

This screen extends the shell's contract; it does not open a new one. THESIS, OWN-WORLD, SIGNATURE and RAISES apply unchanged.

THESIS: a confirmation, not a form. What arrived is named in plain words ("A TikTok video", "A page on kitchen.example.com") above the link itself, and one primary button takes it in. It refuses the share-sheet habit of acting on arrival: a link that turns up unasked waits for the cook's press.

OWN-WORLD: the tin's, unchanged: the title on the red rule, ink text, state said in words in a `Notice` band, the primary button for the one action that matters and a quiet one beside it.

STORY: the cook shares, reads the one line that names the video, presses Import, sees the list with the import starting, and goes back to the other app.

FIRST VIEWPORT, on a phone: navy header; "Import a shared link" on the red rule; when the household already has it, a notice band; then the link's kind with its icon (a clapperboard for a video, a link for a page) as a heading, the link in a ruled box, two lines on what happens, and Import (primary, a download icon) with Not now (quiet) beside it.

FORM: a single section with an optional notice above it; seed: none (pinned). The plan pins it: "Shows the link it was given, what it is, says if it is already a recipe, and has one button, Import."

DECISIONS:
- The link is shown whole, wrapped, in a ruled box, so the cook can see it is the right one; it is not a link to follow.
- The words under it differ for a video ("reads the post, and what is said and shown in the video") and a page ("reads the page and shows you what it found to check"), and both end saying nothing is imported until Import and nothing saved until it is checked.
- Already a recipe: "You already have a recipe from this video. It can still be imported again.", with the recipe's title as the way to it. An import waiting: "An import of this video is in the list, ready to review." with "Review it", or "being read" with "See the list". Neither takes Import away; the plan lets the cook import again.
- The check behind those notices is asked as the page opens and changes nothing. If it fails, the page says nothing about it: Import still works, and review warns about a duplicate as it always has.
- Import goes to the list, where the import's row says how it is going. Not now goes to the list too. Neither goes back to the other app: a web page cannot.
- A share with no link in it (a photo's caption, a note) is an empty state, "There is no link in what was shared", with "Go to Add".
- Offline, a notice says importing needs a connection and the link stays on the page until there is one, and Import is disabled.
- A refused import (the daily limit, a link the server refuses) is said in a notice under the link, with the server's words.

FINISH: not put through the finish reviewer. Screenshots of the video, recipe, waiting (dark) and no-link scenes were looked at on a 390 px phone. The accessibility check covers the page, the recipe notice and the no-link state in both themes.

## Unresolved

- The owner has not shared from the four apps on an Android phone. That is this task's acceptance check.
- Whether a TikTok share sometimes carries the link in `title` only, or as a short link that cannot be followed. The page handles both, but neither has been seen.
- The same notice on the Add page, before a pasted link is imported, is not built.
- The page shows no picture of the video: that would need the fetcher before Import, which would be importing unasked.
