# Maverick Recipeflare — Implementation Plan (Phase 3: social-media video import)

2 Dec 2026. Companion to the [build plan](build-plan.md), which stays the source of truth for scope, architecture, roadmap and decisions except where this plan records the owner amending one; to the [implementation plan for Phases 0 and 1](implementation-plan.md), whose import jobs, auth and rules this builds on; and to the [Phase 2 plan](phase-2-plan.md), whose staged imports, model runner and rules for every AI step carry over unchanged. This document turns Phase 3 into buildable work.

**Status.** On 2 Dec 2026, with Phase 2 complete, the owner said to go on to Phase 3. The same day, on the first draft, the owner decided that **nothing may depend on something installed at home**: the downloader runs on Cloudflare, in a Container ([decision 1](#9-decisions-for-the-owner)), which amends the build plan's "Downloader host" decision. **The owner approved this plan on 2 Dec 2026**, with the defaults of [section 9](#9-decisions-for-the-owner) standing. Work starts with T3.1, which measures what the Container is given before the rest is built on it. Nothing of Phase 3 is built yet.

## Contents

- [1. What Phase 3 is](#1-what-phase-3-is)
- [2. What was checked, and what it changed](#2-what-was-checked-and-what-it-changed)
- [3. Conflicts with the build plan](#3-conflicts-with-the-build-plan)
- [4. How a video import runs](#4-how-a-video-import-runs)
- [5. The fetcher](#5-the-fetcher)
- [6. Getting a link in](#6-getting-a-link-in)
- [7. Changes to the data model, the shared schema and the API](#7-changes-to-the-data-model-the-shared-schema-and-the-api)
- [8. Screens, testing, cost and privacy](#8-screens-testing-cost-and-privacy)
- [9. Decisions for the owner](#9-decisions-for-the-owner)
- [10. Task list](#10-task-list)

## 1. What Phase 3 is

From the build plan's scope, its section on social-media video import, and its roadmap, as amended by decision 1:

| Feature | What it means here |
| --- | --- |
| Video import | A link to a TikTok, an Instagram Reel or post, a YouTube video or Short, or a Facebook video becomes a draft in review, as a link to a recipe page does today. The draft is written from the post's caption, the video's subtitles or what is said in it, the words shown on screen, and the pictures of a post that has pictures instead of a video |
| Caption first | A post whose caption holds the whole recipe is written up from the caption alone. Nothing is downloaded |
| The fetcher | yt-dlp and ffmpeg in a Cloudflare Container, which the Worker starts when an import needs it and which sleeps when it is idle. Nothing runs at home, and nothing has to be kept running |
| Share to the app | Android: the installed app appears in the share sheet. iPhone: a Shortcut in the share sheet sends the link. Any device: email the link to a recipes address. And, as today, paste it on Add |
| Nothing invented | Phase 2's rules hold for every word. A video with no recipe in it is kept as a link, with its picture, and not padded into a recipe |

**Gate (from the roadmap):** TikTok, Reels and YouTube links each produce a reviewable draft. [Decision 8](#9-decisions-for-the-owner) proposes how that is counted, and decision 2 what happens to it if a platform refuses the Container.

**Out of Phase 3**, so that gate testing does not log them: a downloader at home or on any server of the household's (decision 1); bulk import of many links (Phase 5); a Container for other households' installs, which the Deploy button cannot make (Phase 6); timers in cook mode; importing while offline; a native share extension (after Phase 6).

## 2. What was checked, and what it changed

Read on 2 Dec 2026. The Cloudflare pages and yt-dlp's own README, changelog and wiki were read directly. The network this plan was written on could not reach Chrome's, WebKit's, TikTok's or Meta's pages, or the platforms themselves: rows that rest on those are marked *(from search summaries)*, and T3.1 checks them again from the deployed Worker and on real phones before anything depends on them.

### 2.1 How others do it

The owner pointed to "Mealie-AI", a separate Docker container that runs beside Mealie and imports social-media videos reasonably reliably. This plan takes it to be **social-to-mealie**, the best known such container (GPL-3.0, 374 stars, last changed 3 Nov 2026); **pick-a-recipe** (60 stars) does the same with more parts. Their source was read for how they work. None of it is copied: this project's licensing rules say build fresh, and its prompts are its own.

| What they do | social-to-mealie | pick-a-recipe | What this plan takes |
| --- | --- | --- | --- |
| Where it runs | One container, wherever its owner hosts it | The same | The same image idea, in a Cloudflare Container |
| Getting the post | yt-dlp for the metadata (title, description, picture), then the audio alone | yt-dlp for the video | Metadata first, then the audio; the video only when frames are wanted ([§4.2](#42-stages)) |
| A post with pictures, not a video | gallery-dl, whose pictures go to the vision model | — | gallery-dl in the image for Instagram picture posts (decision 11) |
| Keeping up | yt-dlp from PyPI, with its `curl-cffi` extra, upgraded when the container starts if over a day old | yt-dlp pinned in the image | Upgraded at start, from PyPI, with the extra (decisions 3 and 12) |
| Sign-ins | An optional cookies file | The same | An optional Instagram cookies secret, from the dedicated account the build plan decided (decision 4) |
| Speech | Whisper through an API, or a local model | faster-whisper in the container | Whisper large v3 turbo on Workers AI |
| Words on screen | None | Frames read by a vision model | Six frames read by the vision model already in the profiles |
| Writing it up | One model call: description, transcript and pictures in, a schema.org recipe out, posted to Mealie without review | One call | Phase 2's `build`: copy as written, checked against the source, and reviewed before anything is saved |
| Getting a link in | A PWA share target, and an iOS Shortcut | A share target | The same two, and email |

**Where they run decides much of how reliably they download.** Video sites are known to refuse datacenter addresses (see the yt-dlp row below). Both tools are usually run on a home connection. If the owner's own copy runs on a rented server, it is evidence that a datacenter address works for the household's links, and T3.1 measures the Container's address directly either way.

### 2.2 Facts

| Fact | Source | Effect on this plan |
| --- | --- | --- |
| Cloudflare Containers have been generally available since 13 Apr 2026, on **Workers Paid only**. A container is declared in the Wrangler file (`containers`) beside a Durable Object class that starts it and passes requests to it. **The `@cloudflare/containers` helper package and the `default` scheduling policy (where the Wrangler file sets the image, instance type and instance count) are deprecated.** Their replacement, the `durable_object` policy, has been in public beta since 30 Sep 2026: the class starts the container itself (`ctx.container.start()`), sends it requests (`getTcpPort(port).fetch()`) and lets it sleep when idle (`setInactivityTimeout()`, at most 6 hours). A policy is fixed when the container is first made and cannot be changed | [Wrangler configuration](https://developers.cloudflare.com/containers/configuration/wrangler/), [scheduling policy](https://developers.cloudflare.com/containers/configuration/scheduling-policy/), [migrating to the Durable Object API](https://developers.cloudflare.com/containers/guides/migrate-to-durable-object-container-api/), [changelog](https://developers.cloudflare.com/changelog/product/containers/) | The fetcher is built on the `durable_object` policy and the Durable Object API from the start, beta though it is, so that it is not born on what is going away and cannot be moved later. T3.1 is where that is tried |
| Instance types run from `lite` (1/16 vCPU, 256 MiB, 2 GB disk) and `basic` (1/4 vCPU, 1 GiB, 4 GB) up to four vCPUs. A cold start is "often in the 1-3 second range". **Disk is not kept between starts.** An instance has no fixed time limit but can be stopped by a host restart. One instance takes requests side by side | [Limits](https://developers.cloudflare.com/containers/platform/limits/), [FAQ](https://developers.cloudflare.com/containers/faq/) | `basic`, to be confirmed in T3.1. Since disk starts fresh, upgrading yt-dlp at start costs every cold start a few seconds; T3.1 measures it (decision 12). A stopped instance mid-fetch is a stage that failed, and is retried |
| **Internet access is off by default** under the Durable Object API (`enableInternet`). The addresses a container's requests come from are **not documented** | [Outbound traffic](https://developers.cloudflare.com/containers/configuration/outbound-traffic/) | The fetcher is started with internet access. Whether platforms refuse those addresses can only be measured: T3.1 |
| A Worker secret can be passed to the container when it starts (`start({ env })`), up to 16,000 bytes a variable | [Environment variables and secrets](https://developers.cloudflare.com/containers/examples/env-vars-and-secrets/) | The Instagram cookies, if added, travel this way. One account's cookies file fits |
| Wrangler builds an image from a Dockerfile with Docker, at deploy, and pushes it to Cloudflare's own registry. The Worker goes live first and the image follows: a deploy "is not transactional", and the first takes several minutes. `--containers-rollout=none` deploys the Worker alone. What `--dry-run` does with a container is not stated, nor which token permission a deploy needs (a "Containers" permission exists). Locally, `dev.enable_containers: false` runs without Docker as long as no code asks a container | [Deploy](https://developers.cloudflare.com/containers/guides/deploy/), [image management](https://developers.cloudflare.com/containers/guides/image-management/), [local development](https://developers.cloudflare.com/containers/guides/local-dev/), [API token permissions](https://developers.cloudflare.com/fundamentals/api/reference/permissions/) | CI's runners have Docker. T3.1 finds out what the dry run and the deploy token need, and the owner adds the permission if one is missing. `pnpm dev` and the end-to-end run turn containers off and use the scripted fetcher, so neither needs Docker. A new Worker that briefly runs beside an old image is harmless: the fetcher's answer is checked against the shared schema, and one that does not fit is a failed stage |
| A Wrangler environment deployed with `--env staging` can have its own image and instances; no page shows `env.staging.containers` written out | [Deploy](https://developers.cloudflare.com/containers/guides/deploy/), [Wrangler configuration](https://developers.cloudflare.com/workers/wrangler/configuration/) | Staging gets its own container, declared as the other bindings are. T3.1 confirms it |
| On Workers Paid, each month includes 25 GiB-hours of memory, 375 vCPU-minutes and 200 GB-hours of disk, and 1 TB of egress in North America and Europe; beyond, $0.0000025 a GiB-second, $0.000020 a vCPU-second, $0.00000007 a GB-second. Memory and disk are billed for what the instance type provides, for every 10 ms it is running; CPU for what it uses | [Pricing](https://developers.cloudflare.com/containers/platform/pricing/) | A one-minute fetch on `basic` uses about 1/1,500 of a month's included memory and CPU, as the build plan estimated. An idle instance is billed until it sleeps, so it is told to sleep after two minutes |
| The Deploy to Cloudflare button provisions D1, R2, KV, Durable Objects, Workers AI and Queues, but **not Containers or Workflows** | [Deploy buttons](https://developers.cloudflare.com/workers/platform/deploy-buttons/) | The fetcher is optional in the code; another household's install reads videos from their captions ([§3](#3-conflicts-with-the-build-plan)) |
| A queue has exactly one consumer, of one type. A pull consumer cannot be declared in the Wrangler file, and its token holds Queues: Edit for the whole account | [Pull consumers](https://developers.cloudflare.com/queues/configuration/pull-consumers/), [how Queues works](https://developers.cloudflare.com/queues/reference/how-queues-works/) | Moot: with the fetcher on Cloudflare, the Worker calls it directly from an import stage. There is no second queue and no agent to sign in |
| An Access service token is sent as `CF-Access-Client-Id` and `CF-Access-Client-Secret`, admitted only by a policy whose action is **Service Auth**. The token Access passes to the Worker for it has `common_name` (the client ID) and **no `email`**. Its lifetime is chosen when it is made | [Service tokens](https://developers.cloudflare.com/cloudflare-one/access-controls/service-credentials/service-tokens/), [application token](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/application-token/) | The iPhone Shortcut signs in this way. The 403 the Phase 0 plan gives a service token "until Phase 3 gives service tokens their own provider" is lifted by a new provider ([§6](#6-getting-a-link-in)) |
| R2 lifecycle rules delete objects under a prefix after a number of days, set in the dashboard or with `wrangler r2 bucket lifecycle add`; no page shows the Wrangler file holding them. Objects go within about a day of expiring | [Object lifecycles](https://developers.cloudflare.com/r2/buckets/object-lifecycles/), [Wrangler R2 commands](https://developers.cloudflare.com/workers/wrangler/commands/r2/) | The deploy script makes sure each bucket has the rule for `import-media/`, as it makes sure the dead-letter queue exists |
| Email Routing hands a message to a Worker's `email()` handler: envelope `from` and `to`, the headers, the raw message as a stream, `rawSize`; at most 25 MiB. A reply is allowed once, only for a message that passed DMARC. The domain **must use Cloudflare DNS**. The route to the Worker is made in the dashboard. Locally, a message is posted to `/cdn-cgi/local/email`. `postal-mime` is the parser the docs use | [Runtime API](https://developers.cloudflare.com/email-routing/email-workers/runtime-api/), [routing](https://developers.cloudflare.com/email-service/get-started/route-emails/), [limits](https://developers.cloudflare.com/email-service/platform/limits/), [local development](https://developers.cloudflare.com/email-service/observability/local-development/routing/) | Email-a-link is possible only if the household's domain is on Cloudflare DNS (decision 6) |
| `@cf/openai/whisper-large-v3-turbo` is listed, not deprecated, and **no longer beta**. It takes the audio as base64 and answers with the text, timed segments and the language it heard. $0.0005 an audio minute, **46.63 Neurons**. No limit on length is stated; the docs suggest cutting long audio up. The only example is an MP3. `whisper-tiny-en` was retired on 20 Nov 2026; Deepgram Nova-3 is ten times the price | [Whisper large v3 turbo](https://developers.cloudflare.com/workers-ai/models/whisper-large-v3-turbo/), [pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/), [deprecations](https://developers.cloudflare.com/changelog/post/2026-11-05-planned-model-deprecations/) | Turbo is the speech model in every profile. The fetcher makes mono MP3 at a low bitrate, in pieces of ten minutes, and each piece is one call; at most an hour of it is transcribed (decision 9). The build plan's 47 Neurons a minute stands |
| Speech recognition: 720 requests a minute | [Workers AI limits](https://developers.cloudflare.com/workers-ai/platform/limits/) | Far above a household's use |
| AI Gateway works out a call's cost from its tokens. A speech model reports none | [Gateway costs](https://developers.cloudflare.com/ai-gateway/observability/costs/) | The gateway will show a transcription as costing nothing. `ai/cost.ts` works it out from the audio's length and a price per minute |
| Gemma 4 26B and Qwen 3.8 27B are still listed and take pictures. Their request schema allows several pictures in one message; no page says that more than one works, or gives a limit | The two model pages and their input schemas | The `frames` stage tries the frames in one message and falls back to one call a frame; T3.5 finds out on staging which works |
| yt-dlp is at 2026.11.23. For YouTube it needs `yt-dlp-ejs` and a JavaScript runtime, Deno by default (2.3 or later). YouTube is "gradually enforcing" PO tokens, which yt-dlp cannot make. Instagram often needs a cookies file; Facebook's sign-in was removed and cookies are its only route. *(From search summaries:)* "Sign in to confirm you're not a bot" is driven by the address's reputation, and cloud addresses get it most | yt-dlp's [README](https://github.com/yt-dlp/yt-dlp/blob/master/README.md), [changelog](https://github.com/yt-dlp/yt-dlp/blob/master/Changelog.md), wiki; yt-dlp issue reports | The image holds yt-dlp, `yt-dlp-ejs`, Deno and ffmpeg. **Whether YouTube and Instagram answer the Container is the largest unknown of the phase**, and T3.1 measures it before anything else is built on it |
| yt-dlp is under the Unlicense, but its PyInstaller builds include GPLv3 code; installed from PyPI it is the Unlicense alone. FFmpeg is LGPL 2.1 or later, GPL 2 or later when built with GPL parts. gallery-dl is GPL 2 | yt-dlp's LICENSE and README; FFmpeg's LICENSE.md | yt-dlp is installed from PyPI; ffmpeg and gallery-dl are Debian's packages, separate programs in the image, as the build plan's licensing section has it. Not legal advice |
| *(From search summaries)* Web Share Target works in Chrome on Android, and only for an installed app. Android does not fill the shared `url`: a link arrives in `text`, now and then in `title`. Safari's bug for it (194593) is still open. Firefox for Android has not shipped it | Chrome's [Web Share Target](https://developer.chrome.com/docs/capabilities/web-apis/web-share-target) article; WebKit and Mozilla bug trackers | The shared page looks for a link in `url`, `text` and `title`, in that order. The iPhone needs the Shortcut, as the build plan says |
| *(From search summaries)* A Shortcut's "Get Contents of URL" can POST JSON. Apple's page does not mention its headers field, though people use it, and social-to-mealie ships a Shortcut | [Apple's guide](https://support.apple.com/guide/shortcuts/apd58d46713f/ios) | T3.8 checks on an iPhone that the Access headers are sent. If they are not, the Shortcut opens the shared page in Safari instead, which needs no token ([§6](#6-getting-a-link-in)) |
| *(From search summaries)* TikTok's oEmbed needs no token and gives the caption, with its hashtags, as `title`, and a picture; TikTok says this kind of embed "will be deprecated soon". YouTube's oEmbed has no description. Meta's oEmbed has needed no token for public Instagram and Facebook posts since mid-2026; the caption is inside the embed's HTML | TikTok's and Meta's developer docs | `caption` asks TikTok, and Meta for Instagram and Facebook. A YouTube video always goes to the fetcher, which reads its description. If an oEmbed stops answering, the fetcher reads the caption itself |
| *(From search summaries)* `vm.tiktok.com` and Instagram's share links redirect with plain HTTP redirects. `youtu.be` was not confirmed | Various | Short links are followed by `checkedUrl()`, by hand. One the Worker cannot follow goes to the fetcher as it is; yt-dlp follows share links |

## 3. Conflicts with the build plan

- **Where the downloader runs.** The build plan decided "Home server agent, Container as fallback", for the home connection's address. **The owner amended this on 2 Dec 2026: nothing may depend on something installed at home, and the downloader is a Cloudflare Container.** What that costs is the risk the build plan named: video sites refuse datacenter addresses more often. The plan answers it three ways: caption first, so many posts never need a download; every refused download still ends in review with the caption or a bookmark; and T3.1 measures the refusal rate per platform before the rest is built, so the owner can weigh it (decision 2). The build plan's text is not edited; this plan and the first implementation plan's "Decisions since the build plan" record the change.
- **The fetch agent, its queue and its "agent offline" state** go with it. The Worker calls the Container from an import stage and waits for its answer, so there is no second queue, no pull consumer, no credential at home, and nothing that can be "not running": Cloudflare starts the Container when it is asked.
- **"A Workflow uses subtitles … and runs the pipeline"** (video step 5). Already settled in the first implementation plan: no Workflows. The work is stages of the import job, as in Phase 2.
- **"Whisper turbo is beta"** (risks). No longer: the model page carries no beta mark. The speech model is a setting in the profiles like every other.
- **TikTok's oEmbed** is still there and needs no token, but TikTok says it "will be deprecated soon". Caption first is a saving, never a requirement.
- **YouTube** gives no description without a key or yt-dlp, so its caption is always read by the fetcher.
- **The iPhone.** Safari still has no Web Share Target, as the build plan expected. Apple does not document a Shortcut's headers; T3.8 checks them, with a fallback that needs none.
- **Email-a-link** needs the household's domain on Cloudflare DNS. The build plan assumed it; decision 6 asks.
- **Other households.** The build plan gave other installs the home agent as an option and caption-only video import without it. The Deploy button still does not make Containers, so the code treats the fetcher as optional, as it treats the Images binding: without it, a video is read from its caption or kept as a bookmark. Making the Container part of an install is Phase 6's.

## 4. How a video import runs

A video import is an import job like any other: the `import_jobs` table, the import queue, stages, the review screen, and nothing saved until the cook confirms. Its kind is `video`, which the shared schema has carried since Phase 0. What is new is a stage that asks the fetcher, and the stages that read what it brings.

### 4.1 Which links are videos

The cook does not choose. One box on Add takes any link, as now. The shared package decides from the address (`videoLink()` in `url.ts`): a link on a known video host (TikTok; Instagram's `reel` and `p` posts; YouTube's `watch`, `shorts` and `youtu.be`; Facebook's `reel`, `watch` and `fb.watch`) is a video; anything else is a page, imported as today. A short link (`vm.tiktok.com`, `youtu.be` and the like) is followed by the Worker through `checkedUrl()`, as every address is, and the video is known by the address it ends at.

Each video has a canonical form, its platform and its own ID (`youtube:dQw4w9WgXcQ`), so the same video reached by a short link, a long one or a Short is one video. The duplicate warning that review shows for a link today uses it, and the Add page and the shared page say before importing that the video is already a recipe, or already in the list. The cook can import it again.

### 4.2 Stages

| Stage | Runs | Does | Where |
| --- | --- | --- | --- |
| `caption` | First | Asks the platform for the post's caption and picture without downloading anything, where it gives them without a sign-in (TikTok's oEmbed, Meta's for Instagram and Facebook). If the caption holds a recipe (`captionHasRecipe()`, below), the job goes straight to `build` | Worker |
| `download` | When the caption does not hold a recipe, or none could be had | Asks the fetcher for the post: its metadata (title, caption, picture, length, the subtitles it has), then the subtitles in the video's language if there are any, the audio as low-bitrate mono MP3, and six frames spread through the video. For a post of pictures, the pictures. The Worker streams each file into R2 as it comes | Worker and the fetcher |
| `listen` | When there were no subtitles and the caption does not hold a recipe | Transcribes the audio with the speech model, one ten-minute piece a call, up to an hour (decision 9). Each piece is kept in `work` as it is done, so a retry goes on from the piece that failed | Worker, Workers AI |
| `frames` | When the caption has no ingredient list | Reads the words shown on screen in the frames, or in a post's pictures, as `read` reads a card: copied as written, with doubts | Worker, Workers AI |
| `build` | Always, last of the gathering | Phase 2's `build`, given the caption, the subtitles or transcript, and the on-screen words, each labelled. The caption leads for the title and the ingredients, the transcript for the steps, as the build plan says. Where they disagree, the draft says so as a doubt | Worker, Workers AI |
| `details` | As Phase 2 | Lines the rules cannot read, and organizers | Worker, Workers AI |
| `translate` | Asked for in review | As Phase 2 | Worker, Workers AI |

- **`captionHasRecipe()`** is a rule in the shared package, not a model: at least three lines that the ingredient parser reads with an amount, and something after them that reads as steps (numbered lines, or two or more sentences). A wrong "no" costs a download; a wrong "yes" costs one model call, because `build` fails with `too_thin` on a caption with no recipe in it, and the job then goes on to `download` instead of failing. The rule is tested on invented captions, as the parser is on its corpus.
- **`download` is safe to run twice**, like every stage: a second run replaces the files of the first, under the same names.
- **It is one stage, waited for.** A short video takes seconds to fetch. The stage gives up after five minutes, well inside the queue consumer's fifteen, and a stage that gives up is retried like a site that is down. The batch's other jobs do not wait for it: they run side by side, as since Phase 2.
- **What was said is not what was written.** A transcript mishears amounts ("a third" and "a 3rd", "fifteen" and "fifty"). Every ingredient line the draft takes from the transcript and not from the caption or the screen gets a doubt saying it was heard, not read, so review marks it "check". The source check of Phase 2 runs against the gathered words, as it does against a card's.
- **The words are kept.** What the draft was built from, labelled by where each part came from, is the import's `sourceText`, shown beside the draft in review as a card's text is. On save it goes with the recipe as decision 7 says.

### 4.3 When it goes wrong

The build plan's list, made exact:

| What happens | The import |
| --- | --- |
| The platform refuses the fetcher ("sign in to confirm you're not a bot", a private post, a sign-in the fetcher does not have) | Built from the caption alone, if there is one, and review says the video itself could not be had. Nothing tries again from another address: a refusal is final for that try, as it is for a recipe page |
| No caption either, or nothing in the video makes a recipe | Becomes a **bookmark**: a draft with the video's title, its link and its picture and nothing else, which review offers to save as a link. A recipe needs only a title ([feature spec, §2.1](feature-spec.md)), so a bookmark is an ordinary recipe with no ingredients or steps. It is not padded out |
| yt-dlp fails in a way that is not a refusal (a site has changed and yt-dlp has not caught up) | Retried like a site that is down; on the last try, as for a refusal. The import's calls say which yt-dlp version ran |
| This install has no fetcher (another household's, without a Container) | As for a refusal, without asking |
| A model fails | As Phase 2: `ai_unavailable`, `ai_limit`, `ai_answer`, `ai_setup` |

Every fallback ends in review. A video import never fails for want of the video alone: the cook always gets at least the link back.

## 5. The fetcher

### 5.1 What it is

`services/fetcher/`, which replaces the `fetch-agent` placeholder: one Docker image and the small program inside it. The image holds yt-dlp (from PyPI, with `yt-dlp-ejs` and the `curl-cffi` extra), Deno for YouTube, ffmpeg and gallery-dl (Debian's packages), and the program: a small HTTP server in TypeScript, in the pnpm workspace, that answers the Worker (decision 10). It runs yt-dlp, ffmpeg and gallery-dl as separate programs, each given its arguments as a list and never through a shell, and the link after `--`, so no address can be read as an option. Its answers are shapes from `@recipeflare/schema`, checked by the Worker like any other answer.

It does one thing for one job at a time per request: given a link and what is wanted, it fetches, writes the files to its own disk, answers with what it found and the names of the files, serves each file once to the Worker, and deletes them. It keeps nothing between requests. It signs in to nothing except with the Instagram cookies, when there are any.

### 5.2 How the Worker reaches it

As Cloudflare's Containers are reached today: a `containers` entry in `wrangler.jsonc`, in both configurations, on the `durable_object` scheduling policy, and a small Durable Object class in the Worker that starts the Container with internet access and the cookies secret, waits until it answers, passes it the request, and lets it sleep after two minutes idle ([§2.2](#22-facts)). There is one instance; it takes the jobs of a batch side by side. Only the import runner asks it, through a tool handed to the handler as `tools.fetcher`, as `tools.ai` and `fetch` are handed today: a handler never touches the binding, tests hand it a stand-in, and the end-to-end run uses a scripted one. The binding is optional in the code, as `env.IMAGES` is ([§3](#3-conflicts-with-the-build-plan)).

Nothing outside the Worker can reach the fetcher: it has no public address. There is no credential for it to hold or to leak.

### 5.3 What it holds

- **No secrets but one.** The Instagram cookies, when the owner adds them (decision 4), are a Worker secret, handed to the Container as it starts, never written into the image or the repository.
- **Nothing it downloads, for longer than one request.**

### 5.4 Keeping up with the sites

Sites change and yt-dlp follows them quickly. The image pins a version of yt-dlp that the tests ran with; when the Container starts, it upgrades yt-dlp from PyPI if a newer release is out, and goes on with the pinned one if that fails (decision 12). A Container's disk starts fresh each time, so this happens at every cold start; if T3.1 finds it slows a fetch too much, the image is rebuilt on a schedule instead. It reports which version ran with every answer, and the import's record keeps it, so a failure can be told from an out-of-date downloader. Every merge to `main` rebuilds the image for staging, and a production deploy for production, as the Worker is built today.

### 5.5 Media on the Worker's side

What the fetcher hands over goes to R2 under `import-media/<job id>/`, streamed by the Worker. It is never an asset and never served to the app; the job's `work` names the files. An R2 lifecycle rule deletes everything under `import-media/` after seven days, and removing an import deletes its files at once. The video's picture is the one exception: it becomes the job's cover, as a link import's picture does today (`imports/picture.ts`), and the save gives it to the recipe.

## 6. Getting a link in

Four ways, every one of which ends where pasting a link on Add ends: a link import or a video import, made by a member, in the list.

**Paste it on Add.** As today. The link box takes a video link.

**Android: the share sheet.** The manifest gains a `share_target` that opens `/add/shared` by GET with the shared `title`, `text` and `url`. Android puts a link in `text`, so the page takes the first `http` or `https` address from `url`, then `text`, then `title`. The page says what it is and offers Import; it never imports unasked. It works only once the app is installed from Chrome, and only on Android. Any link can be shared to it, a recipe page as well as a video.

**iPhone: a Shortcut.** One Shortcut, built on the phone by following steps in `docs/operations.md`, appears in the share sheet for links. It sends `POST /api/v1/imports` with `{ kind: "url", url }`, with an Access service token made for that phone, and shows a notification that the link was sent. A new identity provider in `apps/worker/src/auth/` reads the token Access passes on and looks its client ID up in a Worker secret, `ACCESS_SERVICE_TOKENS`, which maps each phone's client ID to the member whose phone it is, so the import is theirs. An unknown client ID is refused and does not fall through to another provider. Client IDs identify the household's Access set-up, so they are a secret, never in the repository, and no Shortcut file goes into the repository either: it would carry a token. If T3.8 finds that a Shortcut cannot send the Access headers, the Shortcut instead opens `/add/shared?url=…` in Safari, signed in as usual, and the cook presses Import there. That needs no token and costs one tap.

**Any device: email.** An address on the household's domain (decision 6) is routed by Email Routing to the Worker's `email()` handler. The handler reads the message with `postal-mime` and takes the first `http` or `https` link in its text. It acts only on a message from a member's address that passed DMARC (Email Routing records the result in the message's headers); anything else is rejected and nothing is imported. The import is made in the sender's name. The handler sends no reply: the import is in the list. A forwarded message, a link only in an attachment and a message with no link are each refused with a reason the sender's mail server reports.

Nothing that arrives by these ways is imported without a member behind it: the shared page waits for the cook's press, and the Shortcut and the email each carry a member's credential or address.

## 7. Changes to the data model, the shared schema and the API

All additive. Nothing here rebuilds a table.

| Change | Where | Why |
| --- | --- | --- |
| `videoLink()`, `canonicalVideo()` | Shared package, `url.ts` | Whether a link is a video, on which platform, and the video's own ID |
| `captionHasRecipe()` | Shared package | Whether a caption is worth writing up before downloading anything ([§4.2](#42-stages)) |
| `POST /imports` with a link to a video makes a `video` job | API | The request is unchanged; the Worker decides the kind ([§4.1](#41-which-links-are-videos)) |
| `ImportJob.platform` | Shared schema | `tiktok`, `instagram`, `youtube`, `facebook`, for the list's words. Kept in the job's input; no column |
| What the fetcher answers (`FetchedPost`) | Shared schema | Title, caption, picture, length, the subtitles' language, the files, the yt-dlp version, or why it could not. The Worker checks the answer against it |
| `AiTask` gains `listen` and `frames` | Shared schema | Transcribing, and reading words on screen. Each profile names a model for each ([§8](#8-screens-testing-cost-and-privacy)) |
| A price per audio minute beside a speech model | `ai/profiles.ts`, `ai/cost.ts` | A speech model is billed by the minute, not by the token, so its cost is worked out from the audio's length |
| `ReadBy` gains `link` | Shared schema | A bookmark: a draft nobody could write a recipe for, kept as a link. Review lists nothing to check for it and the review record counts it apart, as `hand` is |
| The fetcher's Container and its binding | `wrangler.jsonc`, both configurations | [§5.2](#52-how-the-worker-reaches-it) |
| `tools.fetcher` | `apps/worker/src/imports/` | How a handler asks the fetcher, as it asks a model through `tools.ai` |
| An identity for a service token | `apps/worker/src/auth/` | A new provider, for the iPhone Shortcut ([§6](#6-getting-a-link-in)) |
| The Worker's `email()` handler | `apps/worker/src/index.ts` | Email-a-link ([§6](#6-getting-a-link-in)). The default export gains `email` beside `fetch` and `queue` |
| `share_target` in the manifest, and `/add/shared` | Web app | The Android share sheet |
| An R2 lifecycle rule for `import-media/` | Each bucket, made by the deploy script | Media gone within seven days ([§5.5](#55-media-on-the-workers-side)) |
| `POST /api/v1/fetcher/check` | API | The owner's check, as the AI check is: asks the fetcher about one link, keeps nothing, and says what it got. T3.1 uses it to measure what each platform gives the Container |

No migration is needed for the video import itself. `import_jobs` already has `kind`, `stage`, `work` and `result`.

## 8. Screens, testing, cost and privacy

**Screens.** New and changed surfaces go through the design workflow the project uses: a brief, mock screens under `/mock` drawn from fixtures, and the owner's review on a phone.

- **Add.** The link box says it takes a recipe page or a video. No new control.
- **The shared page** (`/add/shared`, new). Opened by the share sheet. Shows the link it was given, what it is ("A TikTok video", "A recipe page"), says if it is already a recipe, and has one button, Import. It never imports unasked: any site can open that address, as any site can open the bookmark's.
- **The list.** New words for a video's stages: "Reading the caption", "Fetching the video", "Listening to the video", "Reading the words on screen", "Writing it up".
- **Review.** The original is the video's picture, a link to open the video, and the words the draft was built from, labelled caption, subtitles or transcript, and on screen. A line at the top says what the draft was written from and, when it was, that the video itself could not be had. Lines that were heard and not read are marked "check". A bookmark says no recipe could be found in the video and offers to save it as a link.

**Testing.** As in Phase 2, tests never reach a model, a site or a Container.

- Every Worker stage is tested with stand-ins for `tools.ai` (a transcript, on-screen words, an answer that does not fit), for `tools.fetcher` (a post, a refusal, a post of pictures, a fetcher that is absent) and for `fetch` (oEmbed).
- The fetcher's program is tested with Vitest at the workspace root, as a fourth project, with yt-dlp, ffmpeg and gallery-dl stood in for by scripts. CI builds its image, and never downloads a video.
- The end-to-end run uses a scripted fetcher, switched on by a setting that the dev provider's rule also guards (refused off localhost), as the scripted model is. A video import goes from Add, and from the shared page, to a saved recipe.
- `captionHasRecipe()`, `videoLink()` and `canonicalVideo()` are rules, and are unit-tested hard on invented captions and on every address form of each platform.
- No real caption, transcript, frame or video goes into the repository. Fixtures are invented.

**Cost.** A video costs what a card costs to write up, plus what is extra: transcribing at 46.63 Neurons an audio minute (Whisper large v3 turbo, about $0.0005 a minute), reading six frames, and the Container's running time. An estimate, to be replaced by a measurement as T2.13 replaced Phase 2's: a one-minute video that needs everything is about 300 to 450 Neurons, about $0.004, and the Container's minute is about 1/1,500 of what Workers Paid includes each month, so nothing extra is billed at a household's pace. One whose caption holds the recipe costs what pasted text does, and starts no Container. A video import counts against `AI_DAILY_IMPORTS` and the gateway's spend limit as any AI import does. The gateway works out its cost from tokens, and a speech model reports none, so the gateway shows a transcription as costing nothing; the app's own figure, from the audio's length, is the one to read. A long video is not cut when its recipe comes from the caption or subtitles; when its audio has to be transcribed, an hour is the most (decision 9), about 2,800 Neurons, $0.03.

**Privacy.**

- The video's audio, frames and pictures go to Workers AI, on Cloudflare, as a card's photos do. Decision 2 of Phase 2 stands: no model outside Cloudflare.
- The links the household imports are seen by Cloudflare and by the platforms: TikTok and Meta are asked for a caption, and every platform is asked for the post, from Cloudflare's network.
- The Instagram cookies, if added, are a sign-in to an account made for this alone. They are a Worker secret.
- Media is deleted within seven days. Only the words and the picture stay with the recipe.
- Downloading from these platforms may conflict with their terms of service, as the build plan says. The design keeps it to what a household needs: one link at a time, asked for by a person, derived text and a picture kept, media gone within a week.

## 9. Decisions for the owner

Each has a default. Saying nothing accepts the defaults. **The owner approved the plan on 2 Dec 2026 with every default standing**; decision 2 comes back to the owner with T3.1's numbers, and decision 6 rests on whether the household's domain is on Cloudflare DNS.

| # | Decision | Default |
| --- | --- | --- |
| 1 | **Where the downloader runs** | **Decided 2 Dec 2026: nothing depends on something installed at home. The downloader is a Cloudflare Container.** Amends the build plan's "Home server agent, Container as fallback" |
| 2 | **If a platform mostly refuses the Container.** T3.1 measures it on five links per platform before anything else is built | The owner is shown the numbers. For a platform that refuses: its links are read from the caption, or kept as bookmarks, and the gate counts what that platform gives. Nothing goes round a refusal (no proxies, no second address), as for recipe pages |
| 3 | **yt-dlp's `curl-cffi` extra.** It lets yt-dlp ask as a browser would, at the level of the connection, where yt-dlp's own extractors want it (TikTok's does). social-to-mealie installs it. It goes further than the link importer's browser headers, which the owner made the limit for recipe pages | Installed, as yt-dlp recommends and as the tools that work use it. Nothing of ours chooses or changes an identity, and the link importer's rule is unchanged |
| 4 | **Instagram cookies.** The build plan decided on cookies from a dedicated account | Started without. Added, as a Worker secret, only if T3.1 shows Instagram refusing posts that cookies would open. The household's own accounts are never used |
| 5 | **How an iPhone signs in** | An Access service token per phone, admitted by a Service Auth policy, mapped by client ID to its member in `ACCESS_SERVICE_TOKENS`. A year's lifetime, with Access's warning before it runs out |
| 6 | **Email-a-link: is the household's domain on Cloudflare DNS, and which address?** Email Routing needs it | If it is: an address the owner chooses, such as a `recipes` address, on production only. Only members' own addresses, and only mail that passed DMARC. If it is not: email-a-link is left out of Phase 3 and the gate |
| 7 | **Where the words a draft was built from go on save.** A transcript is often longer than a note's 4,000 characters | Shown in review beside the draft, and saved with the recipe as a text attachment, "From the video.txt", which the cook can delete. The video's link is the recipe's source |
| 8 | **How the gate is counted.** "TikTok, Reels and YouTube links each produce a reviewable draft" | Five links from each of TikTok, Instagram Reels and YouTube (Shorts and full videos), at least two of each whose recipe is not in the caption. Each must reach review as a draft the owner can save with the fixes they would make to a card, or, for a video that has no recipe, as a bookmark. And one link sent by each way in: the Android share sheet, the iPhone Shortcut, and email if decision 6 keeps it. On production, by the people who will use it. Every workaround becomes an issue, as at Phase 2's gate |
| 9 | **Long videos** | **Decided 2 Dec 2026, after the first check found a 14-minute recipe video:** no limit when the recipe comes from the caption or from subtitles, which cover the whole video. When the audio has to be transcribed, it is done in ten-minute pieces, up to an hour; past an hour, the first hour is transcribed and review says so. The owner's reasoning: importing is occasional, so the cost of a long video does not matter (an hour is about 2,800 Neurons, $0.03). An hour of speech is about what one write-up takes (`LIMITS.pastedText`, 50,000 characters); subtitles of a video longer than that are cut at that length, and review says so too. Six frames, spread through the video |
| 10 | **The fetcher's program** | TypeScript, in the workspace, so that what it answers is checked with the shared schema; yt-dlp, ffmpeg and gallery-dl run beside it as programs |
| 11 | **Posts of pictures** (an Instagram post whose recipe is in its pictures) | Fetched with gallery-dl, as social-to-mealie does, and read like frames |
| 12 | **Keeping yt-dlp current** | Upgraded from PyPI each time the Container starts, falling back to the version the image pins. The image is rebuilt with every deploy |
| 13 | **Facebook** | Handled like the others, but not part of the gate: its sign-in route in yt-dlp was removed, and the household's links are mostly elsewhere |

Things only the owner can do: run the links of T3.1 on staging and look at what came back; the Access service token and its policy for each iPhone (T3.8); the Instagram account and its cookies, if T3.1 calls for them; the share sheet on an Android phone (T3.7); Email Routing (T3.9); the reviews of the new screens; and the gate run.

## 10. Task list

Each task is one pull request with its ID in the title. Hours are estimates and sum to about 37, inside the roadmap's 25 to 40. "Needs you" marks a step in a dashboard, a decision, or a review on a phone. T3.1 comes first because its numbers decide how much the rest can promise.

| ID | Task | Acceptance checks | Hours |
| --- | --- | --- | --- |
| T3.1 | **The Container, tried** (needs you, to run the links, and for the deploy token's permission if it lacks one). The image with yt-dlp, Deno, ffmpeg and gallery-dl and the fetcher's program, answering metadata only; the binding in both configurations; the deploy pipeline building and pushing it; `POST /api/v1/fetcher/check`; `docs/operations.md` gains how to run it. From the deployed Worker on staging, the rows of [§2.2](#22-facts) marked "from search summaries" that the Worker depends on | CI builds the image, and both deploy dry runs pass; a staging deploy starts the Container, on the `durable_object` policy, and the plan records what the deploy token needed; `pnpm dev` and the end-to-end run still need no Docker; a cold start, with yt-dlp's upgrade, is timed; the owner runs the check on five links from each of TikTok, Instagram, YouTube and Facebook, recipes among them, and the plan records for each platform how many gave their caption and whether audio could be had; the open rows are confirmed or corrected; decision 2 is put to the owner with the numbers | 4 |
| T3.2 | **Video links become video jobs.** `videoLink()` and `canonicalVideo()`; short links followed; the `video` kind; the duplicate warning by video; the list's words | Every address form of each platform is recognised and made canonical, and a recipe page is not; a short link ends at its video; the same video twice is warned of; Phase 1 and 2 imports behave as before | 3 |
| T3.3 | **Caption first, and bookmarks.** The `caption` stage; `captionHasRecipe()`; `build` from a caption; `ReadBy` `link` and the bookmark draft; an install with no fetcher | With stand-ins: a caption with a recipe lands in review and the fetcher is not asked; a caption without one goes to `download`; a video with nothing becomes a bookmark that saves as a recipe with a title, a link and a picture; with no fetcher, a video ends as caption or bookmark; `captionHasRecipe()` passes its corpus. On staging, with a real model: three TikTok links whose captions hold the recipe land in review | 3 |
| T3.4 | **Fetching the video.** The `download` stage: subtitles, audio, frames, a post's pictures; files streamed into R2 under `import-media/`; the lifecycle rule made by the deploy script; files deleted with the import; the picture kept as the cover; refusals told from failures; the cookies secret; yt-dlp upgraded at start | With a stand-in fetcher: a refusal goes on from the caption or to a bookmark and is not retried; a failure is retried and then treated as a refusal; removing an import deletes its media; a second run replaces the first's files. The fetcher's own tests pass with stand-in programs. On staging: a TikTok, a Reel and a YouTube Short each bring back their files, and both buckets have the rule after a deploy | 6 |
| T3.5 | **Listening and reading the screen.** `listen` and `frames` tasks and a speech model in every profile, with its price by the minute; subtitles turned into text; `build` from labelled sources; lines heard and not read marked; long audio in ten-minute pieces, up to an hour | With stand-ins: subtitles are used and the audio is not sent; a transcript and on-screen words become one draft, with the caption leading for ingredients; a line only heard is marked "check"; where the caption and the transcript disagree there is a doubt; the cost of a transcription is counted from its length; audio of twenty-five minutes is sent as three pieces and its transcript is whole, and a retry after the second piece fails sends only the second and third; audio past an hour stops at the hour and review says so. On staging, with real models: two videos of each platform whose recipe is only spoken or on screen land in review | 5 |
| T3.6 | **Review and the list for a video** (needs you, for the design). Brief and mock for the original beside a video's draft, the bookmark, and the list's rows; then connected | The owner has gone through the mock on a phone: a video read from its caption, one read from its transcript, one that could not be had, a bookmark | 3 |
| T3.7 | **Android share target** (needs you, on an Android phone). The manifest's `share_target`; `/add/shared` | A TikTok, a Reel, a YouTube video and a recipe page, each shared from its own app on Android, open the shared page with the right link, and Import makes the import; opening the page from another site's link imports nothing until pressed | 2 |
| T3.8 | **iPhone Shortcut** (needs you, on an iPhone and in Access). The service-token identity provider and `ACCESS_SERVICE_TOKENS`; the steps in `docs/operations.md` | A request with a phone's token acts as that member; an unknown client ID is refused and does not fall through; a link shared from TikTok, Instagram and YouTube on the iPhone appears in the list as that member's import, or, if the headers are not sent, the fallback through Safari works and the plan says so | 3 |
| T3.9 | **Email a link** (needs you, for Email Routing; dropped if decision 6 drops it). The `email()` handler | Tested by posting messages to it: a member's message with a link makes the import in their name; a stranger's, one that failed DMARC, one with no link and a forwarded one are each refused with a reason, and import nothing. On production: a link mailed from a member's phone appears in the list | 3 |
| T3.10 | **End-to-end and accessibility.** The scripted fetcher in the end-to-end run; the shared page and video review in the accessibility check | The run takes a video link from Add and one from the shared page to saved recipes, with the scripted fetcher and model; no serious or critical accessibility finding on the new and changed screens in either theme | 2 |
| T3.11 | **What a video costs, measured** | The cost of a video import, its model calls and its Container time, for a caption-only video and for one that needed everything, replaces the estimate in [§8](#8-screens-testing-cost-and-privacy) | 1 |
| T3.12 | **Gate run** (needs you) | As decision 8 counts it | 2 plus fixes |

**As built.**

- **T3.1** is built, as far as code can take it; its measurement is the owner's, on staging. The image (`services/fetcher/Dockerfile`: Node 24, yt-dlp 2026.11.23 with `curl-cffi` and `yt-dlp-ejs` from PyPI, Deno 2.9.8, Debian's ffmpeg and gallery-dl) and the program in it, which answers `/health` and `/probe` (metadata only: `yt-dlp --dump-single-json --skip-download`, the link after `--`) and says why a post could not be had in one of eight reasons read from yt-dlp's words. The Container in both configurations of `wrangler.jsonc`, on the `durable_object` policy; the `Fetcher` Durable Object, which starts it with internet access on a `basic` instance, waits up to ninety seconds for `/health`, and lets it sleep after two minutes idle; `fetcherFor()`, the tool the Worker asks; `POST /api/v1/fetcher/check` for the owner, and **Check the video fetcher** on `/mock`. Checked: the program's tests with yt-dlp stood in for, and the program run under Node as the image runs it; the Worker's tests, the real Durable Object among them, which finds no Container in the tests and says the fetcher is unavailable; `pnpm dev` starting with no Docker and the check answering "unavailable"; both dry runs; lint, typecheck, every test project, and the end-to-end run.
  - *Found on the way:* `wrangler deploy --dry-run` builds the Container's image unless told not to. The deploy script's dry run passes `--containers-rollout=none`, and a CI job of its own builds the image. A real deploy builds it and needs Docker; our workflows fail without it (`REQUIRE_FETCHER`), and another install's deploy without Docker goes ahead with no fetcher.
  - *Found on the way:* the YouTube bot check also says to use cookies, so the program looks for it before it looks for a sign-in.
  - *Not checked here:* the image itself. The network this was built on cannot reach Debian's package mirror, so the image is built for the first time by CI, which then also runs yt-dlp, Deno, ffmpeg and gallery-dl inside it to see they are there.
  - *Deployed:* the merge to `main` on 2 Dec 2026 deployed staging with the Container. The image was built on GitHub's runner in under half a minute, pushed to Cloudflare's registry and reported ready, and the deploy token needed no new permission.
  - *What the sites gave the Container on staging*, as the owner checks links (filled in as they come):

    | Platform | Answered | Caption | Audio | Length | Start | Notes |
    | --- | --- | --- | --- | --- | --- | --- |
    | YouTube | Yes, in 6.5 s (yt-dlp 2026.11.23) | 668 characters, the cook's own words about the recipe | Yes | 833 s; read whole from its subtitles, and within the hour if it had to be transcribed | 12.5 s, with yt-dlp's upgrade | No bot check. Subtitles made by YouTube only; it also lists a machine translation into every language, which the check listed in full. Since then the fetcher keeps only the video's own language (`-orig`) and says which language the video is in |
    | Facebook | Yes, in 2.4 s (yt-dlp 2026.11.23) | 96 characters: a line and hashtags, no recipe | Yes | 180 s | 3.4 s | No sign-in asked for, though yt-dlp's Facebook sign-in was removed. Subtitles made by Facebook in ten languages, named `en_US`, `es_LA` and so on, with no `-orig` mark: T3.4 must choose the video's own from the video's `language` when Facebook gives it, or from the caption's language when it does not. The recipe would come from the English subtitles, with nothing transcribed |
    | TikTok | Yes, in 2.3 s (yt-dlp 2026.11.23) | 57 characters: a word and hashtags, no recipe | Yes | 94 s | 11.3 s | No subtitles of any kind. The recipe would come from transcribing the audio (about 75 Neurons) and reading the words on screen: the path T3.5 builds |
    | Instagram | Yes, in 3.3 s (yt-dlp 2026.11.23) | 189 characters of the cook's own words; the recipe is not in them | Yes | Not given by yt-dlp | Already running | No cookies needed for this public post. The recipe is in the captions on the video itself, and yt-dlp found no captions it could get: it comes from transcribing the audio, if the captions are Instagram's own made from speech, or from reading the words on screen, if they are written into the picture. Six frames may be too few for captions that change every few seconds; T3.5 finds out, and reads more frames if so |
    | TikTok (2) | Yes, in 2.8 s (yt-dlp 2026.11.23) | 1,728 characters holding the whole recipe, "Ingredients:" and all, then hashtags | Yes | 68 s | 11.6 s | No captions on the video, and none needed: the post text is the recipe, read without downloading anything. **TikTok's oEmbed answered but gave no post text and no picture**, so caption first cannot rest on it; the fetcher's metadata gave the post text where oEmbed did not |

  - *The check, since then:* it asks the platform's oEmbed too, beside the fetcher, so that one check says whether "caption first" (T3.3) can have a post's text from Cloudflare's network without a download. It calls a post's own text "post text" and subtitles "captions on the video", since the two were mistaken for each other in the first checks. And it shows how a long post text ends as well as how it starts.
  - *Still to do, by the owner on staging* ([operations](operations.md), "The video fetcher"): the cold start, with yt-dlp's upgrade, as the check reports it; five links from each of TikTok, Instagram, YouTube and Facebook, and for each whether it answered, with a caption and audio, or why not. The rows of [§2.2](#22-facts) marked "from search summaries" that the Worker will depend on (oEmbed, short links) are left for T3.2 and T3.3, which first use them. Decision 2 then goes back to the owner with the numbers.
