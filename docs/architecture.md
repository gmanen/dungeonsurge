# Architecture

How the code is organised and the contracts between its parts. Read this
before changing anything in `packages/core`.

## Packages

```
packages/content   game data (JSON) + schemas + validation + lookups
        ^
packages/core      rules: combat engine, character builds, encounters, AI, simulation
        ^
apps/client        browser UI: renders state, sends commands
packages/sim       `pnpm sim`: fights on autoplay, printed as a balance report
```

Dependencies only point up this list. `content` knows nothing about rules,
`core` knows nothing about rendering or the terminal. `client` and `sim` are
two front ends of the same `core`; neither depends on the other.

## Content (`packages/content`)

| Path                            | What                                                                                      |
| ------------------------------- | ----------------------------------------------------------------------------------------- |
| `data/*.json`                   | One file per rule list. The single source of truth for numbers and lists.                 |
| `src/schemas/<area>.ts`         | Zod schema and types for an area (skills, gear, monsters...).                             |
| `src/validate/<area>.ts`        | Cross-file checks for an area, as a `Checker`. Registered in `validate/index.ts`.         |
| `src/lookup.ts`                 | `indexContent(content)`: maps by id, cached.                                              |
| `src/jobs.ts`, `src/scaling.ts` | Pure helpers that only need data (job ancestors, stat patterns, skill attribute scaling). |
| `test/helpers.ts`               | `issuesFor(mutate)`: prove a validation check fires.                                      |

The data files, each under the same key in `Content`:

| File              | What                                                                                                     |
| ----------------- | -------------------------------------------------------------------------------------------------------- |
| `stats.json`      | The six stats.                                                                                           |
| `rarities.json`   | Item rarities and their affix counts.                                                                    |
| `slots.json`      | Equipment slots.                                                                                         |
| `jobs.json`       | The job tree.                                                                                            |
| `skills.json`     | Every skill: active (`targeting` + `effects`), passive (`passive` rules) or reaction (`reaction`).       |
| `resources.json`  | Job resources (momentum, devotion): name, colour and description of the ids that skills build and spend. |
| `statuses.json`   | Temporary conditions on a unit: `polarity`, yes-or-no `flags` (root, stun, taunt, hidden) and `rules`.   |
| `terrains.json`   | Temporary ground: what it does to who enters or stays, its move cost, how two terrains react.            |
| `affixes.json`    | Item affixes.                                                                                            |
| `items.json`      | Item bases.                                                                                              |
| `monsters.json`   | Monster kinds: stats, attack, skills and the AI profile they play.                                       |
| `encounters.json` | Fights: map, player starts, monsters and elites (D14), recommended party level.                          |
| `presets.json`    | Ready-made character builds.                                                                             |
| `parties.json`    | Parties of four presets.                                                                                 |
| `rules.json`      | Tuning numbers: combat coefficients, loadout limit, elite bonuses...                                     |

Adding a data file: JSON in `data/`, schema in `schemas/`, key in
`ContentSchema` and `rawContent`, map in `lookup.ts`, id set in
`validate/context.ts`, duplicate-id check in `validate/basics.ts`, checker,
and a mutation test.

## Combat (`packages/core/src/combat`)

The contract is in `types.ts`. In short:

- **`CombatState`** is plain JSON. It holds the arena (walls and temporary
  terrain), every `Unit`, the turn order, whose turn it is and the random
  generator's state.
- **`applyCommand(content, state, command)`** is the only way a fight
  advances. It returns a new state and the list of **`CombatEvent`s** that
  happened, or `{ ok: false, error }` with a sentence for the player. It never
  modifies its input, and the same input always gives the same output.
- **Commands**: `move`, `attack`, `skill`, `endTurn`, always for the unit
  whose turn it is.
- **`UnitSpec`** is the engine's only input about a unit. The engine never
  reads jobs or gear; `character/build.ts` turns a `CharacterBuild` into a
  `UnitSpec`, and `encounter/monster.ts` does the same for monsters.

