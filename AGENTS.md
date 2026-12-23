# Agent instructions

Dungeon Surge is a dungeon-crawler with action combat, job trees,
crafting and a living dungeon. This repo is built mostly by coding agents;
Guillaume owns design decisions, playtesting and taste.

## Read first

- `docs/design/README.md`: the design, one file per system.
- `docs/design/00-decisions-log.md`: decisions D1 onward. Don't contradict a
  decision. If a task seems to need that, stop and ask.
- `docs/design/12-milestones-and-roadmap.md`: what the current milestone
  includes and, as important, what it excludes.
- `docs/architecture.md`: how the code is organised and the contracts between
  its parts (combat state, input, events).
- `docs/art/style-guide.md`: what the game looks like (animated film, dark in the
  dungeon, light in the city). Read it before making anything visible.
- `docs/art/anime-characters.md`: how characters and equipment are modelled,
  painted and shaded. Read it before changing how they look.

Current milestone: **M1, combat sandbox** (M0, foundations, is this setup).

## Layout

| Path               | What                                                                                                |
| ------------------ | --------------------------------------------------------------------------------------------------- |
| `packages/content` | Game data (`data/*.json`), Zod schemas, cross-file validation, lookups.                             |
| `packages/core`    | Pure rules: combat engine, character builds, AI, simulation. Deterministic.                         |
| `apps/client`      | Vite + three.js browser client (isometric 3D). Draws core state and passes on input; no rules here. |
| `docs/design`      | Design docs split from the GDD.                                                                     |

## Rules

1. **Rule lists are data, never code.** Jobs, skills, stats, slots, rarities,
   affixes, items, monsters, tuning numbers (loadout limit, elite thresholds...)
   live in `packages/content/data`. Code reads them by id. Never hard-code a list
   of job ids, stat names or similar in `core` or `client`.
2. **Adding a kind of data** means: a Zod schema in `schemas/<area>.ts`,
   cross-file checks in `validate/<area>.ts`, and a mutation test (see
   `issuesFor` in `packages/content/test/helpers.ts`) that proves the new check
   fires.
3. **Determinism.** Never use `Math.random()` or `Date.now()` in `core`. Take an
   `Rng` (`createRng(seed)`) and pass it down. Same seed and inputs, same result.
4. **Core stays pure.** `core` must not import from `client`, the DOM, three.js or
   Node APIs. State must be serialisable (plain objects, no classes with hidden
   state), for saves and future server validation (D1). A fight changes only
   through `stepCombat`, and every change emits a `CombatEvent`.
5. **One combat (D36).** Fights are fully action, everywhere. Skills are moves
   described in data (shape, reach, power, cooldown, statuses); nothing in code
   names a skill, a status or a monster.
6. **Tests with every rule.** Each combat or progression rule gets a Vitest test
   that states it in game terms ("a blow passes through a dodge"). Use the helpers
   in `packages/core/test/combat/helpers.ts`.
7. **Errors the player sees are sentences.** A refused command or an illegal
   build explains itself in plain words ("Brakk can't wear the Leather Cap.").
8. **Small changes.** One task, one focused PR. Update the matching design doc
   if behaviour or data shape changes; record new decisions in the decisions log
   only when Guillaume made them.

## Commands

```sh
pnpm install
pnpm check             # everything CI runs: format, types, data, tests, build
pnpm test              # Vitest, all packages
pnpm validate:content  # data checks with readable messages
pnpm content:apply f   # writes drafts from the data editor into data/ (docs/architecture.md)
pnpm dev               # client at http://localhost:5173
pnpm format            # Prettier
```

Run `pnpm check` before you push. CI runs the same.
