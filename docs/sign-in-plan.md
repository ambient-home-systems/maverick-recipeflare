# Maverick Recipeflare — Implementation Plan (the app's own sign-in)

12 Dec 2026. Companion to the [build plan](build-plan.md), which stays the source of truth for scope, architecture, roadmap and decisions except where this plan records the owner amending one; to the [implementation plan for Phases 0 and 1](implementation-plan.md), whose auth middleware, identity providers and members this builds on; and to the [Phase 3 plan](phase-3-plan.md), whose checks of the ways a link arrives (T3.7 to T3.9) were left for this work. This document turns the replacement of Cloudflare Access on our install into buildable work.

**Status. The owner approved this plan on 12 Dec 2026, with every default of [section 10](#10-decisions-for-the-owner) standing.** T6.1, passkeys and sessions in the API, T6.2, invites and members in the API, and T6.3, device tokens, are built (see [As built](#as-built)). T6.4, the design, is drawn on the mock screens (`/mock/sign-in`, `/mock/setup`, `/mock/invite`, `/mock/your-sign-in`, `/mock/members`) and waits for the owner's review on a phone. On 12 Dec 2026 the owner asked to replace Access before going on with Phase 5's share links (T5.7), rather than build a way around Access for them that would be thrown away. T5.7 waits for this plan's cutover; the rest of Phase 5 is unchanged.

## Contents

- [1. What this is](#1-what-this-is)
- [2. What was checked, and what it changed](#2-what-was-checked-and-what-it-changed)
- [3. Conflicts with the build plan and earlier decisions](#3-conflicts-with-the-build-plan-and-earlier-decisions)
- [4. How signing in works](#4-how-signing-in-works)
- [5. Members, invites and recovery](#5-members-invites-and-recovery)
- [6. Devices: the iPhone Shortcut](#6-devices-the-iphone-shortcut)
- [7. Changes to the data model, the shared schema and the API](#7-changes-to-the-data-model-the-shared-schema-and-the-api)
- [8. Screens, offline and testing](#8-screens-offline-and-testing)
- [9. The cutover from Access](#9-the-cutover-from-access)
- [10. Decisions for the owner](#10-decisions-for-the-owner)
- [11. Task list](#11-task-list)

## 1. What this is

The build plan's decision 4 already settles how the app signs people in without Access: "Passkeys, household members added by invite link; Access optional", in Phase 6. Phase 6 is also the Deploy button, the setup wizard, the published fetch-agent image and the test install in a fresh account. This plan takes from Phase 6 only what our own install needs to drop Access, builds it now, and leaves the rest of Phase 6 where it is. Its tasks are numbered T6.1 to T6.7; Phase 6's own plan, when it is written, numbers on from there.

| Part | What it means here |
| --- | --- |
| Passkeys | A member signs in with a passkey: Face ID, a fingerprint or the phone's code, with no password and nothing typed. The passkey is kept by the phone's own password manager (iCloud Keychain, Google Password Manager), so a member's new phone usually has it already |
| Sessions | Signing in gives the device a session, kept in an HttpOnly cookie and in D1, which lasts while the device is used ([§4.3](#43-sessions)) |
| Invites | The owner makes a link for a new member, or for a member who has lost every passkey. Opening it on the member's phone makes their passkey and signs them in. Nobody joins any other way |
| Setup secret | A Worker secret that makes the first owner of an empty install, and lets an owner who has lost every passkey make a new one ([§5.3](#53-the-setup-secret)) |
| Devices | A token a member makes in the app for the iPhone Shortcut, which may send a link to import and do nothing else. It replaces the Access service token ([§6](#6-devices-the-iphone-shortcut)) |
| Members screen | The owner's list of members: invite, rename, set the address links are emailed from, disable, end a member's sessions |
| Cutover | Access and passkeys on together, staging first, until every member has a passkey and every iPhone a device token; then Access is turned off and removed ([§9](#9-the-cutover-from-access)) |
| The ways-in checks | T3.7 to T3.9 run on production once Access is gone: a link by the Android share sheet, by the iPhone Shortcut and by email |

**Not in this plan:** the Deploy button, Workers Builds, the setup wizard's other steps, the published fetch-agent image and the fresh-account test (the rest of Phase 6); passwords, email links that sign in, or sign-in with Google or Apple (the build plan's scope rules out OIDC); members who belong to more than one household; and Home Assistant's API token (Phase 4, which is not committed). The device token of §6 is built so that an API token can later be one more scope of it.

**Gate:** Access is removed from production; every member signs in on their own phone with a passkey; the three ways in are checked there ([decision 10](#10-decisions-for-the-owner)).

## 2. What was checked, and what it changed

Read on 12 Dec 2026. Some pages could not be opened from where this plan was written (WebKit's site and bug tracker, Google's developer pages); for those only a search engine's summary was read, and the row says so. Rows marked *(on a phone)* are claims nobody here could try; T6.4 and T6.6 try them on the owner's phones.

| Fact | Source | What it changes |
| --- | --- | --- |
| `@simplewebauthn/server` 14.2.0 (8 Dec 2026), MIT, uses Web Crypto; its JSR page says it runs on Workers. Bundled for a neutral platform it has no `node:` import. In local workerd with no `nodejs_compat` its option functions ran; its verify functions were not tried | [npm](https://registry.npmjs.org/@simplewebauthn/server/latest), [JSR](https://jsr.io/@simplewebauthn/server), a test bundle | The library ([§4.1](#41-passkeys)). MIT is compatible with AGPL-3.0-only. T6.1's Worker tests run its verify functions in workerd against a software authenticator before anything else is built on it. About 670 KB before minifying, which the deploy dry run measures. `@passwordless-id/webauthn` (MIT, no dependencies) is the fallback |
| NoteFlare (MIT, the owner's) signs in with passkeys on a Worker through `@simplewebauthn/server` 14.1.0: challenges in D1 spent by a `DELETE … RETURNING` in the library's check; the relying party from the request's hostname, with the Vite page's localhost origin allowed in development; a cookie with no `__Host-` prefix and no `Secure` on localhost, so that development works over plain HTTP; a software passkey for its tests, made with WebCrypto. Safari 18 and later supports what it does not announce through `getClientCapabilities` | [NoteFlare](https://github.com/ambient-home-systems/noteflare): `worker/webauthn.ts`, `tests/helpers/webauthn.ts`, `docs/LOGIN-PLAN.md` | The library works on Workers in production. The same choices are made here, and NoteFlare's software passkey is taken for the Worker tests, with its notice: MIT is compatible with AGPL-3.0-only. The app offers passkeys wherever `PublicKeyCredential` exists, and asks nothing else of the browser |
| The Workers rate-limiting binding is generally available (19 Sep 2025): `ratelimits` in the Wrangler file, a `namespace_id` of our choosing, `simple: { limit, period }`, period 10 or 60 seconds. Counts are kept per Cloudflare location and are approximate | [Changelog](https://developers.cloudflare.com/changelog/2025-09-19-ratelimit-workers-ga/), [binding](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) | A brake on the routes without a member, not a lockout ([§4.5](#45-limits-on-trying)). It names no resource, so it goes in the Wrangler file in both configurations |
| The binding works in `wrangler dev --local` and in the Worker tests with `remoteBindings: false`, and enforces its limit in both | Tried with the repository's versions of Wrangler and the Vitest plugin | The limit is tested in the Worker tests and reached in the end-to-end run, with no account |
| An iPhone's Home Screen app has its own cookies and storage, apart from Safari's. A link opened from Messages or Mail opens in Safari, not in the app (summary only) | [WebKit bug 181849](https://bugs.webkit.org/show_bug.cgi?id=181849) | An invite opened from a message makes the passkey in Safari; the passkey is in iCloud Keychain, so the installed app then signs in with it. The invite page says so on an iPhone ([§5.1](#51-invites)) |
| Passkeys work in a Home Screen app on the iPhone. No primary source says so, but the owner's NoteFlare, another app on Cloudflare that the household uses, signs in with passkeys there (the owner, 12 Dec 2026). Others report a second `credentials.get()` in a single-page app failing until the page reloads, worse with no reload button (summary only) | The owner; [WebKit bug 241126](https://bugs.webkit.org/show_bug.cgi?id=241126) | Settled. Every passkey call comes from a tap; nothing is asked as a page loads. If a second call in one page fails on a phone, the band's sign-in loads the page again first, which is safe because the pile and the editor's work are kept |
| *(On a phone)* An installed Android app shares Chrome's cookies and passkeys, as NoteFlare's does | [Chromium's architecture notes](https://chromium.googlesource.com/chromium/src/+/main/components/webapps/docs/android_architecture.md) (summary only) | Tried on the owner's Android phone in T6.4 |
| A cookie the server sets is not held to Safari's seven days, unless the response looks like a third party's in disguise; a cookie set by script is. A Home Screen app's own site is exempt from Safari's removal of website data. Sessions in Home Screen apps were nonetheless reported lost on iOS 17.2 to 17.4 (summary only) | [WebKit on CNAME cloaking](https://webkit.org/blog/11338/cname-cloaking-and-web-privacy/), [WebKit bug 272325](https://bugs.webkit.org/show_bug.cgi?id=272325) | The cookie is set by the Worker with a `Max-Age`, never by script, and never without an end date: a cookie with none goes when the app's process ends. A lost session costs a tap and Face ID, and the band already handles it ([§4.3](#43-sessions)) |
| Apple documents a Shortcut's **Get Contents of URL** sending POST with a JSON body. Its pages do not mention the Headers field, which guides use for `Authorization: Bearer` | [Apple](https://support.apple.com/guide/shortcuts/apd58d46713f/ios), [a community guide](https://community.home-assistant.io/t/ios-shortcuts-with-ha-no-ssl-required/89529) | The device token is sent as `Authorization: Bearer` ([§6](#6-devices-the-iphone-shortcut)). It is what T3.8 never tried on an iPhone; T6.6 does |
| A Shortcut's **Import Questions** clear a field when the Shortcut is shared and ask the person it is shared with. *(On a phone)* whether a header's value can be one | [Apple](https://support.apple.com/guide/shortcuts/apdf330fd3a0/ios) | If it can, the household shares one Shortcut and each phone pastes its own token. If not, each phone builds its own, as now |

## 3. Conflicts with the build plan and earlier decisions

- **The order of the roadmap.** The build plan has the passkey login in Phase 6, after Phase 5. This plan builds it between T5.6 and T5.7, at the owner's request. It does not reopen decision 4: passkeys and invite links are what it said, and Access stays possible for an install that wants it (the `access` provider is kept, and our install turns it off).
- **"Our install sits behind Cloudflare Access."** The build plan's summary, its login section and its table of Cloudflare services say so. When the cutover is done, the summary and the login section are edited to say that our install uses the app's own sign-in and that Access is optional for any install. Until then they stay true.
- **"Only the health route sits above the auth middleware."** The sign-in routes cannot need a member: they are how one is had. They sit under `/api/v1/auth/`, after the write check and before the member check, and each refuses what it is not for ([§7.3](#73-the-api)). The rule in CLAUDE.md is amended to name them.
- **Whoever Access lets in is a member.** With Access gone there is no outside allowlist, so nobody joins by signing in: a new member needs an invite. `AUTH_AUTO_ENROLL` then means nothing and is retired with Access on our install. The first member of an empty install comes from the setup secret, not from being first.
- **The email address.** Today a member is known by their email address, and links emailed to the app are matched to a member by it (T3.9). A member who joins by invite has no address unless the owner gives one. The column is already nullable for this (implementation plan, §4.2). An address is used only to match links sent by email, and only the owner sets it ([decision 6](#10-decisions-for-the-owner)).
- **The Shortcut's token.** T3.8 built the Shortcut on an Access service token, by decision of the Phase 3 plan. That token cannot outlive Access. The Shortcut keeps its steps and changes its headers ([§6](#6-devices-the-iphone-shortcut)).
- **The app's files become public.** Behind Access nothing of the app loaded without signing in. Without it the app's own files (the page, its scripts, its icons, the `/mock` screens with their invented fixtures) load for anyone; everything of the household's is under `/api/` and needs a member. The repository is already public, so nothing is exposed that is not; the recipes, photos and lists are not among those files.

## 4. How signing in works

### 4.1 Passkeys

A passkey is a WebAuthn credential, made with the device's own authenticator and kept by its password manager. The Worker keeps only its public key.

- **Discoverable credentials.** Signing in asks for no name or address: the phone offers the passkeys it has for the app and the member picks one with Face ID or a fingerprint. Each passkey is made with `residentKey: "required"` and `userVerification: "required"`.
- **The relying party is the hostname the request came to.** A passkey made on staging works only on staging, and one made on production only there. The Worker reads it from the request, so no hostname is written in the repository or in a setting. The origin a passkey answers for is checked against the request's own origin.
- **The challenge** is random, kept in D1 for five minutes, and used once. A sign-in that answers a challenge twice, late or for another purpose is refused.
- **The library** is `@simplewebauthn/server` in the Worker and `@simplewebauthn/browser` in the app, both MIT ([§2](#2-what-was-checked-and-what-it-changed)). Nothing of WebAuthn is written by hand.
- **Every passkey call comes from a tap.** Nothing is asked of the phone as a page loads, and passkeys are not offered in a text box's suggestions: on an iPhone that would spend the one call allowed without a tap.
- A member can have several passkeys (a phone and a laptop that do not share a password manager), see them in the app by the name of the device that made them, and remove one. Removing the last one is allowed, after a question: the member then needs an invite to sign in again.
- **The counter** a passkey reports is kept but not enforced: synced passkeys report zero, and a counter that goes backwards is logged, not refused.

### 4.2 Signing in

The sign-in screen has one button, "Sign in with a passkey". Pressed, the app asks the Worker for a challenge, hands it to the browser, and sends back what the phone signed. The Worker checks it, finds the member by the passkey, refuses a disabled member, and starts a session. Signing in is the only thing on the screen: there is no way to make an account there.

The phone offers passkeys from another device too (a QR code read by a phone that has one). That is the phone's own feature and needs nothing of the app.

### 4.3 Sessions

- A session is a random token of 32 bytes. The cookie holds the token; D1 holds its SHA-256 hash, its member, when it began, when it was last used, and the name of the device it began on, so that a member can see where they are signed in. A database read cannot sign anyone in.
- The cookie is `__Host-recipeflare` with `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/` and a `Max-Age` as long as the session, set by the Worker, never by script. It is set again with each daily renewal. Lax is enough: a write from another site is already refused by the write check. On localhost the cookie is `recipeflare`, without `Secure`, so that `pnpm dev` and the end-to-end run work over plain HTTP.
- **How long it lasts** is [decision 3](#10-decisions-for-the-owner): by default it ends after 90 days without use, and every use moves that on, written at most once a day so that an ordinary request stays one read. There is no limit on a session that is used.
- Signing out ends the session on that device. A member can end all their sessions; the owner can end a member's, and disabling a member ends theirs.
- A request with a session cookie whose session has ended, or whose member is disabled, is refused with 401, and does not fall through to another provider, as a bad Access token does not today.
- The usual request costs one read, as it does now: the session and its member, joined.

### 4.4 The identity providers

The middleware keeps its shape ([implementation plan, §6.1](implementation-plan.md#61-one-middleware)). Two providers are added to the list `AUTH_PROVIDERS` names:

| Name | Reads | Yields |
| --- | --- | --- |
| `session` | The session cookie | The session's member, by ID |
| `device` | `Authorization: Bearer` with a device token | The token's member, by ID, for its scope only ([§6](#6-devices-the-iphone-shortcut)) |
| `access` (kept) | The Access token, and an Access service token | An email, mapped to a member as today |

An identity today is an email. It becomes an email or a member ID; a member ID never makes a member. `AUTH_PROVIDERS` is `access` unless set, as now; our install sets `session,device,access` during the cutover and `session,device` after it. The dev provider is unchanged and still refused off localhost.

### 4.5 Limits on trying

Every route that can be called without a member (sign in, the setup secret, an invite) is limited by the Workers rate-limiting binding, keyed by the caller's address: ten tries a minute for signing in, an invite and setup each. The binding counts per Cloudflare location and roughly, so it slows a guesser down and does not lock anyone out. The setup secret is compared in constant time. An invite or a device token is a random token of 32 bytes, so it cannot be guessed; the limit is for the setup secret, and against a flood.

## 5. Members, invites and recovery

### 5.1 Invites

- Only the owner makes an invite ([decision 4](#10-decisions-for-the-owner)), from the members screen: for a new member, or for an existing member to add a passkey (a lost phone, a phone that keeps passkeys elsewhere).
- An invite is a link with a random token after `#`, so that it is never sent to the server in a page load or kept in a log. It lasts seven days and is used once. The owner sees open invites and can cancel one.
- The owner sends the link however they like: a message, a QR code shown on their own phone. The app sends nothing.
- Opened, the invite page says whose household it is and who invited them. A new member types the name the household will see, and makes a passkey; they are then signed in. A member adding a passkey only makes it.
- An invite opened while signed in as someone else says so and offers to sign out first.
- On an iPhone an invite opened from a message opens in Safari, not in the installed app, whose cookies are its own. The passkey is made there all the same; the page then says to open the installed app and sign in, which finds it in iCloud Keychain.

### 5.2 The members screen

In Manage, for the owner: each member's name, role, how many passkeys and devices they have, and when they last signed in. The owner can invite, rename, set or clear the address a member's links are emailed from, disable (which ends their sessions and refuses their device tokens; their recipes, comments and imports stay), enable again, and end a member's sessions. The owner cannot disable themselves; there is one owner, as now. Every member sees their own part of it, "Your sign-in": their passkeys, their devices and their sessions, and can sign out everywhere.

### 5.3 The setup secret

`SETUP_SECRET` is a Worker secret, at least 24 characters, set in the GitHub environment like the others. The setup page, `/setup`, asks for it.

- **An empty install** (no members): the secret and a name make the first member, the owner, with the household row, and their passkey. This is what the build plan's "secure first run" asks for. Without it, an install whose Access is gone could be claimed by whoever opened it first; with it, an empty install refuses everything else until the owner has set up.
- **An install with an owner:** the secret lets the owner make a new passkey, for when every passkey is lost. It never makes another member.
- With no `SETUP_SECRET`, the setup page says that one must be set, and an empty install stays shut.

Our install already has its owner, so for us the secret is the owner's way back in. The rest of the build plan's setup wizard (choosing models, Access, the email-in address, a custom domain) stays in Phase 6.

## 6. Devices: the iPhone Shortcut

The Shortcut cannot use a passkey or a cookie. It sends a link with a device token: `Authorization: Bearer` followed by the token.

- A member makes one in "Your sign-in", names it after the phone, and is shown it once, with the steps to put it in the Shortcut. The Worker keeps its hash.
- Its scope is the one the Access service token has today: `POST /api/v1/imports`, and nothing else ([decision 7](#10-decisions-for-the-owner)). It never makes a member and does nothing for a disabled one.
- It does not run out. It shows when it was last used, and a member removes it, or the owner disables its member, to stop it at once.
- The Shortcut keeps T3.8's steps. Its two `CF-Access-Client-*` headers become one, `Authorization`, with `Bearer`, a space and the token. If a header's value can be an Import Question, the steps say so, and the household shares one Shortcut ([§2](#2-what-was-checked-and-what-it-changed)).
- The fallback T3.8 wrote down stays: a Shortcut that opens `/add/shared` in Safari needs no token, and imports when Import is pressed, signed in as Safari is.
- `ACCESS_SERVICE_TOKENS` and the service-token provider go when Access goes on our install; the provider stays in the code for an install that keeps Access.

## 7. Changes to the data model, the shared schema and the API

### 7.1 Tables

| Table | Columns | Notes |
| --- | --- | --- |
| `passkeys` | `id`, `member_id`, `credential_id` (unique), `public_key`, `counter`, `transports`, `backed_up`, `name`, `created_at`, `last_used_at` | `credential_id` and `public_key` as base64url text |
| `sessions` | `id`, `member_id`, `token_hash` (unique), `device_name`, `created_at`, `last_used_at`, `expires_at` | Rows past `expires_at` are deleted in the batch that starts a session: the app has no scheduled sweep |
| `auth_challenges` | `id`, `challenge`, `purpose`, `member_id`, `expires_at` | One use; deleted when answered, or with ended sessions once past five minutes. T6.2 adds `invite_id` |
| `invites` | `id`, `token_hash` (unique), `member_id` (null for a new member), `created_by`, `created_at`, `expires_at`, `used_at`, `canceled_at` | As built, also `name` and `passkey_id` (T6.2) |
| `device_tokens` | `id`, `member_id`, `name`, `token_hash` (unique), `scope`, `created_at`, `last_used_at`, `revoked_at` | `scope` is `import` for now, validated in the schema. As built, no `revoked_at`: removing a token deletes its row (T6.3) |

Each references `members`, never a recipe's child rows. `members.email` stays nullable and unique; nothing else in `members` changes.

### 7.2 The shared schema

New in `packages/schema/src/auth.ts`: the shapes of the sign-in routes (the browser's WebAuthn options and answers pass through as JSON, checked for their outline only; the library checks the rest), `Invite`, `PasskeySummary`, `SessionSummary`, `DeviceToken` and `MemberSummary` for the members screen. `Member` is unchanged.

### 7.3 The API

Without a member, under `/api/v1/auth/`, each behind the rate limit:

| Route | Does |
| --- | --- |
| `GET /auth/state` | Whether the install needs setting up, and whether the caller is signed in. Says nothing else |
| `POST /auth/sign-in/options`, `POST /auth/sign-in` | A challenge; then the phone's answer, which starts a session |
| `POST /auth/setup/options`, `POST /auth/setup` | With the setup secret: a challenge to make a passkey; then the passkey, which makes the owner or adds the owner's passkey |
| `GET /auth/invites/{token}`, `POST /auth/invites/{token}/options`, `POST /auth/invites/{token}` | What the invite is; a challenge; then the passkey, which makes the member or adds their passkey, and starts a session |

With a member, as every other route:

| Route | Does |
| --- | --- |
| `POST /auth/sign-out` | Ends this session, or every session of the member's with `{ everywhere: true }` |
| `GET /me/sign-in` | The member's passkeys, devices and sessions |
| `POST /me/passkeys/options`, `POST /me/passkeys`, `PATCH`/`DELETE /me/passkeys/{id}` | Add, rename and remove a passkey |
| `POST /me/devices`, `DELETE /me/devices/{id}` | Make a device token (answered once with the token) and remove one |
| `GET /members`, `PATCH /members/{id}` | The owner's: the list; rename, email address, disabled |
| `POST /members/{id}/sign-out` | The owner's: end a member's sessions |
| `GET /invites`, `POST /invites`, `DELETE /invites/{id}` | The owner's: open invites; make one (answered once with its link); cancel one |

Every new route gets its row in the implementation plan's "The API as built" table.

## 8. Screens, offline and testing

### 8.1 Screens

Designed first, on the mock screens, in "Recipe tin", and reviewed by the owner on a phone in both themes (T6.4):

- **Sign in** (`/sign-in`): the app's name, one primary button, and a line for someone who has no passkey: ask the household's owner for an invite. A refusal or a cancel goes in a `Notice`.
- **Setup** (`/setup`): the secret, a name for a first owner, then the passkey.
- **Invite** (`/invite`): who invited them, a name for a new member, then the passkey.
- **The band.** "You have been signed out", with "Sign in again", which now signs in where the page is, in a `Sheet`, with a passkey, and leaves the page as it was. It no longer opens a new tab when a page holds work: nothing is navigated away from. `holdWork()` stays for what else it does.
- **Your sign-in** and **Members**, in Manage. Members is the owner's.
- A device that has never signed in, and has nothing kept, opens on Sign in. One that has recipes kept opens on them with the band, as it does now.

### 8.2 Offline and the web data rules

- `api()` already treats a 401 as signed out. `redirect: "manual"` stays: it is harmless without Access and is what an install that keeps Access needs.
- The service worker's rules do not change. `/cdn-cgi/` is still Cloudflare's, and stays left to the network. Nothing it keeps is the household's.
- Signing out clears what the device keeps of the household's (the recipes' copy, the pile of photographed cards is asked about first), so that a shared computer does not keep them. Running out does not: the member is the same when they sign in again.

### 8.3 Testing

- Worker tests: each route; a challenge used twice, late or for another purpose; a session past its end, of a disabled member, or of a deleted passkey's member; a device token outside its scope; the setup secret on an empty install and on one with an owner; an invite used twice, late or canceled; the rate limit; the usual request still one round trip (`countingDatabase()`). The passkey answers are made in the test by a software authenticator (a key pair made with WebCrypto, taken from NoteFlare's tests), not recorded from a phone.
- End to end: Chromium's virtual authenticator, through the DevTools protocol, makes and uses real passkeys against the local Worker: setup on an empty install, an invite to a second member, sign in, sign out, the band's sign-in with a pile of cards on the page. These specs run against a server of their own with `AUTH_PROVIDERS=session,device` and no dev provider.
- Accessibility: the new screens join the spec's list.
- On phones (the owner's, T6.6): an iPhone and an Android phone, each in the browser and as the installed app.

## 9. The cutover from Access

In this order, staging first and then production; each step is reversible until Access is removed.

1. Deploy with `AUTH_PROVIDERS=session,device,access` and `SETUP_SECRET` set. Access is still in front, so nothing changes for anyone.
2. Each member, signed in through Access, adds a passkey in "Your sign-in" on each phone they use. Each iPhone gets a device token and its Shortcut new headers.
3. The owner checks, on the members screen, that every member has a passkey.
4. Remove the Access application for the hostname. Now nothing is in front of the app, and the app's own sign-in is the only way in.
5. Deploy with `AUTH_PROVIDERS=session,device`, and delete `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD`, `ACCESS_SERVICE_TOKENS` and `AUTH_AUTO_ENROLL` from the GitHub environment, and the service tokens in Zero Trust.
6. Run the checks of T3.7 to T3.9 (production only).

If step 4 goes wrong, adding the application again puts Access back in front, and the passkey sessions still work behind it. `docs/operations.md` is rewritten for an install with no Access: setup step 3 becomes the setup secret, "Members" becomes invites, and the Shortcut's steps use the device token. Access is kept as an optional section for an install that wants it.

## 10. Decisions for the owner

Each has a default. Saying nothing accepts the defaults.

| # | Decision | Default |
| --- | --- | --- |
| 1 | **Bring the sign-in forward from Phase 6, as this plan** | Yes, as T6.1 to T6.7, between T5.6 and T5.7. The rest of Phase 6 stays after Phase 5 |
| 2 | **Passkeys only.** No passwords, no sign-in links by email | Passkeys only, as decision 4 of the build plan says |
| 3 | **How long a session lasts** | Until 90 days without use; using the app moves it on. Access gives 24 hours today |
| 4 | **Who makes invites** | The owner only. An invite lasts seven days and is used once |
| 5 | **A member who loses every passkey** | Asks the owner for an invite to add one. The owner, if they lose every passkey, uses the setup secret |
| 6 | **The address links are emailed from** | Set by the owner for each member, on the members screen. Existing members keep theirs. A member without one cannot email links |
| 7 | **The Shortcut's token** | A device token per phone, made by its member in the app, able only to send a link to import, with no end date, removed by hand |
| 8 | **The setup secret** | Required for an empty install and for the owner's recovery; built now, because without Access an empty install must not be claimable |
| 9 | **Keep Access in the code** | Yes. Our install turns it off; another install may keep it in front, as decision 4 allows |
| 10 | **The gate** | On production: Access removed; every member signs in with a passkey on their own phone, as the installed app; one member joins or adds a passkey by invite; the owner's recovery is tried on staging; and T3.7 to T3.9 pass. Every workaround becomes an issue |

Things only the owner can do: review the mock screens on a phone (T6.4); set `SETUP_SECRET`; the cutover's steps in Zero Trust and GitHub (T6.6); and the checks on phones and production (T6.6, T6.7).

## 11. Task list

Each task is one pull request with its ID in the title. Hours are estimates and sum to about 30, inside Phase 6's 30 to 50 for all of it, though they will not all come out of it. "Needs you" marks a step in a dashboard, a decision, or a review on a phone.

| ID | Task | Acceptance checks | Hours |
| --- | --- | --- | --- |
| T6.1 | **Passkeys and sessions in the API.** The tables, the `session` provider, the sign-in and setup routes, sign out, "your sign-in" routes, the rate limit | §8.3's Worker tests for these; the usual request one round trip; an empty install refuses everything but setup; `AUTH_PROVIDERS` unset still means Access, and nothing changes for an install that does not set it | 8 |
| T6.2 | **Invites and members in the API** | An invite makes a member or adds a passkey, once, within seven days, unless canceled; only the owner makes one; disabling ends sessions and refuses device tokens; the owner sets an address and email-in matches it | 4 |
| T6.3 | **Device tokens.** The `device` provider and its routes | A token sends a link to import and is refused anything else; a removed token, or one whose member is disabled, is refused at once; the token is shown once and kept only as a hash | 3 |
| T6.4 | **The design** (needs you). Sign in, setup, invite, the band's sign-in in place, Your sign-in, Members | The owner has gone through the mock on a phone, in both themes | 5 |
| T6.5 | **Connected, end to end and accessibility.** The screens on real data, the band, signing out clears the device | §8.3's end-to-end specs with the virtual authenticator; no serious or critical accessibility finding on the new screens | 6 |
| T6.6 | **The cutover** (needs you). Staging, then production, as §9; the docs | Each member signs in with a passkey on their phone as the installed app; the Shortcut sends a link with its device token; Access removed; operations, CLAUDE.md and the build plan say how it is | 3 plus fixes |
| T6.7 | **The ways-in checks** (needs you). T3.7 to T3.9, on production | As the Phase 3 plan states them, and the gate of decision 10 | 1 |

## As built

### T6.1 Passkeys and sessions in the API

- **The library works in workerd.** `@simplewebauthn/server` 14.2.0 makes and checks passkeys in the Worker tests with no `nodejs_compat` change, against `test/softPasskey.ts`, a software authenticator taken from NoteFlare's tests (MIT, its notice kept): a real P-256 key and the WebAuthn bytes built by hand.
- **Routes:** as [§7.3](#73-the-api), with two changes. The setup routes take the first owner's `name` with the options too, so that the password manager keeps the passkey under it. And `/auth/state` answers on every install, to say whether passkeys are on; every other sign-in route answers 404 unless `AUTH_PROVIDERS` names `session`. `/auth/refresh`, Access's way back in, still answers on an install that keeps Access.
- **The provider is `session`.** An identity a provider gives is now an email or a member it found itself; a member is never made from the second. The request's session is on the context as `sessionId`, so that signing out ends it and the member's list marks it.
- **The cookie** is set again when a session is moved on, at most once a day, and cleared when a session is refused. On localhost it is `recipeflare`, with no `Secure`, and a page on another localhost port (Vite's) is an origin a passkey may come from.
- **Size.** The Worker's upload grows from 327 KiB to 465 KiB, gzipped, measured by the deploy dry run; the limit on Workers Paid is 10 MB.
- **Limits:** the `AUTH_LIMIT` binding, ten a minute, per address and per kind (sign-in, setup), in both configurations of the Wrangler file, with a namespace of its own for staging. It counts in the Worker tests and in `wrangler dev`.
- **Settings:** `AUTH_PROVIDERS` (a GitHub environment variable) and `SETUP_SECRET` (a secret) are passed by both workflows and the deploy script. Neither is set yet on staging or production, so nothing changes there until T6.6.
- **A member adding a passkey** needs only their session, as the plan says: no second proof. NoteFlare asks for its passphrase there because a passkey there also unlocks encrypted notes; nothing here is encrypted that way.
- **Not built here:** the invites (T6.2), device tokens (T6.3) and the screens (T6.4, T6.5). Nothing in the web app uses these routes yet.

### T6.2 Invites and members in the API

- **Routes:** as [§7.3](#73-the-api). `POST /invites` answers with the invite and its token, once, and the app writes the link from its own origin with `inviteLink()` (`/invite#<token>`), so no hostname is written in the Worker. The routes under `/members` and `/invites` are the owner's; anyone else is refused with 403 `forbidden`. Making an invite answers 404 unless passkeys are on, as the sign-in routes do; listing and canceling do not, so an invite made before passkeys were turned off can still be canceled.
- **An invite for someone new carries a name**, the owner's word for whom it is for (`invites.name`), which the invite page offers as the name to start from. With none, the person types one; a passkey is not asked for until there is a name, so the password manager keeps it under that name.
- **Used once, even twice at once.** Using an invite is one batch: it claims the invite by writing the new passkey's ID on it (`invites.passkey_id`), and the member and the passkey are inserted only if the invite then names that passkey. A claim by time alone was not enough: two answers in the same millisecond both matched, and made two members (a test freezes the clock to show it). A passkey the household already has undoes the batch and leaves the invite open.
- **A passkey made for one invite is refused by another** (`auth_challenges.invite_id`), and one made for an invite to add a passkey is refused for any member but that invite's.
- **When a member last signed in** is the latest use of one of their passkeys. A member who has only ever come in through Access has none.
- **Disabling** deletes the member's sessions in the same batch; their passkeys are then refused at sign-in with `member_disabled`, and enabling them again lets the same passkeys back in. The owner cannot be disabled. "Sign out everywhere" for a member ends their sessions and nothing else. Device tokens are refused for a disabled member in T6.3, where they are built.
- **An address** is set by the owner, lowercased, and unique; a link emailed from it is imported in that member's name by the email handler as before (T3.9), with no change there.
- **Not built here:** device tokens (T6.3) and the screens (T6.4, T6.5). An invite opened while signed in as someone else is the invite page's to say (T6.4); the API simply starts a session for whoever used it.

### T6.3 Device tokens

- **The provider is `device`** (`auth/device.ts`). It takes a request that sends `Authorization: Bearer`, and only that: another kind of `Authorization` header is left to the other providers. An unknown token is refused with 401 `unknown_device_token`, a token asked to do more than its scope with 403 `device_token_scope`, and a disabled member's with 403 `member_disabled`; none falls through to another provider. It sets no cookie.
- **The scope `import`** lets through `POST /api/v1/imports` and nothing else, the Access service token's rule, which now asks the same function (`inScope()`). The request still passes the write check, as the Shortcut's does: it sends JSON.
- **Routes:** `POST /me/devices` with `{ name }` answers with the token once (201), at most twenty a member; `DELETE /me/devices/{id}` removes one of the member's own, and the next request with it is refused. "Your sign-in" lists them without the token, and the members list counts them. Making one answers 404 unless `AUTH_PROVIDERS` names `device`.
- **Removing deletes the row**, as removing a passkey does, so the table has no `revoked_at`. Disabling a member keeps their tokens and refuses them; enabling the member again lets them back in.
- **Last used** is written at most once an hour, so most uses are one read.
- **For the cutover (T6.6):** while Access is still in front, the Shortcut has to get through Access as well, so in step 2 it sends both its `CF-Access-Client-*` headers and the new `Authorization` header. With `session,device,access` the device provider is asked before Access and takes the request by its token. Once Access is removed, the two Access headers come out of the Shortcut.
- **Not built here:** the screens (T6.4, T6.5), and the Shortcut's steps in `docs/operations.md`, which change at the cutover.

### T6.4 The design

- **Drawn as mock screens**, from real components given data and handlers as props: Sign in, Setup and the invite in `apps/web/src/pages/signin/`, the band and its sign-in sheet in `apps/web/src/shell/SignedOutBand.tsx`, Your sign-in and Members in `apps/web/src/pages/manage/`. `/mock/sign-in`, `/mock/setup`, `/mock/invite`, `/mock/your-sign-in` and `/mock/members` draw them, each with its scenes, and answer every press themselves after a pause; nothing is sent. The design's contract is `apps/web/.impeccable/surfaces/src-pages-signin-signinscreen-tsx.md`.
- **The owner's answers** of 12 Dec 2026: the word is "passkey" ("Sign in with a passkey"); the sign-in page names the app and nothing of the household; an invite's link is offered to the share sheet and to Copy, and shown once.
- **The pages before sign-in fill the screen** (`isSignInPage()` in `shell/nav.ts`, which `isFullScreen()` asks): no navigation leads anywhere from them. The navy band carries the app's name, and one card holds the page, its title on the red rule and the passkey as its primary button.
- **How a step went** is a `SignInOutcome` (`pages/signin/signInOutcome.ts`): done, a refusal of one box (shown under it: the setup secret, a name, an address), a refusal of the step (a notice), or a prompt closed without a passkey (said quietly, as nothing went wrong). A handler answers with one and never throws.
- **An invite opened while someone is signed in** offers to sign them out first, in place of the passkey. On an iPhone the page ends by sending the new member to the app on the Home Screen, where the passkey just made signs them in.
- **The band** keeps Access's link as it is today; with passkeys on, its Sign in again opens a sheet over the page with the passkey button, and nothing is navigated away from. T6.5 switches it.
- **Your sign-in:** passkeys (rename, remove, asked first, and told that the last one leaves only an invite), the iPhone Shortcut's tokens (made from a sheet that shows the whole `Authorization` header once, with Copy and the steps in Shortcuts), and where the member is signed in, with Sign out and Sign out everywhere under that list. Signing out says the recipes kept on the device are cleared.
- **Members:** a row a member with their counts, a sheet to change their name and the address their emailed links come from, to send them a passkey invite, sign them out everywhere, or disable them (asked first) and let them back in; the owner is never offered Disable. Open invites, each with Cancel. Invite someone is the screen's action.
- **Not built here:** the routes and the connection to the API (T6.5), which also adds Your sign-in and Members to the Manage index, puts the band's sign-in sheet in the shell, and clears what the device keeps at sign-out. The owner's review of the mock on a phone, in both themes, is this task's acceptance check.

### T6.5 Connected

- **The pages** are `pages/SignInPages.tsx` (Sign in at `/sign-in`, Setup at `/setup`, the invite at `/invite`, its token read from after `#`), `pages/YourSignInPage.tsx` at `/manage/sign-in` and `pages/MembersPage.tsx` at `/manage/members`, the owner's; anyone else is sent back to Manage. Manage lists both under "Signing in" where passkeys are on, Members for the owner only. On an install that signs in with Access alone, every one of them sends the page on (to the list, or to Manage), as there is nothing for it to do.
- **The browser's half of a passkey** is `@simplewebauthn/browser` 14.2.0 (MIT), the server library's partner, in `api/passkeys.ts`: ask for options, hand them to the phone, send back its answer. Each step answers with a `SignInOutcome`: a closed prompt is `canceled`; a wrong setup secret and a missing name go under their boxes, as does an address another member has; the API's other refusals are its own words, made a sentence. An invite used meanwhile shows the ended frame.
- **`api()` gains `beforeSignIn`** for the routes that need no member. Their 401 is a refused passkey, thrown as an `ApiError`, not a session run out, and their 200 does not take the band away: a sign-in says so itself (`markSignedIn()`). `redirect: "manual"` stays. `api()` also takes `PATCH`.
- **`/auth/state` says whether device tokens are on** (`devices`), so that Your sign-in offers the Shortcut's token only where it works. The shared `AuthState` gains the field.
- **After signing in** the page goes back to where the member was sent from (`/sign-in?return=`, a path of the app's own, checked by `safeReturn()`), and everything but `["auth", …]` is asked again.
- **The band.** Where passkeys are on, Sign in again opens the sheet over the page, and the sign-in happens there; the page and anything it holds stay as they were. Where they are not, Access's link is as before. The install is asked how it signs people in only once someone is signed out.
- **A device that keeps no recipes** goes to Sign in when it finds itself signed out, and comes back to its page after. One that keeps recipes stays on them, with the band. It is sent once: while the page changes, the band still sees the address it is going to, and asked again it would send the sign-in page to itself, deeper each time.
- **Signing out** (`api/signOut.ts`) ends the session on the server, then lets go of what the device keeps of the household's: the query cache but `["auth", …]`, the recipes' copy, the photos the service worker kept (`rf-photos-v1`), cook mode's ticks, and the pile of photographed cards. The sign-out sheet asks about the pile first: it says how many cards are waiting and that signing out deletes them. A session that had already run out counts as ended for Sign out, but not for Sign out everywhere, which must reach the server. A session that runs out clears nothing.
- **An invite opened while someone is signed in** asks the server who that is (`["auth", "me"]`, never the copy kept on the device), and Sign out there clears the device as Your sign-in's does. On an iPhone's Safari, not the app on the Home Screen, the invite ends on the note to open the app.
- **End to end** (`e2e/passkeys/sign-in.spec.ts`, the Playwright project `passkeys`): a second local Worker on port 8798, with `AUTH_PROVIDERS=session,device`, the dev provider off, a setup secret of its own and a database of its own, serving the first server's build. Chromium's virtual authenticator, through the DevTools protocol, makes and uses real passkeys: an empty install opens on Sign in and is set up (a wrong secret first); the owner invites Robin, who makes a passkey in a second browser, and the invite then shows as ended; the owner signs out and in again; and with a photographed card on the page and the cookie gone, the band's sheet signs in again and the card is imported. Each screen on the way is checked for serious and critical accessibility findings.
- **Not done here:** the cutover (T6.6) and the ways-in checks (T6.7). Nothing changes on staging or production until `AUTH_PROVIDERS` is set there.

### T6.6 The cutover

- **Prepared, not yet run.** The cutover's steps are the owner's, in Zero Trust, GitHub and on the household's phones. `docs/operations.md` now has them as a checklist ("The cutover from Access"), each step with what to check, staging first, and says where each hostname stands: on 15 Dec 2026, neither has been cut over. When one is, its date and anything that needed working around go here.
- **One fix for the time both sign people in.** During steps 1 to 3, Access is still in front with passkeys on behind it. When a member's Access session runs out, Access answers every request with a redirect to its own sign-in page, and a passkey cannot get past it: the band's sheet would have failed, and a device with no recipes would have been sent to a Sign in page that Access also turns away. `api()` now says how the device was found signed out (`markSignedOut("redirect")` for Access's redirect, `"refused"` for the app's own 401, `useSignedOutBy()` in `api/session.ts`), and the band offers the passkey only after a 401. Turned away by Access, it keeps Access's link, and nothing is sent to Sign in.
- **The deploy needs no change.** It sets only the Worker secrets it is given, so leaving the Access settings out (step 5) is a deploy like any other; with `access` not named, nothing reads them. A deploy keeps the secrets it is not given, though, so step 5 deletes the four Access settings from the Worker too, in the dashboard.
- **`docs/operations.md` is written for an install with no Access:** setup step 3 is the setup secret, then the first owner on Setup; Members is invites, passkeys, how long a sign-in lasts (90 days without use) and the two ways back in; "Checking a deploy" opens on Sign in; the Shortcut sends its device token, and its two Access headers too while Access is in front. Access, its applications, its members, its service tokens for the Shortcut and the device that could not sign in again, is a section of its own for an install that keeps it.
- **Still to do, the owner's:** steps 1 to 5 on staging, then on production, and this task's checks: each member signs in with a passkey on their phone as the installed app; the Shortcut sends a link with its device token; Access removed. Then T6.7.