| File               | What                                                                                                                                                             |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `types.ts`         | State, units, commands, events. Change with care: the client and AI depend on it.                                                                                |
| `formulas.ts`      | Every formula (HP, movement, hit chance, damage, facing arcs...). Coefficients come from `rules.json`.                                                           |
| `engine.ts`        | `createCombat`, `applyCommand`, rounds and turns, the move and attack commands, and their queries.                                                               |
| `movement.ts`      | `travel`: a unit moves hex by hex, so the ground can act on it and stop it. `dashPath`: where a skill's dash runs.                                               |
| `attack.ts`        | `weaponStrike`: hit roll, crit, flank and resource bonuses, block and guard reactions, damage, on-hit effects and coatings. `strikeEstimate` predicts it.        |
| `skills.ts`        | Using an active skill: `skillBlocker`, `skillTargets`, `skillArea`, and the checks before it resolves.                                                           |
| `triggers.ts`      | `triggerHolds`: the conditions a companion skill carries (D23), evaluated for one user and one target.                                                           |
| `skill-effects.ts` | What a skill does: its `effects` from the data worked out into numbers (`skillSummary`, also for tooltips), then applied in order.                               |
| `statuses.ts`      | What the statuses on a unit do, read from `statuses.json`: damage multipliers, hit chance, `effectiveMovement`.                                                  |
| `passives.ts`      | What learned passives and reactions do, read from `skills.json`: max HP, resource pools (`unitResources`), guard zones, terrain bonuses.                         |
| `effects.ts`       | Primitives that change the fight and emit events: damage, heal, mana, resources, statuses, terrain, entering a hex, pushes.                                      |
| `query.ts`         | Read-only helpers: units, `canTarget` (hidden, taunt), line of sight, `stepCost`, walking distances (`walkDistances`, `walkField`) and the arena as `arenaGrid`. |
| `context.ts`       | `Ctx`, what rule code works with while one command resolves.                                                                                                     |

Nothing in these files names a skill, a status, a terrain or a job. A skill is
a list of effects (`strike`, `damage`, `heal`, `status`, `cleanse`, `terrain`,
`push`, `dash`, `gainResource`, `spendResource`) whose numbers are named attributes
that scale with the skill's level; a status is flags and rules; a passive is a
list of rules. New content is new data; a new _kind_ of effect or rule is a
schema entry, a case in the matching file above, and a test.

Rules inside the engine receive a `Ctx`: a private mutable copy of the state,
the seeded `rng`, the `events` list and `acting`, the unit whose turn is in
progress. Mutate `ctx.state` through the primitives in `effects.ts` so that
every change emits its event.

### Turn rules

- Each round, standing units act once in initiative order (AGI plus a roll).
  A turn is movement (splittable) plus `rules.combat.actionsPerTurn` actions.
- **Start of a turn**: cooldowns tick and mana comes back, then the ground the
  unit stands on and its damage-over-time statuses act. A unit downed by that,
  or stunned, does not get to act: its turn ends at once.
- **A move can stop short.** The unit walks hex by hex; each hex entered turns
  it that way, lets the terrain there act and reveals hidden enemies next to
  it. Downed, stunned or rooted on the way, it stops where it is. A `move`
  therefore emits one `moved` event per stretch walked, each followed by what
  its last hex set off, and the unit may not end on the hex it was sent to.
