# Architecture

How the code is organised and the contracts between its parts. Read this
before changing anything in `packages/core`.

## Packages

```
packages/content   game data (JSON) + schemas + validation + lookups
        ^
packages/core      rules: combat engine, character builds, AI, simulation
        ^
apps/client        browser UI: renders state, sends commands
```

Dependencies only point up this list. `content` knows nothing about rules,
`core` knows nothing about rendering.

## Content (`packages/content`)

| Path                            | What                                                                                      |
| ------------------------------- | ----------------------------------------------------------------------------------------- |
| `data/*.json`                   | One file per rule list. The single source of truth for numbers and lists.                 |
| `src/schemas/<area>.ts`         | Zod schema and types for an area (skills, gear, monsters...).                             |
| `src/validate/<area>.ts`        | Cross-file checks for an area, as a `Checker`. Registered in `validate/index.ts`.         |
| `src/lookup.ts`                 | `indexContent(content)`: maps by id, cached.                                              |
| `src/jobs.ts`, `src/scaling.ts` | Pure helpers that only need data (job ancestors, stat patterns, skill attribute scaling). |
| `test/helpers.ts`               | `issuesFor(mutate)`: prove a validation check fires.                                      |

Adding a data file: JSON in `data/`, schema in `schemas/`, key in
`ContentSchema` and `rawContent`, id set in `validate/context.ts`, checker, and
a mutation test.

## Combat (`packages/core/src/combat`)

The contract is in `types.ts`. In short:

- **`CombatState`** is plain JSON. It holds the arena, every `Unit`, the turn
  order, whose turn it is and the random generator's state.
- **`applyCommand(content, state, command)`** is the only way a fight
  advances. It returns a new state and the list of **`CombatEvent`s** that
  happened, or `{ ok: false, error }` with a sentence for the player. It never
  modifies its input, and the same input always gives the same output.
- **Commands**: `move`, `attack`, `skill`, `endTurn`, always for the unit
  whose turn it is.
- **Queries** for UI and AI: `currentUnit`, `reachableHexes`, `attackTargets`,
  `skillTargets`, `skillArea`, `skillBlocker`, plus the helpers in `query.ts`.
- **`UnitSpec`** is the engine's only input about a unit. The engine never
  reads jobs or gear; `character/build.ts` turns a `CharacterBuild` into a
  `UnitSpec`, and `encounter/monster.ts` does the same for monsters.

| File          | What                                                                                              |
| ------------- | ------------------------------------------------------------------------------------------------- |
| `types.ts`    | State, units, commands, events. Change with care: the client and AI depend on it.                 |
| `formulas.ts` | Every formula (HP, movement, hit chance, damage...). Coefficients come from `rules.json`.         |
| `engine.ts`   | `createCombat`, `applyCommand`, rounds and turns, move and attack commands.                       |
| `attack.ts`   | `weaponStrike`: hit roll, crit, damage, gear on-hit effects.                                      |
| `effects.ts`  | Primitives that change the fight and emit events: damage, heal, status, terrain, push, resources. |
| `skills.ts`   | Skill targeting, areas and resolution.                                                            |
| `query.ts`    | Read-only helpers: units, line of sight, walking distances.                                       |

Rules inside the engine receive a `Ctx` (`context.ts`): a private mutable copy
of the state, the seeded `rng` and the `events` list. Mutate `ctx.state`
through the primitives in `effects.ts` so that every change emits its event.

Turn structure: each round, standing units act once in initiative order
(AGI plus a roll). A turn is movement (splittable) plus
`rules.combat.actionsPerTurn` actions. Statuses count down at the end of their
bearer's turn; terrain counts down at the start of each round; a skill's
cooldown counts the user's own turns (1 = every turn).

## Other core modules

| Path                 | What                                                                                                                                    |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `character/build.ts` | `buildUnitSpec`, `validateBuild`, `jobPoints`.                                                                                          |
| `encounter/`         | `monsterUnitSpec` (with elites, D14) and `encounterSetup`: an encounter from data + a party of builds -> `CombatSetup`.                 |
| `ai/index.ts`        | `chooseCommand(content, state)`: the command an AI-controlled unit takes. Deterministic, always legal, always ends its turn eventually. |
| `sim/index.ts`       | `simulateFight`: a whole fight played by the AI, headless.                                                                              |
| `test/helpers.ts`    | `startFight`, `spec`, `act`, `refusal`, `turnOf`, `sureContent` (no misses, no crits).                                                  |

## Client (`apps/client`)

Holds the current `CombatState`, calls the queries to show what is possible,
sends commands through `applyCommand` and animates the returned events. It
contains no game rules: if the client needs to know something about the
rules, add a query to `core`.
