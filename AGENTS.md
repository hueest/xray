# AGENTS.md

## Quality gates

- `pnpm run format`: format the whole repo first
- `pnpm run lint`: run oxlint with type-checking repo-wide
- `pnpm run typecheck`: run additional type-checks not covered by oxlint
- `pnpm run test`: run vitest
- `pnpm run build`: confirm apps and packages build cleanly

## Where the docs live

The root keeps `README.md`, `AGENTS.md`, `DESIGN.md`, and the `CLAUDE.md` symlink. Internal decision records live in `docs/adr/`, and public docs live as website pages under `apps/website/src/content/docs/`:

| Doc                     | Path                                            | Skill             |
| ----------------------- | ----------------------------------------------- | ----------------- |
| Design system           | `DESIGN.md`                                     | -                 |
| Decision records (ADRs) | `docs/adr/NNNN-*.md`                            | `grill-with-docs` |
| Domain glossary         | `apps/website/src/content/docs/glossary.md`     | `grill-with-docs` |
| Architecture map        | `apps/website/src/content/docs/architecture.md` | -                 |
| Roadmap                 | `apps/website/src/content/docs/roadmap.md`      | -                 |

ADRs and website content use lowercase-kebab filenames. Website pages are public-facing: keep their tone public and their links site-relative or pointing to `github.com/hueest/xray`.

## Skill-flow overrides

- **`grill-with-docs`:** The glossary lives at `apps/website/src/content/docs/glossary.md` (overriding the root default), and decision records live in `docs/adr/`. Sharpen domain terms in the glossary page.

## Design work and ADRs

Design intent lives in the roadmap. When work ships, record load-bearing decisions in `docs/adr/` and update the architecture page. Do not create a separate plans directory.
