---
version: 1
slug: "src-pages-signin-signinscreen-tsx"
primary_target: "src/pages/signin/SignInScreen.tsx"
related_targets: ["src/pages/signin/SignInFrame.tsx","src/pages/signin/PasskeyStep.tsx","src/pages/signin/SetupScreen.tsx","src/pages/signin/InviteScreen.tsx","src/shell/SignedOutBand.tsx","src/pages/manage/YourSignInScreen.tsx","src/pages/manage/MembersScreen.tsx","src/mock/MockSignIn.tsx"]
---

# Signing in

Scope: the screens of the app's own sign-in (task T6.4 of `docs/sign-in-plan.md`, §8.1): Sign in (`/sign-in`), Setup (`/setup`), an invite (`/invite`), the band's sign-in sheet, and in Manage, Your sign-in and Members. Built as real components given data and handlers as props, drawn at `/mock/sign-in`, `/mock/setup`, `/mock/invite`, `/mock/your-sign-in` and `/mock/members`, where nothing is sent. T6.5 connects them. Mode: Operate.

Audience and job: a member of one household, on a phone, who wants to be at their recipes. Signing in is in the way of that, so the job is one press. The owner, a few times a year, invites someone, gives a member a new passkey or lets someone go. Success is never thinking about it.

Constraints: everything in the shell brief (`src-shell-appshell-tsx.md`). The owner's answers of 12 Dec 2026: the word is "passkey" ("Sign in with a passkey"); the sign-in page names the app and nothing of the household; an invite's link is offered to the phone's share sheet and to Copy, and shown once.

## Direction contract

These screens extend the shell's contract; they do not open a new one. THESIS, OWN-WORLD, SIGNATURE and RAISES apply unchanged.

THESIS: a door, not a form. The pages before sign-in are one card on the ground with one primary button, the passkey; a box appears only where the server needs words (the setup secret, a new member's name). In Manage, sign-in is a list like the household's other lists: ruled rows that open a sheet.

OWN-WORLD: the tin's. The pages before sign-in have no navigation, so they fill the screen (`isSignInPage()` in `shell/nav.ts`): the navy band carries the app's name where the header would, and the card overlaps it, its title on the red rule. Everything else is the shell's: ink text, state in a `Notice` band, the primary button for the one action that matters.

STORY: a new member opens the owner's link, reads "Sam invited you to The Rivera kitchen's recipes.", keeps the name the owner typed, presses Make a passkey, confirms with their face, and is at the list. On an iPhone the link opened in Safari, so the page ends by sending them to the app on the Home Screen, where Sign in with a passkey finds the passkey just made.

FIRST VIEWPORT, on a phone: the navy band with "Recipeflare"; the card with its title on the red rule ("Sign in"), two lines on what a passkey is, and the full-width primary button with a key. Under the card, outside it: who to ask for an invite.

FORM: one card, optionally a footer line under it; seed:f0b15d1ef541303b (the shell's, inherited). The plan fixes the screens and what each says; these extend the shell, so no new world was rolled.

DECISIONS:
- A refusal that belongs to a box (a wrong setup secret, a name, an address another member has) is under the box, and the box is marked invalid. Anything else is a problem notice above the button. A prompt closed without a passkey is said quietly, with an information icon and no alarm: nothing went wrong.
- A browser with no passkeys is told where they work, and is not offered the button. Offline, the button is shown but disabled, under a notice.
- An install with no members offers setup and nothing else. Setup with an owner already there asks no name and says it never adds anyone else. An install with no setup secret says what the deploy must set and offers no box.
- An invite used or run out while it was open ends in the "This invite has ended" frame, with no button: pressing again could only fail again. The page turns that refusal into the ended state.
- An invite someone else is signed in on offers to sign them out first, as the card's primary button in place of the passkey ("Sign Sam out"): using it would otherwise sign the wrong person out with no word.
- The band's way back in, once passkeys are on, is a sheet over the page with the passkey button: nothing is navigated away from, so nothing held on the page is lost, and the band no longer opens a tab.
- Your sign-in: passkeys (rename, remove; a synced one is marked "synced"), then the iPhone Shortcut's tokens, then where you are signed in, with this device marked, and under that list, Sign out and Sign out everywhere. Sign-out is not in a sticky bar: nobody comes here to sign out every time. Removing the last passkey says that only an invite gets them back in. Signing out, here or everywhere, says the recipes kept on this device are cleared.
- A Shortcut token is made from a sheet that asks which phone it is for, then shows the whole Authorization header once, read-only, with Copy and the three steps in Shortcuts. Done lets go of it.
- Members: one ruled row per member, with an owner mark and a line of counts ("2 passkeys · 1 Shortcut · Signed in today"), or "Disabled: cannot sign in". The member's sheet has their name and the address their emailed links come from, and quiet buttons for a passkey invite, signing them out everywhere, and disabling them (asked first) or letting them back in. The owner is never offered Disable, and the sheet says so. Open invites follow, each with Cancel. Invite someone is the screen's action, in the sticky bar.
- An invite's link is shown once, read-only, with Share (where the device has a share sheet) and Copy, and says it works once, for seven days, and to send it only to the person it is for.
- A sheet that swaps its content for a question moves focus to the way back, and back to the button that asked when the question is put away, as Manage's lists do (`useQuestionFocus()`). Once a member is disabled, focus goes to "Let them sign in again", which stands where Disable stood.
- Loading is skeleton rows in the list's shape, as Manage's lists draw it.
- Dates are the household's words: "Last used today", "Signed in Dec 10". Only Today and Yesterday are lowercased in a sentence (`dayInSentence()`).

FINISH: viewport captures at 390 px in both themes of every scene of the five mock routes, scrolled through, and of the flows (a token made, a passkey renamed and removed, signing out here and everywhere, the band's sheet, a member's sheet, disabling with the focus shown, an invite made and its link, a refused address, a refused and a closed passkey prompt, a wrong setup secret, the iPhone ending, an invite used meanwhile). The accessibility check covers ten of them in both themes. Put through the finish reviewer.

## Unresolved

- The owner has not gone through the mock on a phone in both themes. That is this task's acceptance check.
- In the mock the band is drawn inside the page, under the header; in the app it is the shell's, above the header. T6.5 puts it there.
- The Manage index has no rows for Your sign-in and Members yet: T6.5 adds them with the routes, so no row leads nowhere.
- Whether a passkey's name should be suggested from the device ("iCloud Keychain") is the server's (T6.1 names it from the authenticator); the screen only shows it.
