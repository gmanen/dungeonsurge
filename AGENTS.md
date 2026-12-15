# Agent instructions

Dungeon Surge is a dungeon-crawler with turn-based hex combat, job trees,
crafting and a living dungeon. This repo is built mostly by coding agents;
Guillaume owns design decisions, playtesting and taste.

## Read first

- `docs/design/README.md`: the design, one file per system.
- `docs/design/00-decisions-log.md`: decisions D1 onward. Don't contradict a
  decision. If a task seems to need that, stop and ask.
- `docs/design/12-milestones-and-roadmap.md`: what the current milestone
  includes and, as important, what it excludes.

Current milestone: **M1, combat sandbox** (M0, foundations, is this setup).

## Layout

| Path               | What                                                                                |
| ------------------ | ----------------------------------------------------------------------------------- |
| `packages/core`    | Pure rules core: no DOM, no rendering, no I/O. Deterministic.                       |
| `packages/content` | Game data (`data/*.json`), Zod schemas, cross-file validation, loader.              |
| `apps/client`      | Vite + PixiJS browser client. Renders core state and sends commands; no rules here. |
| `docs/design`      | Design docs split from the GDD.                                                     |

## Rules

1. **Rule lists are data, never code.** Jobs, skills, stats, slots, rarities,
   affixes, items, monsters, tuning numbers (loadout limit, elite thresholds...)
   live in `packages/content/data`. Code reads them by id. Never hard-code a list
   of job ids, stat names or similar in `core` or `client`.
2. **Adding a kind of data** means: a Zod schema in `schemas.ts`, cross-file
   checks in `validate.ts`, and a mutation test in `content.test.ts` that proves
   the new check fires.
3. **Determinism.** Never use `Math.random()` or `Date.now()` in `core`. Take an
   `Rng` (`createRng(seed)`) and pass it down. Same seed and inputs, same result.
4. **Core stays pure.** `core` must not import from `client`, the DOM, Pixi or
   Node APIs. State must be serialisable (plain objects, no classes with hidden
   state), for saves and future server validation (D1).
5. **Keep combat model-agnostic where cheap (D17).** Describe skills by target,
   range, area, cooldown and scaled attributes, so a different combat client
   could reuse them.
6. **Tests with every rule.** Each combat or progression rule gets a Vitest test
   that states it in game terms ("a spear hits two hexes away").
7. **Small changes.** One task, one focused PR. Update the matching design doc
   if behaviour or data shape changes; record new decisions in the decisions log
   only when Guillaume made them.

## Commands

```sh
pnpm install
pnpm check             # everything CI runs: format, types, data, tests, build
pnpm test              # Vitest, all packages
pnpm validate:content  # data checks with readable messages
pnpm dev               # client at http://localhost:5173
pnpm format            # Prettier
```

Run `pnpm check` before you push. CI runs the same.