- **A turn can end without `endTurn`.** A command that leaves the acting unit
  stunned or downed (charged ground, a guard's counter, a fire it walked into)
  ends its turn, and the next unit's begins within the same `applyCommand`.
  Callers must read `state.turn` after every command instead of counting.
- **Statuses** count down at the end of their bearer's turn, so "1 turn"
  covers one full turn. A status a unit gains during its own turn does not
  count that turn: it lasts its full length after it. Applying a status a unit
  already carries refreshes it; it does not stack. A change of statuses on the
  acting unit takes effect at once (a slow takes movement, a stun the turn).
- **Terrain** counts down at the start of each round. Stepping onto difficult
  ground costs its `moveCost`; of two equally short ways, a walk takes the one
  crossing less terrain. New terrain replaces old unless the two react
  (`terrains.json`).
- **Cooldowns** count the user's own turns (1 = every turn). Reactions (block,
  guard) fire on their own and go on cooldown the same way.
- **Facing**: a unit faces where it last walked, struck or aimed a skill (the
  centre of the arena at the start). A strike lands in its target's front,
  flank or rear (`rules.combat.facing`); passives and skills read the arc, and
  a block only works from the front.
- **Hidden and taunted**: a hidden unit cannot be aimed at until it acts or an
  enemy steps next to it. A taunted unit can only aim at its taunter.
- **Job resources** start a fight empty. What builds and spends them is data:
  momentum grows per hex walked with a `move` and is spent by the next weapon
  strike that hits; devotion grows per heal that restores HP.

### Leader and companions

The player plays one character; the AI plays its companions (D21 to D27).
All of it is data and plain state:

- **`UnitSpec.role`**: `"leader"` for the player's own character, `"companion"`
  for a character the AI plays. `buildUnitSpec` sets it from the build: a build
  whose first job is a companion job (`holder: "companion"` in `jobs.json`) is
  a companion. Monsters, and test units made without a role, have none.
- **`isPlayerControlled(unit)`** is true for the leader only. The client waits
  for the player on those turns and lets `chooseCommand` play every other one.
- **Losing (D25).** The players' side is beaten when it has leaders and none
  stands, whatever its companions still do. A side without leaders fights to
  the last unit, as monsters do.
- **`state.focus`**: the enemy a leader last aimed an attack or a skill at.
  `leaderFocus(state)` reads it (nobody once that enemy is down);
  `leaderOf(state, unit)` gives the standing leader of a unit's side.
- **Triggers (D23).** An active skill may carry `trigger`: a list of
  conditions from `TriggerConditionSchema` (`targetHasStatus`, `targetHpBelow`,
  `targetIsLeader`, `targetAdjacentToLeader`, `targetThreatensLeader`,
  `targetIsLeaderFocus`, `targetOnTerrain`, `leaderIsRanged`). `triggers.ts`
  evaluates them and `skillTargets` only offers the hexes where all of them
  hold, so a trigger is a rule of the skill, not a hint for the AI: nobody can
  use the skill when it does not hold. A new condition is a schema entry, a
  check in `validate/skills.ts`, a case in `triggers.ts` and a test.
- **Rules in order.** A companion's `loadout` is its list of rules, first one
  first. The numbers companions read the fight with are in `rules.companions`.
- **Reactions for someone else.** The `intercept` reaction (a companion steps
  in and takes a strike aimed at its leader) announces itself with a `reacted`
  event whose `protects` names the unit it was for.
- **Parties.** A party in `parties.json` is a `leader` and its `companions`;
  `partyMembers(party)` and `partyBuilds(content, id)` give them in that order.

### Queries

For the UI and the AI, all exported from `@dungeonsurge/core`. Each agrees
with what the matching command then does.

- Whose turn: `currentUnit`, `isPlayerControlled`, `leaderOf`, `leaderFocus`.
- Moving: `reachableHexes`, `pathTo`, `effectiveMovement`, `stepCost`,
  `walkDistances`, `walkField`.
- Attacking: `attackBlocker`, `attackTargets`, `canAttack`, `canTarget`,
  `strikeHitChance`, `strikeEstimate` (with `withBlock` to count a ready
  shield), `blockShare`.
- Skills: `skillBlocker`, `skillTargets`, `skillArea`, `skillSummary`,
  `damageEstimate`, `dashPath`, `triggerHolds`.
