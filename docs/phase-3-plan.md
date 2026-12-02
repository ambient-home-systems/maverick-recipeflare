# Maverick Recipeflare — Implementation Plan (Phase 3: social-media video import)

2 Dec 2026. Companion to the [build plan](build-plan.md), which stays the source of truth for scope, architecture, roadmap and decisions; to the [implementation plan for Phases 0 and 1](implementation-plan.md), whose import jobs, auth and rules this builds on; and to the [Phase 2 plan](phase-2-plan.md), whose staged imports, model runner and rules for every AI step carry over unchanged. This document turns Phase 3 into buildable work.

**Status.** A draft for the owner's approval. On 2 Dec 2026, with Phase 2 complete, the owner said to go on to Phase 3. **Nothing of Phase 3 is built**, and nothing will be until the owner has approved this plan, answered or accepted the defaults of [section 9](#9-decisions-for-the-owner), and said which tasks to start with.

## Contents

- [1. What Phase 3 is](#1-what-phase-3-is)
- [2. What was checked, and what it changed](#2-what-was-checked-and-what-it-changed)
- [3. Conflicts with the build plan](#3-conflicts-with-the-build-plan)
- [4. How a video import runs](#4-how-a-video-import-runs)
- [5. The fetch agent](#5-the-fetch-agent)
- [6. Getting a link in](#6-getting-a-link-in)
- [7. Changes to the data model, the shared schema and the API](#7-changes-to-the-data-model-the-shared-schema-and-the-api)
- [8. Screens, testing, cost and privacy](#8-screens-testing-cost-and-privacy)
- [9. Decisions for the owner](#9-decisions-for-the-owner)
- [10. Task list](#10-task-list)

## 1. What Phase 3 is

From the build plan's scope, its section on social-media video import, and its roadmap:

| Feature | What it means here |
| --- | --- |
| Video import | A link to a TikTok, an Instagram Reel, a YouTube video or Short, or a Facebook video becomes a draft in review, as a link to a recipe page does today. The draft is written from the post's caption, the video's subtitles or what is said in it, and the words shown on screen |
| Caption first | A post whose caption holds the whole recipe is written up from the caption alone. Nothing is downloaded |
| The fetch agent | A small program in a Docker container on the home server. It takes the video jobs, downloads what the Worker cannot (audio, subtitles, the post's text, a few frames) with yt-dlp and ffmpeg, and hands them to the Worker. Outbound HTTPS only; no open port |
| Share to the app | Android: the installed app appears in the share sheet. iPhone: a Shortcut in the share sheet sends the link. Any device: email the link to a recipes address. And, as today, paste it on Add |
| Nothing invented | Phase 2's rules hold for every word. A video with no recipe in it is kept as a link, with its picture, and not padded into a recipe |

**Gate (from the roadmap):** TikTok, Reels and YouTube links each produce a reviewable draft. [Section 9](#9-decisions-for-the-owner), decision 8, proposes how that is counted.

**Out of Phase 3**, so that gate testing does not log them: the Cloudflare Container as a second home for the downloader (decision 6); publishing the fetch agent's image for other households (Phase 6); bulk import of many links (Phase 5); timers in cook mode; importing while offline; a native share extension (after Phase 6).

## 2. What was checked, and what it changed

Read on 2 Dec 2026. The Cloudflare pages and yt-dlp's own README, changelog and wiki were read directly. The network this plan was written on could not reach Chrome's, WebKit's, TikTok's or Meta's pages, or the platforms themselves: rows that rest on those are marked *(from search summaries)*, and T3.1 checks them again from the deployed Worker and on real phones before anything depends on them.

| Fact | Source | Effect on this plan |
| --- | --- | --- |
| A queue has exactly one consumer, of one type: a Worker or HTTP pull. A pull consumer can no longer be declared in the Wrangler file; it is added with `wrangler queues consumer http add`. Pulling and acknowledging are REST calls to the account's API, with a token holding **Queues: Edit for the whole account**: no page shows a token scoped to one queue. Visibility timeout up to 12 hours, batches up to 100, retention 4 days by default and up to 14 | [Pull consumers](https://developers.cloudflare.com/queues/configuration/pull-consumers/), [how Queues works](https://developers.cloudflare.com/queues/reference/how-queues-works/), [limits](https://developers.cloudflare.com/queues/platform/limits/) | A pull consumer would put a token on the home server that can read, write and delete every queue in the account, beside the Access credential the agent needs anyway to hand files to the Worker. Decision 1 proposes instead that the agent asks the app for work ([§3](#3-conflicts-with-the-build-plan), [§5.2](#52-how-it-gets-jobs-and-how-it-signs-in)) |
| Whether a pull consumer's dead-letter queue works is implied by the CLI's options and stated nowhere | Same pages | Not relied on |
| An Access service token is sent as `CF-Access-Client-Id` and `CF-Access-Client-Secret`. It is admitted only by a policy whose action is **Service Auth**. The token Access passes to the Worker for it has `common_name` (the token's client ID) and an empty `sub`, and **no `email`**. A token's lifetime is chosen when it is made; Access can warn a week before it runs out | [Service tokens](https://developers.cloudflare.com/cloudflare-one/access-controls/service-credentials/service-tokens/), [application token](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/application-token/) | The 403 that the Phase 0 plan gives a service token until "Phase 3 gives service tokens their own provider" is lifted here: a new identity provider maps a token's client ID to the agent or to a member ([§6](#6-getting-a-link-in)) |
| R2 lifecycle rules delete objects under a prefix after a number of days. They are set in the dashboard or with `wrangler r2 bucket lifecycle add`; no page shows the Wrangler file holding them. Objects go within about a day of expiring | [Object lifecycles](https://developers.cloudflare.com/r2/buckets/object-lifecycles/), [Wrangler R2 commands](https://developers.cloudflare.com/workers/wrangler/commands/r2/) | The deploy script makes sure each bucket has the rule for `import-media/`, as it makes sure the dead-letter queue exists |
| R2 tokens can be limited to a bucket, but none is write-only. Presigned upload addresses need S3 keys and signing in the Worker; the binding cannot make them | [R2 tokens](https://developers.cloudflare.com/r2/api/tokens/), [presigned URLs](https://developers.cloudflare.com/r2/api/s3/presigned-urls/) | The agent gets no R2 credential. It sends files to the Worker, which writes them with the binding it already has |
| A request body may be 100 MB on a Free or Pro zone. A Worker has 128 MB of memory | [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) | A few megabytes of audio and frames go through the Worker easily. The Worker streams each file to R2 and does not hold it |
| Email Routing hands a message to a Worker's `email()` handler: envelope `from` and `to`, the headers, the raw message as a stream, and `rawSize`. At most 25 MiB. A reply is allowed once and only for a message that passed DMARC. The domain **must use Cloudflare DNS**. The rule sending an address to the Worker is made in the dashboard; the Wrangler file has no setting for receiving. Locally, a message is posted to `/cdn-cgi/local/email` on the Worker's port. `postal-mime` is the parser the docs use | [Runtime API](https://developers.cloudflare.com/email-routing/email-workers/runtime-api/), [routing](https://developers.cloudflare.com/email-service/get-started/route-emails/), [limits](https://developers.cloudflare.com/email-service/platform/limits/), [local development](https://developers.cloudflare.com/email-service/observability/local-development/routing/) | Email-a-link is possible only if the household's domain is on Cloudflare DNS (decision 3). The handler is tested by posting a message to it, as the docs show |
| `@cf/openai/whisper-large-v3-turbo` is listed, not deprecated, and **no longer beta**. It takes the audio as base64 (or a body with a content type), and answers with the text, segments with times, and the language it detected. $0.0005 an audio minute, **46.63 Neurons**. No limit on length is stated; the docs suggest cutting long audio up. The only example is an MP3. `whisper-tiny-en` was retired on 20 Nov 2026; Deepgram Nova-3 is ten times the price | [Whisper large v3 turbo](https://developers.cloudflare.com/workers-ai/models/whisper-large-v3-turbo/), [pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/), [deprecations](https://developers.cloudflare.com/changelog/post/2026-11-05-planned-model-deprecations/) | Turbo is the speech model in every profile. The agent sends mono MP3 at a low bitrate, at most ten minutes of it (decision 9). The build plan's 47 Neurons a minute stands |
| Speech recognition: 720 requests a minute | [Workers AI limits](https://developers.cloudflare.com/workers-ai/platform/limits/) | Far above a household's use |
| AI Gateway works out a call's cost from its tokens. A speech model reports none | [Gateway costs](https://developers.cloudflare.com/ai-gateway/observability/costs/) | The gateway will show a transcription as costing nothing. `ai/cost.ts` works it out from the audio's length and a price per minute |
| Gemma 4 26B and Qwen 3.8 27B are still listed and take pictures. Their request schema allows several pictures in one message; no page says that more than one works, or gives a limit | The two model pages and their input schemas | The `frames` stage tries the frames in one message and falls back to one call a frame; T3.6 finds out on staging which works |
| yt-dlp is at 2026.11.23. For YouTube it needs `yt-dlp-ejs` and a JavaScript runtime, Deno by default (2.3 or later). YouTube is "gradually enforcing" PO tokens, which yt-dlp cannot make. Instagram often needs a cookies file; Facebook's sign-in was removed and cookies are its only route. Subtitles, the description and low-bitrate audio each have an option | yt-dlp's [README](https://github.com/yt-dlp/yt-dlp/blob/master/README.md), [changelog](https://github.com/yt-dlp/yt-dlp/blob/master/Changelog.md), wiki | The image holds yt-dlp, `yt-dlp-ejs`, Deno and ffmpeg. YouTube may still refuse a household address now and then; the import then goes on without the video ([§4.3](#43-when-it-goes-wrong)) |
| yt-dlp is under the Unlicense, but its PyInstaller builds include GPLv3 code; installed from PyPI it is the Unlicense alone. FFmpeg is LGPL 2.1 or later, GPL 2 or later when built with GPL parts | yt-dlp's LICENSE and README; FFmpeg's LICENSE.md | yt-dlp is installed from PyPI. ffmpeg is Debian's package, a separate program in the image, as the build plan's licensing section has it. Not legal advice |
| *(from search summaries)* Web Share Target works in Chrome on Android, and only for an installed app. Android does not fill the shared `url`: a link arrives in `text`, now and then in `title`. Safari's bug for it (194593) is still open. Firefox for Android has not shipped it | Chrome's [Web Share Target](https://developer.chrome.com/docs/capabilities/web-apis/web-share-target) article; WebKit and Mozilla bug trackers | The shared page looks for a link in `url`, `text` and `title`, in that order. The iPhone needs the Shortcut, as the build plan says |
| *(from search summaries)* A Shortcut's "Get Contents of URL" can POST JSON. Apple's page does not mention its headers field, though people use it | [Apple's guide](https://support.apple.com/guide/shortcuts/apd58d46713f/ios) | T3.9 checks on an iPhone that the Access headers are sent. If they are not, the Shortcut opens the shared page in Safari instead, which needs no token ([§6](#6-getting-a-link-in)) |
| *(from search summaries)* TikTok's oEmbed needs no token and gives the caption, with its hashtags, as `title`, and a picture; TikTok says this kind of embed "will be deprecated soon". YouTube's oEmbed has no description. Meta's oEmbed has needed no token for public Instagram and Facebook posts since mid-2026; the caption is inside the embed's HTML | TikTok's and Meta's developer docs | `caption` asks TikTok, and Meta for Instagram and Facebook. A YouTube video always goes to the agent, which reads its description. Any of these may stop answering; the job then goes to the agent, which reads the caption itself |
| *(from search summaries)* `vm.tiktok.com` and Instagram's share links redirect with plain HTTP redirects. `youtu.be` was not confirmed | Various | Short links are followed by `checkedUrl()`, by hand. One the Worker cannot follow goes to the agent as it is; yt-dlp follows share links |
| Containers are generally available, on Workers Paid only. No page gives their outbound addresses. The Deploy to Cloudflare button still does not provision Containers or Workflows | [Containers](https://developers.cloudflare.com/containers/), [deploy buttons](https://developers.cloudflare.com/workers/platform/deploy-buttons/) | Decision 6: the Container stays out of Phase 3 |

## 3. Conflicts with the build plan

Nothing here reopens one of the build plan's nine decisions. These are facts that have moved, and one way of doing things this plan proposes to change.

- **How the agent gets its jobs.** The build plan has the agent pull from a queue through a pull consumer; the first implementation plan (§7.4) planned a second queue for it. Since then: a pull consumer cannot be declared in the Wrangler file, and its token can edit every queue in the account. The agent also needs a credential for the app regardless, to hand its files to the Worker without holding an R2 key. This plan proposes that the agent asks the app for work with that one credential, and that the job's row is what it waits in ([§5.2](#52-how-it-gets-jobs-and-how-it-signs-in)). Still outbound HTTPS only, no open port, as the build plan requires. **Decision 1**; the owner can keep the queue.
- **"A Workflow uses subtitles … and runs the pipeline"** (video step 5). Already settled in the first implementation plan: no Workflows. The work is stages of the import job, as in Phase 2.
- **"Whisper turbo is beta"** (risks). No longer: the model page carries no beta mark. The risk stands in its general form, and the speech model is a setting in the profiles like every other.
- **TikTok's oEmbed** is still there and needs no token, but TikTok says it "will be deprecated soon". Caption first is a saving, never a requirement: without it, the agent reads the caption.
- **YouTube** gives no description without a key or a download, so "try the caption first" does not apply to it in the Worker; the agent reads it.
- **The iPhone.** Safari still has no Web Share Target, as the build plan expected. Apple does not document a Shortcut's headers; T3.9 checks them, with a fallback that needs none.
- **Email-a-link** needs the household's domain on Cloudflare DNS. The build plan assumed it; decision 3 asks.

## 4. How a video import runs

A video import is an import job like any other: the `import_jobs` table, the import queue, stages, the review screen, and nothing saved until the cook confirms. Its kind is `video`, which the shared schema has carried since Phase 0. What is new is one stage that runs off Cloudflare, on the fetch agent, and a job that waits for it.

### 4.1 Which links are videos

The cook does not choose. One box on Add takes any link, as now. The shared package decides from the address (`videoLink()` in `url.ts`): a link on a known video host (TikTok, Instagram's `reel` and `p` posts, YouTube's `watch`, `shorts` and `youtu.be`, Facebook's `reel`, `watch` and `fb.watch`) is a video; anything else is a page, imported as today. A short link (`vm.tiktok.com`, `youtu.be` and the like) is followed by the Worker through `checkedUrl()`, as every address is, and the video is known by the address it ends at.

Each video has a canonical form, its platform and its own ID (`youtube:dQw4w9WgXcQ`), so the same video reached by a short link, a long one or a Short is one video. The duplicate warning that review shows for a link today uses it, and the Add page and the share page say before importing that the video is already a recipe, or already waiting in the list. The cook can import it again.

### 4.2 Stages

| Stage | Runs | Does | Where |
| --- | --- | --- | --- |
| `caption` | First | Asks the platform for the post's caption and picture without downloading anything, where it gives them without a sign-in (TikTok's oEmbed; see [§2](#2-what-was-checked-and-what-it-changed) for the others). If the caption holds a recipe (`captionHasRecipe()`, below), the job goes straight to `build` | Worker |
| `download` | When the caption does not hold a recipe, or there is none | Hands the job to the fetch agent and waits. The agent fetches the post's text, its subtitles in the language of the video, the audio at a low bitrate, its picture, and six frames spread through the video, and gives them to the Worker | Fetch agent |
| `listen` | When the agent found no subtitles and the caption does not hold a recipe | Transcribes the audio with a speech model | Worker, Workers AI |
| `frames` | When the caption has no ingredient list | Reads the words shown on screen in the frames, as `read` reads a card: copied as written, with doubts | Worker, Workers AI |
| `build` | Always, last of the gathering | Phase 2's `build`, given the caption, the subtitles or transcript, and the on-screen words, each labelled. The caption leads for the title and the ingredients, the transcript for the steps, as the build plan says. Where they disagree, the draft says so as a doubt | Worker, Workers AI |
| `details` | As Phase 2 | Lines the rules cannot read, and organizers | Worker, Workers AI |
| `translate` | Asked for in review | As Phase 2 | Worker, Workers AI |

- **`captionHasRecipe()`** is a rule in the shared package, not a model: at least three lines that the ingredient parser reads with an amount, and something after them that reads as steps (numbered lines, or two or more sentences). A wrong "no" costs a download; a wrong "yes" costs one model call, because `build` fails with `too_thin` on a caption with no recipe in it, and the job then goes on to `download` instead of failing. The rule is tested on invented captions, as the parser is on its corpus.
- **Every stage keeps Phase 2's rule of being safe to run twice.** The agent's part is the same: it may be given a job twice, and what it hands back the second time replaces the first.
- **What was said is not what was written.** A transcript mishears amounts ("a third" and "a 3rd", "fifteen" and "fifty"). Every ingredient line the draft takes from the transcript and not from the caption or the screen gets a doubt saying it was heard, not read, so review marks it "check". The source check of Phase 2 runs against the gathered words, as it does against a card's.
- **The words are kept.** What the draft was built from, labelled by where each part came from, is the import's `sourceText`, shown beside the draft in review as a card's text is. On save it goes with the recipe as decision 4 says.

### 4.3 When it goes wrong

The build plan's list, made exact:

| What happens | The import |
| --- | --- |
| The download is refused, the post is private, or it needs a sign-in the agent does not have | Built from the caption alone, if there is one, and review says the video itself could not be had |
| No caption either, or nothing in the video makes a recipe | Becomes a **bookmark**: a draft with the video's title, its link and its picture and nothing else, which review offers to save as a link. A recipe needs only a title ([feature spec, §2.1](feature-spec.md)), so a bookmark is an ordinary recipe with no ingredients or steps. It is not padded out |
| The agent is not running | The job waits, and the list says "Waiting for the fetch agent", with when the agent was last seen. The cook can press "Go on without the video", and it goes on as for a refused download (decision 5) |
| The agent gives up on one job (yt-dlp fails, a site changes) | The agent says why, in one of a few codes, and the job goes on without the video, as above |
| A model fails | As Phase 2: `ai_unavailable`, `ai_limit`, `ai_answer`, `ai_setup` |

Every fallback ends in review. A video import never fails silently and never fails for want of the video alone: the cook always gets at least the link back.

### 4.4 Waiting for the agent

A job handed to the agent is in a new status, `waiting`, at the stage `download`. The import queue's runner does not claim it; the agent does ([§5.2](#52-how-it-gets-jobs-and-how-it-signs-in)). When the agent hands back what it fetched, the Worker checks that the job is still waiting at that stage and held by the agent, stores what came, moves the job to its next stage and sends the import queue a message for it. A second hand-back for a job that has moved on is answered and dropped, as a second delivery is today.

A handler does not hand a job to the agent itself: it returns `new AwaitAgent(work)`, and the runner sets the status and stores the work, as it does for `NextStage`.

## 5. The fetch agent

### 5.1 What it is

`services/fetch-agent/`, outside the pnpm workspace as its README says: its own runtime, its own tests, and nothing in common with the Worker but the shapes of the requests it makes. One Docker image with yt-dlp, ffmpeg, the JavaScript runtime yt-dlp now needs for YouTube ([§2](#2-what-was-checked-and-what-it-changed)), and the agent itself, a small Python program, because yt-dlp is a Python library and one runtime in the image is simpler than two (decision 7). It runs on the home server with `docker compose`.

It loops: take a job; ask the Worker for its link; run yt-dlp for the post's text, subtitles, picture and low-bitrate mono audio; run ffmpeg for frames; send each file to the Worker; say it is done or why it is not; take the next. Each time it asks for work, it tells the Worker which yt-dlp it runs, and the Worker notes when it asked: that is how the list can say when it was last seen.

### 5.2 How it gets jobs, and how it signs in

**As proposed (decision 1): the agent asks the app.** A job waiting for the agent is a row in `import_jobs` at status `waiting` and stage `download`. Every 30 seconds the agent asks `POST /api/v1/agent/claim`. The Worker hands it the oldest such job that nobody holds, or one whose hold has run out, and marks it held for fifteen minutes, in one statement, as the import runner claims a job today. The answer is the job's ID and link, and nothing else of the household's. A job whose hold runs out three times goes on without the video.

This is not a second job mechanism. It is the same table and the same claim, with the agent standing where the queue consumer stands; the import queue still runs every stage the Worker does. And each claim tells the app that the agent is alive, so "last seen" costs nothing more.

**If the owner keeps the build plan's queue instead**, a second queue gets a pull consumer, made by the deploy script with `wrangler queues consumer http add` as it makes the dead-letter queue, and the agent holds a Cloudflare API token with Queues: Edit on the account, beside its Access credential. The rest of this plan is the same.

**How it signs in.** The agent is a client of the app behind Cloudflare Access, with an Access service token: its own, made for it alone, admitted by a Service Auth policy on the app's Access application. Access passes the Worker a token naming the service token's client ID. A new identity provider in `apps/worker/src/auth/` reads it and looks the client ID up in a Worker secret, `ACCESS_SERVICE_TOKENS`, which says what each client ID is: `agent`, or a member's email address ([§6](#6-getting-a-link-in)). An agent may reach `/api/v1/agent/…` and nothing else; a member's token may reach everything a member may, and not the agent's routes. Client IDs are identifiers of the household's Access set-up, so they are a secret, never in the repository.

The agent's routes are mounted in `createApp()` with their own middleware, not after the member middleware. CLAUDE.md's rule that every route needs a member gains this one exception, written there in the pull request that builds it.

### 5.3 What it holds

- **Its credentials** (5.2), in an env file beside the compose file on the home server, never in the repository.
- **A cookies file** for Instagram, from an account made for this and nothing else, as the build plan decided. Read-only to the container. That account may be flagged; the household's own accounts are never used.
- **Nothing it downloads, for longer than one job.** Files go to the Worker and are deleted from the container as each job ends.

### 5.4 Keeping up with the sites

Sites change and yt-dlp follows them quickly. The agent's own code is pinned to the repository's version. yt-dlp is not: the agent updates it once a day, between jobs, and says each time it asks for work which version it runs, so a failure can be told from an out-of-date downloader. The image is built at home from the repository (`docker compose build`) until Phase 6 publishes one.

### 5.5 Media on the Worker's side

What the agent sends goes to R2 under `import-media/<job id>/`, by the Worker. It is never an asset and never served to the app; the job's `work` names the files. An R2 lifecycle rule deletes everything under `import-media/` after seven days, and removing an import deletes its files at once. The video's picture is the one exception: it becomes the job's cover, as a link import's picture does today (`imports/picture.ts`), and the save gives it to the recipe.

## 6. Getting a link in

Four ways, every one of which ends where pasting a link on Add ends: a link import or a video import, made by a member, in the list.

**Paste it on Add.** As today. The link box takes a video link.

**Android: the share sheet.** The manifest gains a `share_target` that opens `/add/shared` by GET with the shared `title`, `text` and `url`. Android puts a link in `text`, so the page takes the first `http` or `https` address from `url`, then `text`, then `title`. The page says what it is and offers Import; it never imports unasked. It works only once the app is installed from Chrome, and only on Android. Any link can be shared to it, a recipe page as well as a video.

**iPhone: a Shortcut.** One Shortcut, built on the phone by following steps in `docs/operations.md`, appears in the share sheet for links. It sends `POST /api/v1/imports` with `{ kind: "url", url }`, with an Access service token made for that phone, and shows a notification that the link was sent. The token's client ID is mapped in `ACCESS_SERVICE_TOKENS` to the member whose phone it is, so the import is theirs. No Shortcut file goes into the repository: it would carry a token. If T3.9 finds that a Shortcut cannot send the Access headers, the Shortcut instead opens `/add/shared?url=…` in Safari, signed in as usual, and the cook presses Import there. That needs no token and costs one tap.

**Any device: email.** An address on the household's domain (decision 3) is routed by Email Routing to the Worker's `email()` handler. The handler reads the message with `postal-mime`, and takes the first `http` or `https` link in its text. It acts only on a message from a member's address that passed DMARC (Email Routing records the result in the message's headers); anything else is rejected and nothing is imported. The import is made in the sender's name. The handler sends no reply: the import is in the list. A forwarded message, a link in an attachment and a message with no link are each refused with a reason the sender's mail server reports.

Nothing that arrives by these ways is imported without a member behind it: the share page waits for the cook's press, and the Shortcut and the email each carry a member's credential or address.

## 7. Changes to the data model, the shared schema and the API

All additive. Nothing here rebuilds a table.

| Change | Where | Why |
| --- | --- | --- |
| `ImportJobStatus` gains `waiting` | Shared schema | A job handed to the fetch agent. No migration: a job's status is validated in the schema |
| `videoLink()`, `canonicalVideo()` | Shared package, `url.ts` | Whether a link is a video, on which platform, and the video's own ID |
| `captionHasRecipe()` | Shared package | Whether a caption is worth writing up before downloading anything ([§4.2](#42-stages)) |
| `POST /imports` with a link to a video makes a `video` job | API | The request is unchanged; the Worker decides the kind ([§4.1](#41-which-links-are-videos)) |
| `ImportJob.platform` | Shared schema | `tiktok`, `instagram`, `youtube`, `facebook`, for the list's words. Kept in the job's input; no column |
| `AiTask` gains `listen` and `frames` | Shared schema | Transcribing, and reading words on screen. Each profile names a model for each ([§8](#8-screens-testing-cost-and-privacy)) |
| A price per audio minute beside a speech model | `ai/profiles.ts`, `ai/cost.ts` | A speech model is billed by the minute, not by the token, so its cost is worked out from the audio's length |
| `ReadBy` gains `link` | Shared schema | A bookmark: a draft nobody could write a recipe for, kept as a link. Review lists nothing to check for it and the review record counts it apart, as `hand` is |
| `/api/v1/agent/…` routes | API | For the fetch agent alone: claim the next job, send a file of a job's media, say it is done, or say why it gave up. Signed in as the agent, never as a member ([§5.2](#52-how-it-gets-jobs-and-how-it-signs-in)) |
| An identity for a service token | `apps/worker/src/auth/` | A new provider. A service token is mapped to the agent or to a member's phone ([§6](#6-getting-a-link-in)) |
| When the agent last asked for work, and its yt-dlp version | `household` row, one migration | So the list and Manage can say when the agent was last seen |
| `GET /api/v1/agent/status` | API | For members: when the agent was last seen and its yt-dlp version |
| The Worker's `email()` handler | `apps/worker/src/index.ts` | Email-a-link ([§6](#6-getting-a-link-in)) |
| `share_target` in the manifest, and `/add/shared` | Web app | The Android share sheet |
| The agent's hold on a job | Kept in the job's `work`; no column | Fifteen minutes from a claim, so a job an agent dropped is claimed again |
| An R2 lifecycle rule for `import-media/` | Each bucket, made by the deploy script | Media gone within seven days ([§5.5](#55-media-on-the-workers-side)) |

## 8. Screens, testing, cost and privacy

**Screens.** New and changed surfaces go through the design workflow the project uses: a brief, mock screens under `/mock` drawn from fixtures, and the owner's review on a phone.

- **Add.** The link box says it takes a recipe page or a video. No new control.
- **The shared page** (`/add/shared`, new). Opened by the share sheet. Shows the link it was given, what it is ("A TikTok video", "A recipe page"), says if it is already a recipe, and has one button, Import. It never imports unasked: any site can open that address, as any site can open the bookmark's.
- **The list.** New words for a video's stages: "Reading the caption", "Waiting for the fetch agent (last seen …)", "Downloading the video", "Listening to the video", "Reading the words on screen", "Writing it up". And for each way the agent can give up.
- **Review.** The original is the video's picture, a link to open the video, and the words the draft was built from, labelled caption, subtitles or transcript, and on screen. A line at the top says what the draft was written from and, when it was, that the video itself could not be had. Lines that were heard and not read are marked "check". A bookmark says no recipe could be found in the video and offers to save it as a link.
- **Manage.** A line for the fetch agent: when it was last seen, which yt-dlp it runs.

**Testing.** As in Phase 2, tests never reach a model or a site.

- Every Worker stage is tested with a stand-in for `tools.ai` (a transcript, on-screen words, an answer that does not fit) and a stand-in `fetch` for oEmbed.
- The agent's routes are tested through the app, as an agent, with a service token's identity; a member cannot reach them and the agent cannot reach anything else.
- The agent is tested on its own with pytest, with yt-dlp and ffmpeg stood in for. CI runs its tests and builds its image, and never downloads a video.
- The end-to-end run plays the agent with a script that takes the job from the local Worker and hands back invented media, and the scripted model does the rest. A video import goes from Add, and from the shared page, to a saved recipe.
- `captionHasRecipe()`, `videoLink()` and `canonicalVideo()` are rules, and are unit-tested hard on invented captions and on every address form of each platform.
- No real caption, transcript, frame or video goes into the repository. Fixtures are invented.

**Cost.** A video costs what a card costs to write up, plus what is extra: transcribing at 46.63 Neurons an audio minute (Whisper large v3 turbo, about $0.0005 a minute) and reading six frames. An estimate, to be replaced by a measurement as T2.13 replaced Phase 2's: a one-minute video that needs everything is about 300 to 450 Neurons, about $0.004; one whose caption holds the recipe costs what pasted text does, and needs no agent. A video import counts against `AI_DAILY_IMPORTS` and the gateway's spend limit as any AI import does. The gateway works out its cost from tokens, and a speech model reports none, so the gateway will show a transcription as costing nothing; the app's own figure, from the audio's length, is the one to read ([§2](#2-what-was-checked-and-what-it-changed)). A long video is cut: the agent sends at most the first ten minutes of audio (decision 9).

**Privacy.**

- The video's audio and frames go to Workers AI, on Cloudflare, as a card's photos do. Decision 2 of Phase 2 stands: no model outside Cloudflare.
- The links the household imports are seen by the fetch agent, which runs at home, and by the platforms: TikTok and Meta are asked for a caption from Cloudflare's network, and every platform sees the home address ask for a download.
- The Instagram cookies file is a sign-in to an account. It lives on the home server only.
- Media is deleted within seven days. Only the words and the picture stay with the recipe.
- Downloading from these platforms may conflict with their terms of service, as the build plan says. The design keeps it to what a household needs: one link at a time, asked for by a person, derived text and a picture kept, media gone within a week.

## 9. Decisions for the owner

Each has a default. Saying nothing accepts the defaults.

| # | Decision | Default |
| --- | --- | --- |
| 1 | **How the fetch agent gets its jobs.** The build plan's queue pull consumer needs a Cloudflare API token on the home server that can edit every queue in the account, and cannot be declared in the Wrangler file ([§2](#2-what-was-checked-and-what-it-changed)). The alternative asks the app, with the one Access credential the agent needs anyway | The agent asks the app ([§5.2](#52-how-it-gets-jobs-and-how-it-signs-in)) |
| 2 | **How the agent and an iPhone sign in** | An Access service token each, admitted by a Service Auth policy, mapped by client ID in the Worker secret `ACCESS_SERVICE_TOKENS`. One token per phone, a year's lifetime, with Access's warning before it runs out |
| 3 | **Email-a-link: is the household's domain on Cloudflare DNS, and which address?** Email Routing needs it | If it is: an address the owner chooses, such as a `recipes` address, on production only. Only members' own addresses are listed, and only mail that passed DMARC is acted on. If it is not: email-a-link is left out of Phase 3 and the gate |
| 4 | **Where the words a draft was built from go on save.** A transcript is often longer than a note's 4,000 characters | Shown in review beside the draft, and saved with the recipe as a text attachment, "From the video.txt", which the cook can delete. The video's link is the recipe's source |
| 5 | **When the agent is not running** | The job waits, saying so and when the agent was last seen. The cook can press "Go on without the video" on its row, which builds from the caption or keeps a bookmark. Nothing goes on by itself |
| 6 | **The Cloudflare Container as a second home for the downloader.** Datacenter addresses are what video sites block, and the Deploy button does not provision Containers | Not in Phase 3. The image is written so that it could run in one later |
| 7 | **The agent's language and how it is kept up to date** | Python, since yt-dlp is a Python library. yt-dlp from PyPI, updated by the agent once a day; ffmpeg from Debian; Deno for YouTube. The image is built at home with `docker compose`; none is published until Phase 6 |
| 8 | **How the gate is counted.** "TikTok, Reels and YouTube links each produce a reviewable draft" | Five links from each of TikTok, Instagram Reels and YouTube (Shorts and full videos), at least two of each whose recipe is not in the caption. Each must reach review as a draft the owner can save with the fixes they would make to a card, or, for a video that has no recipe, as a bookmark. And one link sent by each way in: the Android share sheet, the iPhone Shortcut, and email if decision 3 keeps it. On production, by the people who will use it. Every workaround becomes an issue, as at Phase 2's gate |
| 9 | **Long videos** | The first ten minutes of audio are transcribed, and review says when a video ran longer. Six frames, spread through the video |
| 10 | **Facebook** | Handled like the others, but not part of the gate: its sign-in route in yt-dlp was removed, and the household's links are mostly elsewhere |
| 11 | **A staging agent** | One agent runs at home against production. A second container of the same image, with staging's token, is started when a change is tried on staging, and stopped after |

Things only the owner can do: the Access service tokens and their policy (T3.1); the account for Instagram's cookies, and running the agent at home (T3.4); the share sheet on an Android phone (T3.8); the Shortcut on an iPhone (T3.9); Email Routing (T3.10); the reviews of the new screens; and the gate run.

## 10. Task list

Each task is one pull request with its ID in the title. Hours are estimates and sum to about 38, inside the roadmap's 25 to 40. "Needs you" marks a step in a dashboard, on the home server, a decision, or a review on a phone. T3.1 to T3.3 need no agent and already bring TikTok videos whose caption holds the recipe into review; the agent comes next, then the ways in.

| ID | Task | Acceptance checks | Hours |
| --- | --- | --- | --- |
| T3.1 | **Service tokens and the facts left open** (needs you, for Access). The service-token identity provider; `ACCESS_SERVICE_TOKENS`; the agent's middleware and a first route; `docs/operations.md` gains the tokens and their policy. From the deployed Worker on staging, the rows of [§2](#2-what-was-checked-and-what-it-changed) marked "from search summaries" that the Worker depends on (oEmbed for TikTok, Instagram and Facebook; short links) | A request with the agent's token reaches the agent's route and no member route; one with a phone's token acts as that member and cannot reach the agent's routes; an unknown client ID is refused, and does not fall through to another provider; the open rows are confirmed or corrected in this plan | 3 |
| T3.2 | **Video links become video jobs.** `videoLink()` and `canonicalVideo()`; short links followed; the `video` kind; the duplicate warning by video; the `waiting` status, `AwaitAgent` in the runner, the agent's claim with its hold; the list's words for a waiting job; "Go on without the video" | Every address form of each platform is recognised and canonical, and a recipe page is not; a job handed to the agent is claimed once, and again only when its hold has run out; a hand-back for a job that has moved on changes nothing; Phase 1 and 2 imports behave as before | 4 |
| T3.3 | **Caption first, and bookmarks.** The `caption` stage; `captionHasRecipe()`; `build` from a caption; `ReadBy` `link` and the bookmark draft | With stand-ins: a caption with a recipe lands in review with no agent and no download; a caption without one goes to the agent; a video with nothing becomes a bookmark that saves as a recipe with a title, a link and a picture; `captionHasRecipe()` passes its corpus. On staging, with a real model: three TikTok links whose captions hold the recipe land in review | 3 |
| T3.4 | **The fetch agent** (needs you, to run it at home and make the Instagram account). `services/fetch-agent/`: the image, the claim loop, yt-dlp and ffmpeg, files sent to the Worker, done or why not, the daily update, the cookies file; its tests in CI | Its tests pass in CI and its image builds there, with nothing downloaded; at home it takes a job from staging and hands back audio, subtitles, the caption, the picture and frames for a TikTok, a Reel and a YouTube Short; stopped, the list says it was last seen when it stopped | 6 |
| T3.5 | **The Worker's side of the hand-back.** The agent's file, done and gave-up routes; files streamed to R2 under `import-media/` with size caps and their type sniffed; the lifecycle rule made by the deploy script; files deleted with the import; the picture kept as the cover | A file too large, of the wrong type or for a job not held by the agent is refused; a gave-up job goes on from its caption or becomes a bookmark; removing an import deletes its media; both buckets have the rule after a deploy | 3 |
| T3.6 | **Listening and reading the screen.** `listen` and `frames` tasks and a speech model in every profile, with its price by the minute; subtitles turned into text; `build` from labelled sources; lines heard and not read marked; the ten-minute cut | With stand-ins: subtitles are used and the audio is not sent; a transcript and on-screen words become one draft, with the caption leading for ingredients; a line only heard is marked "check"; where the caption and the transcript disagree there is a doubt; the cost of a transcription is counted from its length. On staging, with real models: two videos of each platform whose recipe is only spoken or on screen land in review | 5 |
| T3.7 | **Review and the list for a video** (needs you, for the design). Brief and mock for the original beside a video's draft, the bookmark, the waiting row, and the agent's line in Manage; then connected | The owner has gone through the mock on a phone: a video read from its caption, one read from its transcript, one that could not be had, a bookmark, a job waiting for an agent that is off | 3 |
| T3.8 | **Android share target** (needs you, on an Android phone). The manifest's `share_target`; `/add/shared` | A TikTok, a Reel, a YouTube video and a recipe page, each shared from its own app on Android, open the shared page with the right link, and Import makes the import; opening the page from another site's link imports nothing until pressed | 2 |
| T3.9 | **iPhone Shortcut** (needs you, on an iPhone). The steps in `docs/operations.md`; a token for the phone | A link shared from TikTok, Instagram and YouTube on the iPhone appears in the list as that member's import; or, if the headers are not sent, the fallback through Safari works and the plan says so | 1 |
| T3.10 | **Email a link** (needs you, for Email Routing; dropped if decision 3 drops it). The `email()` handler | Tested by posting messages to it: a member's message with a link makes the import in their name; a stranger's, one that failed DMARC, one with no link and a forwarded one are each refused with a reason, and import nothing. On production: a link mailed from a member's phone appears in the list | 3 |
| T3.11 | **End-to-end and accessibility.** A scripted agent in the end-to-end run; the shared page, the waiting row and video review in the accessibility check | The run takes a video link from Add and one from the shared page to saved recipes, with the scripted agent and model; no serious or critical accessibility finding on the new and changed screens in either theme | 2 |
| T3.12 | **What a video costs, measured** | The cost of a video import, read from its calls, for a caption-only video and for one that needed everything, replaces the estimate in [§8](#8-screens-testing-cost-and-privacy) | 1 |
| T3.13 | **Gate run** (needs you) | As decision 8 counts it | 2 plus fixes |

**As built.** Nothing yet.
