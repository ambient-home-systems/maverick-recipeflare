# Maverick Recipeflare

A household recipe app that runs on Cloudflare: recipes, cook mode, AI import from photos of recipe cards, web pages and social-media videos, meal planning and shopping lists. Recipeflare for short.

**Status:** Phases 0 to 3 are complete. Phase 0 is foundations and design. Phase 1 is core recipes: typed in with their photos, searched, filtered, edited, cooked from and imported from a link, on a phone that installs the app and opens it offline. Phase 2 is AI import from photographed cards and pasted text. Phase 3 is import from TikTok, Instagram and YouTube videos. Its gate passed on 12 Dec 2026.

- [Build plan](docs/build-plan.md): scope, AI import pipeline, architecture, roadmap, decisions and risks.
- [Implementation plan](docs/implementation-plan.md): Phases 0 and 1 in detail, with the data model and the task list.
- [Phase 2 plan](docs/phase-2-plan.md): AI import from photos and pasted text. Complete.
- [Phase 3 plan](docs/phase-3-plan.md): import from social-media videos, through the video fetcher in a Cloudflare Container. Complete.
- [Phase 5 plan](docs/phase-5-plan.md): household extras, from favourites to export. For the owner's approval.
- [Feature spec](docs/feature-spec.md): how the Phase 1 screens behave.
- [Operations](docs/operations.md): how it is deployed and the one-time setup.

## Development

Needs Node 22.12 or later and pnpm 10.

```bash
pnpm install
```

```bash
pnpm dev
```

Then open `http://localhost:5173`. The mock screens are at `http://localhost:5173/mock`. See [CLAUDE.md](CLAUDE.md) for the other commands and the project's rules.

## License

[AGPL-3.0-only](LICENSE). Anyone who runs a modified copy as a network service must offer that copy's source to its users.
