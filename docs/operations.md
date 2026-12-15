# Maverick Recipeflare — Operations

How this install is deployed and what has to be set up by hand. Written for T0.5 of the [implementation plan](implementation-plan.md).

**This document names settings and never gives their values.** The repository is public, and so are its CI logs. Hostnames, the setup secret, the account ID and, on an install that keeps Access, the Access team domain and audience tags live only in GitHub secrets and in Cloudflare.

**Sign-in.** The app signs people in itself, with passkeys ([the sign-in plan](sign-in-plan.md)). This document is written for an install with nothing in front of it. Until the owner has run the cutover (["The cutover from Access"](#the-cutover-from-access-t66)) on a hostname, Cloudflare Access is still in front of it, and ["Cloudflare Access"](#cloudflare-access-optional) describes how that install signs people in.

## What runs where

| | Staging | Production |
| --- | --- | --- |
| Worker | `recipeflare-staging` | `recipeflare` |
| Wrangler config | `env.staging` in `wrangler.jsonc` | Top level of `wrangler.jsonc` |
| D1 database | `recipeflare-staging` | `recipeflare` |
| R2 bucket | `recipeflare-staging-media` | `recipeflare-media` |
| Import queue | `recipeflare-staging-imports` | `recipeflare-imports` |
| Dead-letter queue | `recipeflare-staging-imports-dlq` | `recipeflare-imports-dlq` |
| Images | The `IMAGES` binding, which names no resource | The same |
| Workers AI | The `AI` binding, which names no resource | The same |
| Video fetcher | The Container `recipeflare-staging-fetcher`, built from `services/fetcher` at each deploy | `recipeflare-fetcher` |
| AI Gateway | `default`, unless `AI_GATEWAY` names another | The same. One gateway serves both unless they are given different names |
| Deployed | Automatically, on every merge to `main`, after CI passes | By hand from the Actions tab, after approval |
| GitHub environment | `staging` | `production` |

Wrangler creates the database, bucket and import queue on the first deploy and finds them by name afterwards. It does not create a queue the Worker only consumes, so the deploy script creates the dead-letter queue itself when it is missing (`scripts/deploy.mjs` reads the names from `wrangler.jsonc`). No resource ID is ever committed.

## One-time setup

Do these in order. The setup secret goes in before the first deploy on purpose: an empty install with nothing in front of it is claimed by whoever sets it up first, and the secret is what makes that you.

### 1. Repository secrets

In GitHub: **Settings** > **Secrets and variables** > **Actions** > **Secrets**.

| Secret | Value |
| --- | --- |
| `CLOUDFLARE_API_TOKEN` | An API token with: Workers Scripts Edit, D1 Edit, Workers R2 Storage Edit, Queues Edit, Account Settings Read, and for the zone, Workers Routes Edit. The first deploy with the video fetcher's Container (staging, 2 Dec 2026) built and pushed it with no permission added. It needs no Access permissions |
| `CLOUDFLARE_ACCOUNT_ID` | The Cloudflare account ID |

### 2. Choose two hostnames

Pick a production hostname and a staging hostname in a domain that is on Cloudflare. Neither may already have a DNS record. Nothing needs creating yet: the deploy attaches the hostname to the Worker and Cloudflare adds the DNS record and certificate.

### 3. Make a setup secret for each hostname

Make two setup secrets, one for staging and one for production: at least 24 random characters each, from a password manager, kept there. A setup secret does two things, and nothing else:

- On an empty install, it makes the first owner, on the Setup page (`/setup`).
- On an install that has an owner, it lets the owner add a passkey when every one is lost (["The owner's way back in"](#the-owners-way-back-in)).

It never makes a second member; everyone else joins by an invite. Keep it out of the repository, chat and email. It can be changed at any time, by changing the secret in GitHub and deploying.

### 4. GitHub environments

In GitHub: **Settings** > **Environments**. Create `staging` and `production`, and in each add these **environment secrets**:

| Secret | Value |
| --- | --- |
| `APP_HOSTNAME` | That environment's hostname, with no `https://` and no path |
| `SETUP_SECRET` | That environment's setup secret |

They are secrets, not variables, so that GitHub masks them in the public deploy logs.

And this **environment variable**:

| Variable | Value |
| --- | --- |
| `AUTH_PROVIDERS` | `session,device`: passkeys (`session`) and the iPhone Shortcut's device tokens (`device`), comma-separated. Unset means `access`, Cloudflare Access alone; an install that keeps Access in front adds `access` (["Cloudflare Access"](#cloudflare-access-optional)) |

On the `production` environment also set:

- **Required reviewers:** yourself. A production deploy then waits for your approval. Without this setting the deploy starts as soon as the workflow is run.
- **Deployment branches and tags:** `main` only.

### 5. First deploy

Merging to `main` deploys staging. Then run the production deploy once (see below).

The first deploys of both environments, on 22 Nov 2026, created their database, bucket and queue and attached the custom domain with exactly the token permissions listed in step 1. No DNS permission is needed.

### 6. The first owner

On each hostname, as soon as it is deployed, open it on your own phone. An empty install opens on Sign in, which offers to set it up. On Setup, type the setup secret and your name, and make a passkey when the phone asks. You are the owner, and the household is made. Then add the app to the Home Screen and sign in there with the same passkey.

Until this is done, the install can be set up by anyone who has its setup secret, and by nobody else.

## Deploying

**Staging** deploys by itself when a pull request merges to `main` and the checks pass. To try a branch on staging before merging: **Actions** > **Deploy** > **Run workflow**, choose the branch, and leave the target as `staging`.

**Production**: **Actions** > **Deploy** > **Run workflow**, on `main`, with the target `production`. The run waits for approval on the `production` environment, then deploys. It refuses to deploy production from any branch but `main`.

Both run the same script, `scripts/deploy.mjs`, which:

1. builds the web app;
2. applies any database migrations to the remote database;
3. deploys the Worker with the hostname as a custom domain and the sign-in and AI settings that are set as Worker secrets.

Migrations run before the new code is uploaded, so each migration must work with the code that is already live. Migrations only move forward.

**A setting taken out of GitHub stays on the Worker.** A deploy sets the Worker secrets it is given and keeps the ones it is not. To change one, give it a new value and deploy. To remove one, remove it from GitHub, then delete it on the Worker: in the Cloudflare dashboard, open the Worker, **Settings** > **Variables and Secrets**, and delete it there.

## Checking a deploy

- In a private browser window, open the hostname. Sign in should open, with the app's name and nothing of the household.
- Without signing in, `/api/v1/me` answers 401, and no recipe, photo or list loads.
- Signed in, `/api/v1/me` shows the member the app knows you as, and the page at `/mock` says that the API is reachable and who you are signed in as.
- In the deploy log, the Worker should be listed with one address only, shown masked. A `workers.dev` address there means the hostname secret was missing; the script is set to fail before that can happen.

## Members

The owner keeps the household's members, on **Manage** > **Members**. Nobody becomes a member by finding the app: the owner invites them.

- **Inviting someone.** On Members, **Invite someone**, with the name they will go by. The app makes a link, shown once, with **Share** and **Copy**: send it to them by a message only they read. Opened on their phone, it asks them to make a passkey, and they are a member, signed in. An invite lasts seven days and is used once; until then it is listed on Members, with **Cancel**.
- **A member's name** is set by the owner, on their sheet on Members.
- **The address a member's emailed links come from** is set by the owner on Members ([email](#any-device-email-t39)). Members who joined through Access keep the address they signed in with. A member with none cannot email links.
- **Disabling a member** signs them out everywhere at once and refuses their passkeys and their Shortcut's tokens. Their recipes stay. Enabling them again lets the same passkeys back in. The owner cannot be disabled.
- **Sign out everywhere**, on a member's sheet, ends every session of theirs and nothing else: their passkeys still sign them in.

### Passkeys

A passkey is kept by the phone's password manager (iCloud Keychain on an iPhone, Google Password Manager on Android), which copies it to the member's other devices that use the same account. Each member can add more, rename them and remove them on **Manage** > **Your sign-in**. A passkey made in Safari works in the app on the Home Screen, and the other way round.

### How long a sign-in lasts

Until 90 days without use: every day the app is used moves the end on. When it runs out, the app still opens from the device and shows a band, "You have been signed out", with "Sign in again", which signs in over the page with the passkey and leaves whatever the page held as it was. A device that keeps no recipes goes to Sign in instead, and comes back after. Signing out, on Your sign-in, clears what the device keeps of the household's.

### A member who has lost every passkey

The owner sends them an invite to add a passkey, from their sheet on Members. Used on their phone, it adds a passkey to the member they already are.

### The owner's way back in

An owner who has lost every passkey opens Setup (`/setup`) on the hostname, types the setup secret, and makes a passkey. It is added to the owner; nothing else changes. If the setup secret has been lost too, make a new one, set it in the GitHub environment and deploy, then do the same.

## The cutover from Access (T6.6)

How a hostname that has Access in front of it moves to the app's own sign-in, as [§9 of the sign-in plan](sign-in-plan.md#9-the-cutover-from-access) says. These steps are the owner's: they are in Zero Trust, GitHub and on the household's phones. Do staging first, all the way through, then production. Until step 4 every step can be undone by putting the setting back, and nothing changes for anyone who is not doing it.

**Where it stands:** neither hostname has been cut over. Both are behind Access.

**Before starting:** the setup secret for the hostname ([setup step 3](#3-make-a-setup-secret-for-each-hostname)), and each member able to be at their phone during step 2.

1. **Turn passkeys on behind Access.** In the GitHub environment, add the secret `SETUP_SECRET` and the variable `AUTH_PROVIDERS` with the value `session,device,access`. Deploy. Access is still in front, so everyone is signed in as before.
   *Check:* **Manage** lists **Signing in**, with Your sign-in, and Members for the owner.
2. **Each member adds a passkey**, signed in through Access as usual: **Manage** > **Your sign-in** > add a passkey, on each phone they use. On an iPhone, do it in the app on the Home Screen. Each iPhone then gets a device token and its Shortcut the `Authorization` header, beside the two Access headers it already sends ([the Shortcut](#iphone-the-shortcut-t38)).
   *Check:* share a link with the Shortcut: it says "Sent to Recipeflare", and the import is that member's.
3. **The owner checks Members.** Every member shows a passkey. Each member the household emails links from has an address. On staging only, also try the owner's way back in: on Setup, the setup secret adds a passkey to the owner ([The owner's way back in](#the-owners-way-back-in)), which Your sign-in then lists; remove it after.
4. **Remove the Access application** for the hostname: **Zero Trust** > **Access controls** > **Applications**, the hostname's application, **Delete**. Nothing is in front of the app now. Do step 5 straight after.
   *Check:* in a private window the hostname opens on Sign in. Each member's app shows "You have been signed out" once, and **Sign in again** signs them in with their passkey.
5. **Turn Access off in the app.** In the GitHub environment, set `AUTH_PROVIDERS` to `session,device`, and delete the secrets `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD` and `ACCESS_SERVICE_TOKENS` and the variable `AUTH_AUTO_ENROLL`. Deploy. Then delete the same four from the Worker ([a setting taken out of GitHub stays on the Worker](#deploying)). In Zero Trust, delete each phone's service token, the Service Auth policy and the notification for expiring tokens. Take the two Access headers out of each Shortcut.
   *Check:* ["Checking a deploy"](#checking-a-deploy); each member opens the app on their own phone, installed, and is signed in; the Shortcut sends a link with its device token alone.
6. **On production only, the ways-in checks** (T6.7): the Android share sheet, the iPhone Shortcut and email, as their sections below say.

When a hostname is done, change "Where it stands" above, and record the date and anything that needed working around in the sign-in plan's "As built", T6.6. Every workaround becomes an issue.

**If step 4 goes wrong**, put Access back: make the Access application again ([Cloudflare Access](#cloudflare-access-optional)), set `AUTH_PROVIDERS` back to `session,device,access` and `ACCESS_AUD` to the new application's audience tag, and deploy. Passkey sessions still work behind it.

## AI

Importing from photos and text (Phase 2) asks a model on Workers AI, through an AI Gateway. Nothing needs setting up before the first deploy: the binding names no resource, the deploy token needs no new permission (the first deploy with the binding, on 23 Nov 2026, passed with the token of step 1), and Cloudflare makes the gateway called `default` the first time the Worker calls it.

### Check it after a deploy

Signed in as the owner, open `/mock` on the hostname and press **Check the AI connection**. It puts one small question to a model, with nothing of the household's in it, and says which model answered, how long it took and the gateway's log ID. It spends a little of the account's AI allowance each time.

- To see that a retired model is refused and not retried, type `@cf/zai-org/glm-5.3-flash` in **Model to ask** and check again. The answer should say the model has been retired and that an import would not try again.
- If the check says a setting names something that does not exist, `AI_PROFILE` is mistyped. Manage, "AI models", says so too; choosing a set there puts it right without a deploy.
- A member who is not the owner is told the check is for the owner.

### Try an import

Once the check passes, on the Add page paste a recipe's text under **Paste text** and press **Import text**. The list shows it being written up, then offers **Review**, where the draft sits beside the text you pasted. For T2.3 of the Phase 2 plan, do this on staging with three recipes from different kinds of source, such as a message, a document and a web page's text, and say how each came out. For T2.4, also import a link to a page that shows a recipe without recipe data, such as a blog post or a forum thread: it should land in review as written up by AI, with the page's words beside it.

For T2.7, in the editor type an ingredient line the app cannot read, such as "Juice of 2 lemons" or "a knob of butter", open it, and press **Read with AI**. The amount, food and note should fill in from the line's own words, and **Keep as written** should undo it. Then import a card or paste a recipe that has such a line: review should say how many lines were read by AI and mark each "check". Say if a reading is wrong and not just missing: a wrong amount is the thing this is built never to give.

For T2.10, paste a recipe in another language, or photograph a card in one. In review it should say the recipe does not look to be in English and offer **Translate into English**. Press it: the list should say it is being translated, and review should then open in English, with every amount as it was written and a note, "As written, before translation", holding the original. Say if an amount changed, or if a recipe in English was offered a translation: neither should happen.

For T2.9, on a phone: type a recipe with a few ingredients and steps, and see that each step shows the time it states and the ingredients it names. Open a step, correct its time, take an ingredient off and add another. Then cook from it: each step should show its ingredients with their amounts, and doubling the recipe should double them under the steps too. Do the same on a tablet on its side. Say where a step showed an ingredient it does not use, or a time that is not its own: either would be a wrong reading, which the rules are built to avoid.

For T2.8, with a few categories and tags of your own under **Manage**, import a card or paste a recipe. In review, under Categories, Tags and Tools, it should say "AI suggests these of yours" with a button for each, and none of them chosen. Say whether the suggestions were sensible, and above all whether one ever appears that is not on your lists: that should be impossible.

For T2.6, photograph cards: on a phone, Add, then **From photos**. Do five printed cards and five handwritten ones, some with a back, and press **Import**. Each should come up on the list as "Card 1", "Card 2" and so on, say "Reading the card" and then "Writing it up", and offer **Review**, where the card's photos sit beside the draft and **Save and next card** goes on to the next. Say how each came out, and above all whether any failed with "Nothing could be read from the photo" or "importing with AI is not working": this is the first time a picture is sent to a model, and the first place a wrong guess about what the models accept would show.

### When an import is slow or fails

Every call an import makes to a model is kept with it: which model, how long it took, how much it read and wrote, and for a call that gave no answer, why. Nothing that was asked or answered is kept. To see it, signed in on a computer, open `/api/v1/imports` on the hostname, copy the `id` of the import, and open `/api/v1/imports/` followed by that id. The `calls` list is oldest first. A call whose `failed` says the model took too long was given up on by the app: a minute and a half for most calls, three minutes for reading a card's photos.

A call whose `failed` says the answer was cut short also says, in brackets, where it stopped: how many characters it had written, which part of the answer it was in (for a card, `sides` is the card's own text and `unsure` the list of what the reader doubted), and whether its end was white space or going round in circles. It never holds a word of the card. A card cut off in `unsure` should not fail at all: the app keeps its text. One cut off in `sides` is a card the model cannot get through, and is best typed in from its photos (**Type it in** on its row).

### Settings

Each is optional. Add it as an environment **variable** of the GitHub environment (`staging` or `production`), and deploy.

| Variable | Does | When unset |
| --- | --- | --- |
| `AI_PROFILE` | Which models do the AI jobs, until the owner chooses in the app (Manage, "AI models"). A choice made there comes first, and needs no deploy. The profiles are in `apps/worker/src/ai/profiles.ts`: `standard`, `gemma`, `qwen`, and `inkling` and `deepseek`, whose models need the Workers Paid plan or prepaid AI Gateway credits | `standard` |
| `AI_GATEWAY` | The name of the AI Gateway every model call goes through. Any name but `default` must be created in the dashboard first | `default` |
| `AI_LOG_CONTENT` | `true` lets the gateway keep what was asked of a model and what it answered: photos of recipe cards and their text | Not kept. The gateway still records each call's model, time and cost |
| `AI_DAILY_IMPORTS` | How many imports may ask a model in any 24 hours. Past it, a new import fails saying the day's allowance is used up; one already under way finishes | 100 |
| `AI_COMPARE` | `on` lets the owner run saved imports again under another profile, from the import report. Set it on `staging` only: every run asks a model and is billed | Off. The report is still there; it offers nothing to run |

A variable that has been set stays set on the Worker after it is removed from GitHub. To go back to a default, set the variable to the default's value and deploy.

### Comparing models

This is how the default profile is chosen (T2.11 in the [Phase 2 plan](phase-2-plan.md)). It is done on staging, with real cards, by the owner.

1. Once: add the variable `AI_COMPARE` with the value `on` to the `staging` GitHub environment, and deploy staging. Do not add it to `production`.
2. On staging, photograph twenty cards (Add, From photos), handwritten ones among them, and review and save each as you would at home. The photos stay in staging's bucket.
3. Open Manage, Import report. Each card says what you changed in review.
4. At the bottom, press "Run again with" for every profile, the one in use included. Twenty cards are started at a press; each run appears under its card as it finishes, and the page keeps itself up to date while any is under way.
5. Compare the "Run again with" lines under "Added up" with each other: changes for each import, how many were within minor fixes, amounts corrected without a warning, and the time taken. Do not set them against "As you saved them": your review began from one profile's draft, which flatters it.
6. To put the winner in use, choose it in Manage, "AI models", on each install. The numbers go into the plan.

Each run counts toward `AI_DAILY_IMPORTS` and the gateway's spend limit: twenty cards under three profiles is sixty runs, on top of the twenty imports themselves. A run that failed is tried again by pressing the same button. `GET /api/v1/imports/report`, opened in the browser, gives the same report as data.

### What an import costs

The import report and the AI log say what the AI cost, in Neurons (what Workers AI bills in) and in dollars. Each figure is worked out from the tokens every call read and wrote and the model's price on Workers AI's pricing page, which is how the gateway works out its own. A call whose tokens the service did not give is not counted, and the page says how many there were.

For T2.13 of the [Phase 2 plan](phase-2-plan.md), on staging, once this is deployed:

1. Open Manage, Import report. Under "Added up", "As you saved them" says what the household's own imports cost on average, and each "Run again with" line what an import cost under that set of models. The cards compared on 1 Dec 2026 are already there: their tokens were kept at the time.
2. Check one against the gateway. Pick one card in the report and note what it cost. In the Cloudflare dashboard, **AI** > **AI Gateway** > `default` > **Logs**, find that card's calls by their time (two or three: reading the card, writing it up, and suggesting organizers), and add up the cost the gateway gives each. The two should be close. Say if they are not: the likeliest cause is the pictures, which the pricing page does not say how it charges.
3. Send the cost of a card under the set in use, how many cards that was, and what the gateway said for the one checked. That figure goes into the plan in place of the estimate.

### Seeing the limits hold

Also for T2.13, on staging. Each one stops imports while it is set, so do them when nobody is importing.

**The daily limit.**

1. Set the variable `AI_DAILY_IMPORTS` to `2` in the `staging` GitHub environment, and deploy staging.
2. Paste three short recipes, one after another (Add, **Paste text**). The limit counts the last 24 hours, so if two imports have already asked a model today, the first fails at once.
3. The third should fail with "Today's allowance for importing with AI is used up", and the AI log should show no call for it.
4. Set `AI_DAILY_IMPORTS` back to `100` and deploy. Removing the variable does not unset it.

**The spend limit.** Staging and production share the `default` gateway, so test on a gateway of staging's own.

1. In **AI** > **AI Gateway**, create a gateway called `recipeflare-staging`. Under its **Settings** > **Spend limits**, add a rule for everything of $0.01.
2. Set the variable `AI_GATEWAY` to `recipeflare-staging` in the `staging` GitHub environment, and deploy staging.
3. Paste recipes, or press **Check the AI connection** on `/mock`, until a call is refused. A cent is a few cards. The gateway counts a call's cost after it finishes, so one or two may get through past the limit.
4. Note what came back: the check's words ("The service said: …"), or the import's row on the list, and the AI log's "Latest that failed". What should happen: the import fails at once saying the allowance is used up. Say if instead it says AI is busy and keeps trying: the app did not recognize the refusal, and its words are what is needed to fix that. Say too if nothing is ever refused after well past a cent: then a spend limit does not stop a Workers AI call, and the monthly cap is not there.
5. Raise the rule to staging's share of the month's budget, or delete it. Staging can keep its own gateway; the monthly limit on `default` is then production's alone.

### The gateway, once

After the first check has made the gateway, in the Cloudflare dashboard go to **AI** > **AI Gateway** and select `default`.

1. **Spend limit.** Go to **Settings** > **Spend limits** and add a rule: the amount the household is willing to spend on AI in a month, with no model or provider chosen, so that it covers everything. The plan's figure is $5. Past it, the gateway refuses calls until the month ends, and imports should fail saying the allowance is used up. The gateway counts what a call cost after it finishes, so it can go a little past the limit. Its documentation does not say that a rule covers Workers AI's own models, but on 2 Dec 2026 a rule did stop them on staging, and imports failed saying the allowance was used up ("Seeing the limits hold", above).
2. **Logs.** Open **Logs** and look at the entry for the check you ran. It should show the model, the tokens and the time, and no prompt or answer: the app asks the gateway not to keep them. If the prompt is there, turn log collection off under **Settings** > **Logs**, and say so in an issue, because the app's own request was not honored.

Staging and production share the `default` gateway and so share its spend limit. To give each its own, create two gateways and set `AI_GATEWAY` in each GitHub environment.

Workers AI's own free allowance is 10,000 Neurons a day for the account, staging and production together, and starts again at midnight UTC. The Workers Paid plan bills use beyond it; on the free plan calls fail once it is used up, and imports fail saying the allowance is used up. The import report says what a card costs, so how many cards a day fit in it is that figure into 10,000.

### On a computer

`pnpm dev`, the tests and the end-to-end run never reach a model and need no Cloudflare account: Workers AI has no local version, and a real call is billed. With `AI_MODE=stand-in` in `.dev.vars`, as `.dev.vars.example` has it, a scripted stand-in reads pasted text by a few simple rules, so the screens can be tried. It works on localhost only and is never set on a deployed Worker. To try a real model from a computer, take that line out, sign Wrangler in and start the Worker without `--local`:

```bash
pnpm exec wrangler dev
```

## The video fetcher

Importing a social-media video (Phase 3) runs yt-dlp and ffmpeg in a Cloudflare Container, the fetcher. Its image is `services/fetcher/Dockerfile`; Wrangler builds it with Docker at every deploy and pushes it to Cloudflare's own registry. The Worker starts it when it is asked for something and lets it sleep after two minutes with nothing to do. It needs the **Workers Paid** plan. Nothing runs anywhere else.

- **Deploys need Docker.** GitHub's runners have it. A deploy from GitHub fails if Docker is not running (`REQUIRE_FETCHER`), so the fetcher is never dropped by accident. A deploy without Docker and without that setting, as another household's may be, leaves the Container as it was, and on a first deploy there is none: the check below then says the fetcher is not running.
- **The deploy token** needed nothing new: the first deploy with the fetcher, to staging on 2 Dec 2026, built the image, pushed it to Cloudflare's registry and saw it ready with the token of step 1. The docs name a "Containers" permission; if a deploy ever fails on permissions while pushing the image, add **Account** > **Containers** > **Edit**.
- **The first deploy with it takes longer**, several minutes, while the image is built and pushed. The Worker goes live before the image does: for those minutes the check may say the fetcher did not start.
- **`pnpm dev`, the tests and the end-to-end run** never start it and need no Docker (`dev.enable_containers` is off in `wrangler.jsonc`). With `FETCHER_MODE=stand-in`, as `.dev.vars.example` has it and the end-to-end run sets it, a scripted stand-in answers instead, on localhost only, from the link alone: a video's post text holds a recipe; a link with `said` in it has its recipe only spoken, so it is listened to and its screen read; one with `refused` in it is turned away and kept as a link. Without the setting the check says the fetcher is not running.

### Check it after a deploy

Signed in as the owner, open `/mock` on the hostname. Under **Video fetcher**, paste a link to a post and press **Check the video fetcher**. It asks the fetcher what it can see of the post, and the platform's oEmbed what it says of it, both from Cloudflare's network and without downloading anything, and keeps nothing. The fetcher's answer says the site, the yt-dlp version, how long it took, how long the fetcher took to start if it was asleep, the post's own text (how long, how it starts and ends), whether there is audio and video, and which captions on the video yt-dlp can get. Or it says why the post could not be had, in yt-dlp's words. The oEmbed's answer says whether the platform answered and how much of the post's text it gave; YouTube's gives none. "Post text" is the words posted with the video; "captions on the video" are its subtitles.

### Measuring what the sites give it (T3.1)

This is the first task of Phase 3, and its numbers decide how much the rest can promise ([Phase 3 plan](phase-3-plan.md), decision 2). On staging, after the fetcher's first deploy:

1. Gather five links from each of TikTok, Instagram (Reels), YouTube (Shorts and full videos) and Facebook: recipes, as you would want to import them. Use public posts.
2. Check each on `/mock`. The first check after a few minutes' quiet starts the fetcher: note how long it says that took.
3. For each, note: the platform, whether it answered, where the recipe is (the post text, captions on the video, spoken, or written on screen), whether there is audio, whether the oEmbed line gave the post text, and, when it could not be had, the reason and yt-dlp's words.
4. Say what you found. The plan records it, and you decide what follows for a platform that mostly refuses.

A refusal is not tried again from somewhere else, as a recipe page's is not.

### What a video import reads (T3.5)

Once fetched, a video's captions are read from their file, its audio is listened to in ten-minute pieces by Whisper on Workers AI, its frames or pictures are read for the words on screen, and a model writes the recipe up from all of it. Review shows what it was written from, each part labeled, and marks with "check" every line that was only heard and every amount the video says otherwise. Listening costs 46.63 Neurons an audio minute, which the AI log and the import report count from the seconds heard; the gateway shows it as costing nothing, since a speech model reports no tokens.

To see it work on staging: import two videos from each platform whose recipe is only spoken or written on screen, not in the post text. Each should land in review written up. Say for each how close it was, and whether the lines marked "check" were the right ones.

### What a video import fetches (T3.4)

When a video's post text holds no recipe, the import fetches what the video has: its captions, or its audio when it has none, six frames, or a picture post's pictures. They are kept in R2 under `import-media/<import's id>/`, never served to the app, and deleted when the import is removed. Each deploy makes sure the bucket has a lifecycle rule, `import-media-7-days`, that deletes everything under `import-media/` after seven days.

To see it work on staging: import a TikTok, an Instagram Reel and a YouTube Short whose post text holds no recipe. Each should end on the list ready to review as a bookmark, saying what the video has was fetched. In the Cloudflare dashboard, **R2** > the staging bucket > `import-media/`, there is a folder for each import with its files: `subs.<language>.vtt` or `audio.mp3`, and `frame-1.jpg` to `frame-6.jpg`. The bucket's **Settings** show the rule `import-media-7-days`. An import's ID is in `/api/v1/imports`, opened in the browser.

**Instagram cookies.** Instagram answered the checks of T3.1 without a sign-in, so there are none. If it starts to refuse ("requires a log in", "login required"), make an Instagram account for this alone, never the household's own, sign in to it in a browser, export its cookies in the Netscape format, and add the whole file as the secret `INSTAGRAM_COOKIES` of the GitHub environment. Deploy; the fetcher uses them for Instagram links only, from its next start. That account may be flagged by Instagram; the build plan accepted that.

### What a video costs (T3.11)

The import report says, for each saved video, what its model calls took and cost, as for any import, and how long the fetcher's Container was up for it and the most that time cost. Each import keeps a record of what it asked the fetcher: how long each request took, from asking to the answer, a start included, and whether a Container answered at all. The report counts that time, then the two minutes the Container stays up with nothing to do before it sleeps, or the time until the import's next request when that came sooner. A request that reached no Container counts nothing.

The cost is worked out from the `basic` instance (a quarter of a vCPU, 1 GiB of memory, 4 GB of disk) and the prices on Cloudflare's Containers pricing page, read on 3 Dec 2026: memory and disk for every second the Container is up, CPU only for what it uses. The app cannot see what the CPU used, so it counts the whole quarter of a vCPU for every second at work: the figure is the most it can have cost. Workers Paid includes 25 GiB-hours of memory, 375 vCPU-minutes and 200 GB-hours of disk a month, which the figure does not take off: it is what the time would cost past them, and at a household's pace the bill for it is nothing. Two imports in the same minutes share the Container's waiting, and each is counted with all of it.

To measure it on staging, for T3.11 of the [Phase 3 plan](phase-3-plan.md):

1. Leave the app with no video import for five minutes, so the Container is asleep.
2. Import a video whose post text holds the recipe. Save it in review as you would.
3. Leave it five minutes again, then import a video of about a minute whose recipe is only spoken, so that it is downloaded, listened to and read. Save it.
4. Open Manage, Import report. Each of the two says what the AI took and cost, and how long the video fetcher was up and the most that cost. Send both lines and each video's length. They go into the plan in place of the estimate.

The docs read on 3 Dec 2026 do not say where the dashboard shows a Container's running time, so the app's figure is the one to read. The bill is the last word.

## Sending a link from a phone or by email

As well as pasting a link on Add, a phone can send one from the app it is in: an Android phone through its share sheet, an iPhone through a Shortcut. And any device can email one. Every way, the link becomes the same import as a pasted one, made by the member who sent it.

### Android: the share sheet (T3.7)

On an Android phone, the installed app is in the share sheet: a link shared to Recipeflare opens the shared page, which says what the link is (a TikTok, Instagram, YouTube or Facebook video, or a page on a named site), says when the household already has a recipe from it or an import of it is waiting in the list, and imports it only when **Import** is pressed. It needs the app installed from Chrome (the menu, **Add to home screen** or **Install app**); Firefox and the iPhone do not offer it, and the iPhone has the Shortcut instead (below).

An app installed before this change does not show in the share sheet until Chrome has read the new manifest, which it does when the app is opened, at most once a day. Removing the app and installing it again is quicker. Staging and production installed side by side are two entries with the same name; the one for staging opens on staging's hostname.

To check it on staging: share, each from its own app, a TikTok, an Instagram Reel, a YouTube video and a recipe page from a browser. Each should open the shared page with the right link and the right words for it; **Import** should take you to the list with the import there. Share one of them again after saving it: the page says the household already has it. Then open the shared page from a link on another site (`/add/shared?text=` followed by a link, typed in Chrome) and leave it: nothing should be imported.

### iPhone: the Shortcut (T3.8)

Safari has no share target, so an iPhone sends a link with a Shortcut, "Send to Recipeflare", in its share sheet. The Shortcut cannot sign in as a person does: it sends a **device token** that its member made in the app, and the import is that member's. A token can send a link to import and do nothing else; anything else it asks is refused. It has no end date: it lasts until its member removes it, or the owner disables its member.

**Once for each iPhone**, in the app on that phone, signed in as its member: **Manage** > **Your sign-in** > **iPhone Shortcut**, make a token named after the phone ("Ada's iPhone"), and **Copy** the `Authorization` header it shows. It is shown once: closing the sheet lets go of it. Then build the Shortcut, below, before copying anything else.

**On the iPhone**, in the Shortcuts app:

1. Press **+** to make a new Shortcut and name it "Send to Recipeflare".
2. In its details (the **i** or the name at the top), turn on **Show in Share Sheet**, and have it receive **URLs** and **Text**. If there is no input, have it stop.
3. Add **Get URLs from Input**, from the Shortcut Input.
4. Add **Get Item from List**, the **First Item**.
5. Add **Get Contents of URL**. Its URL is `https://` followed by the hostname and `/api/v1/imports`. Under **Show More**: **Method** POST; **Headers** `Authorization`, with what was copied (it starts `Bearer `); **Request Body** JSON, with two Text fields, `kind` set to `url` and `url` set to the Item from List.
6. Add **Get Dictionary Value**: the value for `status` in the Contents of URL.
7. Add **If** the Dictionary Value **has any value**: **Show Notification** "Sent to Recipeflare". **Otherwise**: **Show Notification** "Not sent. Open Recipeflare and paste the link on Add."

**While Access is still in front** of the hostname (steps 2 to 4 of the cutover), the Shortcut must get through Access as well: it also sends `CF-Access-Client-Id` and `CF-Access-Client-Secret`, the phone's Access service token ([its steps](#the-shortcut-through-access)). The Worker takes the request by its device token. Once Access is removed, take those two headers out of the Shortcut.

The Shortcut carries the token, so never share it or post it: a Shortcut shared from the phone takes its headers with it. A phone that is lost has its token removed on Your sign-in, from any device the member is signed in on, or the owner disables the member; either stops it at once.

**To check it** (staging first): share a TikTok, an Instagram Reel and a YouTube video, each from its own app (**Share**, then **More** or the iPhone's own share sheet, then **Send to Recipeflare**). Each should say "Sent to Recipeflare", and each should be on the list as that member's import. Then change one character of the token in the Shortcut and share again: it should say "Not sent", and nothing should be imported. Put the character back.

**If the header is not sent.** If every share says "Not sent" while the token is right, the Shortcut may not be sending its headers. Build it the other way instead, which needs no token: after step 4, add **URL Encode** on the Item from List, then a **Text** action holding `https://`, the hostname, `/add/shared?url=` and the URL-encoded text, then **Open URLs**. Sharing then opens the shared page in Safari, signed in as Safari is, and you press **Import** there. Say which way worked: the plan records it.

### Any device: email (T3.9)

A link mailed to the household's recipes address is imported in the sender's name. The Worker acts only on a message from a member's own address (the one the owner set for them on Members; a member who joined through Access keeps the one they signed in with) that Cloudflare found to pass DMARC, and takes the first link in its words. Anything else is rejected, with a reason the sender's mail server reports, and nothing is imported: a message from anyone else, a forwarded one, one with no link (a link in an attachment is not read), and one over 2 MiB. Nothing is sent back; the import is on the list.

**Once, in the Cloudflare dashboard**, on the domain the app's hostnames are in:

1. **Email** > **Email Routing**, and turn it on. Cloudflare adds the MX and SPF records it needs. **If the domain already receives mail somewhere else**, do not let it replace those MX records: read Cloudflare's Email Routing pages on subdomains first, and use one of those for the recipes address instead.
2. **Routing rules** > **Custom addresses** > **Create address**. Choose the address (decision 6's default is a `recipes` address), set the action to **Send to a Worker**, and choose the production Worker, `recipeflare`. To try it on staging first, make a second address the same way, sent to `recipeflare-staging`, and remove it afterwards.

Nothing in GitHub changes: the address and its route live only in Cloudflare, and the repository never names them.

**To check it**: from a member's phone, share a recipe page and a video to the Mail app, or paste their links into a new message, and send it to the address. Each should appear on the list as that member's import within a few seconds. Send one from an address that is not a member's: it should come back refused, and nothing should be imported. Forward a message with a link in it: it should come back refused too.

**On a computer**, with `pnpm dev` running, a message can be posted to the local Worker. Write the `Authentication-Results` line in by hand, as Email Routing would, and send it from `DEV_MEMBER_EMAIL`, after opening the app once so that you are a member:

```bash
printf 'Authentication-Results: mx.cloudflare.net; dmarc=pass\r\nFrom: you@example.com\r\nTo: recipes@example.com\r\nSubject: Soup\r\nMessage-ID: <1@example.com>\r\n\r\nhttps://kitchen.example.com/recipes/soup\r\n' | curl --request POST 'http://localhost:8787/cdn-cgi/local/email' --url-query 'from=you@example.com' --url-query 'to=recipes@example.com' --data-binary @-
```

## The Phase 3 gate run (T3.12)

The gate of Phase 3 is that TikTok, Instagram Reels and YouTube links each produce a draft that can be reviewed. [Decision 8 of the Phase 3 plan](phase-3-plan.md#9-decisions-for-the-owner) says how it is counted. It is run on production, by the people who will use the app.

**Not part of this run:** the three ways in, the Android share sheet, the iPhone Shortcut and email. On 3 Dec 2026 the owner moved their checks (T3.7, T3.8 and T3.9) to when Cloudflare Access is replaced by the app's own sign-in: they are step 6 of the cutover (T6.7), and the sections above on each are written for then.

### Before the run

1. **Deploy production** from `main` (see "Deploying"). It needs Docker, which GitHub's runners have. Then, signed in as the owner, open `/mock` on the production hostname and check the video fetcher with one link (see "The video fetcher", "Check it after a deploy"). The first check starts the Container.

### The run

1. Gather fifteen public posts with recipes, as you would want to import them:
   - five from TikTok;
   - five from Instagram Reels;
   - five from YouTube, with at least one Short and one full video.

   In each five, at least two must have a recipe that is not in the post text: it is only said, or only written on screen. Facebook is not part of the gate (decision 13). A post with no recipe at all may be among them: it should arrive as a bookmark.
2. Import them: paste each on Add.
3. For each, wait for it in the list, open its review, and fix it as you would fix a card. Then save it. A bookmark is saved as a link.
4. Leave the rest to the import report (below): it fills in the sheet. Note only what you had to work around; each workaround becomes an issue, as at Phase 2's gate.

**It passes** when each link reaches review as either:
- a draft you could save with the fixes you would make to a card;
- a bookmark, when the video has no recipe.

"The fixes you would make to a card" is Phase 2's decision 6: at most three lines or steps changed, and no wrong amount that review did not flag. As at Phase 2's gate, a few over that limit do not fail the run, once the workarounds it finds are fixed.

**If a platform mostly turns the Container away**, decision 2 applies. You are shown the numbers. That platform's links are read from their post text or kept as bookmarks, and the gate counts what the platform gives. Nothing goes round a refusal.

### The sheet

The import report fills it in. **Manage, Import report** has a **Videos** section once a video has been imported: every video, saved or not, newest first, with its platform, what it was read from (post text, captions, said, on screen, or nothing for a bookmark), how it reached review (a draft or a bookmark, saved or waiting in review, still importing, or failed and why; a bookmark says why it is one, in the words review gave) and what review changed, with "minor fixes" when there were changes and they were within them. Above the list each platform is counted: how many videos, drafts, bookmarks and failures, and how many of the saved drafts were within minor fixes.

**Copy as a table**, at the end of the section, copies all of it as a table to paste into a message, with an empty column for workarounds. It holds no links, only the platform, the recipe's title and what happened, because what is sent may end up in the repository, which is public. A link inside a title or a reason is written "[link]", and a title longer than 80 characters (a bookmark's title can be a whole post's text) is cut short. Fill in the workarounds, if any, and send it.

A video discarded in review leaves no trace, so do not discard one during the run: save it, or leave it waiting.

### Reading it

- **The Added up line** counts every kind of import, cards included; the Videos section counts videos alone.
- **The same report gives T3.11's figures.** A saved video's line under "Each import" says what the AI took and cost, and how long the fetcher was up and the most that cost; the Added up line averages the fetcher's time over the videos.

Send the table, the issues and the Added up line. The plan then records the gate.

**A bookmark passes only for a video with no recipe** (decision 8). Its why says whether that is so:
- "No recipe could be read from what was said and seen in the video, which is beside it": the video was read. Open it from the report, and check the words beside it against the video.
- "Nothing was said in the video, and no words were seen on screen": the video gave no words. Watch it: a recipe shown only in pictures, or in words on screen between the six frames that are read, is missed.
- "No recipe could be read from the post's text": only the post was read; there was nothing more to fetch.
- "The site turned the app away for this video", "The post can only be seen signed in" and the like: the video was never read, which decision 2 counts for its platform.

A bookmark saved before 11 Dec 2026 may say "Nothing in the post, its sound or its pictures could be read as a recipe", which covered the first two. Import it again to see which.

**The list is numbered as the table is**, newest first. A saved video opens its recipe, whose link opens the video; one waiting in review opens its review.

## The database

Each deploy applies any new database migrations before it uploads the code. The first deploy after the schema was added (T0.11) creates every table, the search index and its triggers, and 25 units.

- Migrations live in `apps/worker/migrations`, one folder each, and only ever move forward.
- The deploy log hides anything shaped like a Cloudflare resource ID in what Wrangler prints while migrating, because the log is public.
- To see which migrations a database has, with Wrangler signed in: `pnpm exec wrangler d1 migrations list DB --remote`, adding `--env staging` for staging.
- The search index can be rebuilt from its source table at any time. Do this after restoring a database:

  ```sql
  INSERT INTO recipes_fts (recipes_fts) VALUES ('rebuild');
  ```

- `wrangler d1 export` does not work on this database, because it has a full-text index. Backups are D1's Time Travel, which keeps 30 days.

### Undoing a bad migration

A migration cannot be rolled back by rolling back the code. Restore the database to the minute before the deploy began, with Wrangler signed in:

```bash
pnpm exec wrangler d1 time-travel restore DB --timestamp <time before the deploy, such as 2026-11-23T18:04:00Z>
```

Add `--env staging` for staging. Everything written after that time is lost, so do it promptly. Then roll the Worker back as described below, and rebuild the search index.

## Rolling back

In the Cloudflare dashboard, open the Worker, go to **Deployments**, and roll back to the previous version. This restores the code and static files at once.

A rollback does not undo a database migration. Migrations are written so that the previous release still works after them, which is what makes rolling back the code safe.

## Deploying from a computer

Not needed for normal work. With Wrangler signed in (`pnpm exec wrangler login`) and the same settings in the shell environment:

```bash
APP_HOSTNAME=<hostname> REQUIRE_HOSTNAME=true pnpm run deploy:staging
```

`pnpm run deploy --dry-run` builds and bundles without contacting Cloudflare. Use `pnpm run deploy`, not `pnpm deploy`, which is a different pnpm command.

## Cloudflare Access (optional)

An install can keep Cloudflare Access in front of the app, as ours did until the cutover: `AUTH_PROVIDERS` set to `access` (or left unset), or to `session,device,access` to have both. Access then decides who reaches the app at all, and the app makes a member of whoever it lets through.

### Two Access applications

One for each hostname, made before anything is served on it. In the Cloudflare dashboard:

1. Go to **Zero Trust** > **Access controls** > **Applications** and select **Create new application**.
2. Select **Self-hosted and private**, then **Add public hostname**, and enter the hostname.
3. Under **Access policies**, add an Allow policy that includes the household's email addresses. One reusable policy can serve both applications.
4. Set **Session Duration** to one month.
5. Select **Create**.
6. Open the application again, go to **Additional settings**, and copy the **Application Audience (AUD) Tag**. Each application has its own.

Use this hostname-based kind of application. Do not use the **Access** tab on the Worker itself: that kind rejects WebSocket connections, which the live shopping lists of the build plan's Phase 4 would need.

Then, once for the account:

- Go to **Zero Trust** > **Access controls** > **Access settings** and set the global session duration to one month, so that phones are not sent back to the login page every day.
- Go to **Zero Trust** > **Settings** and note the team name. The team domain is `https://<team-name>.cloudflareaccess.com`.

In each GitHub environment, add the **environment secrets** `ACCESS_TEAM_DOMAIN` (the team domain, in full, starting with `https://`; the same in both) and `ACCESS_AUD` (the AUD tag of that environment's application). If every request answers "Sign-in is not set up on this server", one of them is missing.

### Members, with Access

Whoever the Access policy lets in is a member.

- **The first person to sign in becomes the owner**, and that sign-in creates the household. On a new install, sign in yourself before sharing the address.
- Anyone else Access lets in becomes a member the first time they open the app. Their name starts as the first part of their email address, and that address is the one their emailed links must come from.
- To stop new people becoming members by themselves, add an environment **variable** named `AUTH_AUTO_ENROLL` with the value `false` to the GitHub environment, and deploy. The first person still becomes the owner. Set it to `true` and deploy to turn it back on.
- Removing someone from the Access policy stops them signing in. Their recipes stay.

**How long a sign-in lasts** is Access's to decide: 24 hours unless the Access application's **Session Duration** says otherwise. When it runs out, the app shows the band, and its "Sign in again" goes to Access's sign-in page and back (in a new tab while the page holds work that exists nowhere else). With passkeys on behind Access, a device that Access turned away still gets Access's link: only Access lets it through.

### The Shortcut through Access

Access stops a Shortcut that sends only a device token, so behind Access an iPhone's Shortcut also carries an Access **service token** made for that one phone.

**Once for each iPhone**, in the Cloudflare dashboard:

1. **Zero Trust** > **Access controls** > **Service credentials** > **Service Tokens** > **Create Service Token**. Name it after the phone ("Ada's iPhone"), and set **Service Token Duration** to one year. Copy the **Client ID** and the **Client Secret** now: the secret is shown once. Keep both off the repository, and out of chat and email.
2. **Access controls** > **Applications**, open the application for the hostname the phone will send to, **Policies**, and add a policy whose **Action** is **Service Auth**, including that service token (selector **Service Token**). One Service Auth policy can include every phone's token. Do not add the token to the Allow policy: Access only lets a service token through a Service Auth policy, and otherwise asks it to sign in.
3. **Notifications** > **Add** > **Expiring Access Service Token**, so that you hear a week before a token runs out. Refreshing a token from its page gives it another year with the same Client ID and secret.

In the Shortcut's **Get Contents of URL**, add the headers `CF-Access-Client-Id`, with the Client ID, and `CF-Access-Client-Secret`, with the Client Secret. With `device` in `AUTH_PROVIDERS`, the `Authorization` header says whose import it is. Without it (`AUTH_PROVIDERS` unset, or `access` alone), the service token says so instead: add the GitHub environment secret `ACCESS_SERVICE_TOKENS`, a JSON object from each phone's Client ID to the email address its member signs in with (`{"<client id>.access": "<member's address>"}`), and deploy. A phone left out of it, or one whose member is disabled, is refused, and its member must have signed in to the app once: a token never makes a member. If every request then answers "Sign-in is not set up on this server", that secret is not a JSON object of Client IDs and email addresses.

### A device that cannot sign in again

Before 1 Dec 2026 the app kept on a device got in the way of signing in again through Access: pressing "Sign in again" came straight back to the app, still signed out. A device that still has that copy and whose sign-in has run out cannot fetch the fixed one. Remove the site's stored data on that device once, then open the app and sign in:

- **iPhone or iPad, Safari:** Settings, Apps, Safari, Advanced, Website Data. Find the app's address and delete it.
- **Android, Chrome:** the padlock or sliders beside the address, Site settings, then delete the data.
- **A computer:** the site's settings in the browser, then clear its data.

This removes the device's offline copy of the app and of the recipes, which it fetches again by itself. It also removes any photographed cards on that device that have not been imported yet: import them first if the device can still send. Nothing on the server is touched. A device that is still signed in needs none of this: it takes the fixed copy the next time the app is opened.

## Other installs

A household that installs its own copy runs the same `pnpm run deploy` through Workers Builds, with no hostname set. Its Worker is then served on its `workers.dev` address. It signs in as this one does, with `AUTH_PROVIDERS` and `SETUP_SECRET` set as Worker secrets; packaging that path so that the Deploy button asks for them is Phase 6.
