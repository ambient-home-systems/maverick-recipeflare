# Fetch agent

Placeholder, to be replaced in Phase 3.

The build plan first put the video downloader (yt-dlp and ffmpeg) in an agent on a home server. On 2 Dec 2026 the owner decided that nothing may depend on something installed at home: the downloader runs in a Cloudflare Container instead, from `services/fetcher/`, which replaces this folder. See "The fetcher" in the [Phase 3 plan](../../docs/phase-3-plan.md).