- Units: `unitResources`, `resourceMax`, `isHidden`, `tauntedBy`,
  `hasStatusFlag`, `hasLineOfSight`.

`arenaGrid(arena)` numbers the hexes of an arena so that answers fit in flat
arrays, and remembers line of sight. It is built once per arena shape and is
not part of the state.

## Characters (`packages/core/src/character`)

| File       | What                                                                                                                                                                           |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `build.ts` | `validateBuild` lists everything wrong with a `CharacterBuild`, in words for the player. `buildUnitSpec` derives the unit that fights. `jobPoints`, `knownSkills`.             |
| `edit.ts`  | Changing a build step by step, for the setup screen: `emptyBuild`, `withLevel`, `withJob`, `withSkillPoint`, `withItem`... and `...Options` that say what is possible and why. |
| `rules.ts` | The single rules of building (points, prerequisites, evolutions, loadout, slots). `build.ts` and `edit.ts` both read them, so they agree. Internal: not exported.              |

A companion's build has the same shape as the player's character: one
companion job, points in that job's small tree, a loadout and gear (D24, D27).
`emptyBuild` takes a companion `job`; `jobOptions` lists the jobs of the
build's own kind; `validateBuild` and the edits refuse a player job on a
companion and a companion job on the player's character.

Every edit is pure: it returns `{ ok: true, build }` with a new build or
`{ ok: false, error }` with a sentence. From a legal build, every accepted
edit gives a legal build.

## Encounters (`packages/core/src/encounter`)

`monsterUnitSpec` (with elites: a name, extra skills and the bonuses in
`rules.elite`, D14), `partyBuilds`, and `encounterSetup`: an encounter from
the data plus a party of builds gives the `CombatSetup` for `createCombat`.

## AI (`packages/core/src/ai`)

`chooseCommand(content, state)` gives the command of the unit whose turn it
is: monsters, and characters on autoplay. It is deterministic (it never rolls
dice and never touches the state), always legal, and always ends its turn.

| File           | What                                                                                                                                                                |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `index.ts`     | `chooseCommand`.                                                                                                                                                    |
| `profiles.ts`  | How a kind of unit weighs its options: rusher, kiter, ambusher, support for monsters (`monsters.json`), fighter, skirmisher, healer for characters, from the build. |
| `skills.ts`    | Reads a skill from its data: who it helps or hurts, its reach and area, its cost, and its effects as numbers for this unit (`skillSummary`).                        |
| `situation.ts` | What the unit knows when it chooses: who it may aim at, how far everyone really is, where it can walk and what the walk would cost and build.                       |
| `value.ts`     | What one use of a skill or one attack is worth, in hit points.                                                                                                      |
| `plan.ts`      | The planner: every "end the move on this hex and do that" is scored; the best one is played one command at a time.                                                  |

The AI knows no skill, status, terrain or job by name. It values damage and
healing with the engine's own estimates, a status by its polarity, flags and
rules, the ground a skill leaves or a walk crosses by the terrain's rules,
and job resources by what the unit's skills and passives do with them. A new
skill made of existing effects is used without touching the AI; a new kind of
effect needs a case in `skills.ts` (who it is for) and `value.ts` (its worth).

## Simulation (`packages/core/src/sim`, `packages/sim`)

`simulateFight` plays a whole fight with the AI on both sides and reports what
every unit did (`fightReport` gives the same numbers for any list of events).
`simulateMatchup` and `simulateBatch` play encounters x parties x seeds and
summarise each pairing: wins, length, survivors.

`packages/sim` is the command line around it: `pnpm sim` prints the table,
`pnpm sim --help` lists the options (`--seeds`, `--encounter`, `--party`,
`--level`, `--units`). `report.ts` chooses the pairings and formats the
tables without I/O, so it is tested; `cli.ts` only reads and prints.

## Tests

`packages/core/test/helpers.ts`: `startFight`, `spec`, `knows`, `stats`, `starterSquad`, `act`,
`refusal`, `turnOf`, `nextTurnOf`, `eventsOf`, `damageTo`, `contentWith`, and
`sureContent` (the real data with no misses and no crits). Tests that play
many whole fights state their own time limit.

## Client (`apps/client`)

Holds the current `CombatState`, calls the queries to show what is possible,
sends commands through `applyCommand` and animates the returned events. It
contains no game rules: if the client needs to know something about the
rules, add a query to `core`.

- **Who is who** (`rules.ts`). `unitPart(unit)` says what a unit is to the
  person playing: `"leader"` (their own character), `"companion"` or
  `"enemy"`, from `isPlayerControlled` and `UnitSpec.role`.
  `playerCommands(unit, controlCompanions)` says whom they give commands to:
  the leader only. The fight controller waits for the player on those turns
  and lets `chooseCommand` play every other one; the action bar only ever
  shows the leader's actions (`playerCharacter`), also while somebody else
  acts.
- **"Control companions"** is a debug switch (fight header, setup screen,
  `control=all` in a link). With it on, `playerCommands` is also true for the
  companions, and the controller, the prompt and the action bar follow. The
  core is not told: for it a command is a command. "Auto" is the other way
  round: the AI plays the leader too.
- **Setup screen** (`setup/`). The party is `slots[0]`, the player's
  character, then `rules.party.size - 1` companion slots (`model.ts`). Each
  part only offers builds of its kind (`buildHolder`), and `setupProblems`
  says in sentences what is wrong: nobody to play, a build of the wrong kind
  in a slot, too many for the encounter. The build editor (`customise.ts`)
  edits both kinds through `character/edit.ts`. A companion keeps its one job
  (a new one starts from `emptyBuild` with that job), and its loadout is its
  rules in priority order. Reordering has no edit in the core:
  `withLoadoutMove` (`setup/editor.ts`) swaps two entries as plain data and
  asks `validateBuild`.
- **Rules in words (D23)** (`skillText.ts`). `describeTrigger` writes a
  trigger from its conditions in the data: one phrase per condition type,
  statuses and terrains by their names, numbers from `skillAttributes` at the
  unit's levels. `ruleText` is the whole rule ("When ...", then what the skill
  does), `reactionText` a reaction as a rule, `fallbackRule` what a companion
  does when no rule holds (from `rules.companions`). The editor, the build
  cards, the unit card and the log all go through these; no skill id is
  special-cased, and a condition type the client has never seen still gets
  words, from its name. A new condition type wants a phrase here.
- **Fight screen** (`fight/`, `hud/`). The turn heading and the prompt
  (`hint.ts`) tell the player's turn from a companion's and an enemy's. The
  turn order and the unit card mark the three parts; a companion's card lists
  its rules in order, with their triggers and cooldowns, and its reactions.
  The log (`log.ts`, with `names.ts` for the fight at hand) says why a
  companion used a rule (its trigger, in the words of that fight), when it
  attacks the leader's target, and whom a reaction protected
  (`reacted.protects`, worded after the reaction's rule type). `leaderFocus`
  is marked on the arena and in the turn order. No event carries the focus:
  the view that plays events back (`view.ts`) copies it from the state after
  the command when an `attacked` or `skillUsed` event plays.
- **Losing (D25).** The last log line and the end screen say that the fight
  was lost because the leader went down (`endSentence`, `endSummary`).
- **Deep links** (`params.ts`): `encounter`, `party`, `builds` (the leader
  first, then the companions, `-` for an empty place), `seed`, `speed`, `auto`
  and `control`. A sandboxed frame gives the page no query string: everything
  is reachable from the setup screen.
- **Checks.** `pnpm test` covers the pure parts (setup model, rules in words,
  log lines, who the player commands, prompts). `pnpm smoke` drives the built
  client in Chrome under a strict content security policy: see
  `apps/client/scripts/smoke.mjs`.
