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

| File               | What                                                                                                                                                                                                                         |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `stats.json`       | The six stats.                                                                                                                                                                                                               |
| `rarities.json`    | Item rarities: affix counts, `dropWeight` (chance of a looted item's rarity), extra `salvage` materials.                                                                                                                     |
| `slots.json`       | Equipment slots.                                                                                                                                                                                                             |
| `jobs.json`        | The job tree.                                                                                                                                                                                                                |
| `skills.json`      | Every skill: active (`targeting` + `effects`), passive (`passive` rules) or reaction (`reaction`).                                                                                                                           |
| `resources.json`   | Job resources (momentum, devotion): name, colour and description of the ids that skills build and spend.                                                                                                                     |
| `statuses.json`    | Temporary conditions on a unit: `polarity`, yes-or-no `flags` (root, stun, taunt, hidden) and `rules`.                                                                                                                       |
| `terrains.json`    | Temporary ground: what it does to who enters or stays, its move cost, how two terrains react.                                                                                                                                |
| `affixes.json`     | Item affixes.                                                                                                                                                                                                                |
| `items.json`       | Item bases, with the `salvage` materials each gives when disassembled.                                                                                                                                                       |
| `monsters.json`    | Monster kinds: stats, attack, skills and the AI profile they play.                                                                                                                                                           |
| `encounters.json`  | Fights: map, player starts, monsters and elites (D14), recommended party level.                                                                                                                                              |
| `presets.json`     | Ready-made character builds. Companion builds have a `personality` (`interests` and `habits` ids).                                                                                                                           |
| `parties.json`     | Parties of four presets.                                                                                                                                                                                                     |
| `materials.json`   | Crafting materials, each of a rarity (D12, D13): looted or salvaged from gear.                                                                                                                                               |
| `supplies.json`    | What a party carries and uses up in a run (D16): heal, rest, survey.                                                                                                                                                         |
| `loot.json`        | Loot tables: rolls and weighted entries (an item, a material, a supply, nothing).                                                                                                                                            |
| `interests.json`   | What companions take an interest in while exploring (books, shiny things...): lines with `{name}` and `{prop}`. Flavour only.                                                                                                |
| `idles.json`       | What companions do at rest while exploring (sit, stretch, warm their hands): `action`, `seconds`, `everyone` or only those with the habit, `warmth` for what is done beside a `warm` prop. Only to be looked at.             |
| `props.json`       | Things standing on a hex: blocks move or sight, `light` radius, `chest` loot table or `camp` (one free rest), `warm` (a fire), `interests`, placeholder glyph.                                                               |
| `biomes.json`      | The look of a kind of place: floor and wall colours, weighted props, props per room, light props, share of lit rooms, corridor lights, corridor width.                                                                       |
| `rooms.json`       | Room templates: `radius` range, encounter pool, fight loot, `chest` (a prop and a chance), `camp` (a prop), boss flag.                                                                                                       |
| `territories.json` | How runs are generated: `biome`, main `path` (`legs`, `roomsPerLeg`), side paths (`branches`), entrance, forced rooms (`farthest`, `middle`, `near`, `branch`), filler, `loops`, starting supplies.                          |
| `rules.json`       | Tuning numbers: combat coefficients, loadout limit, elite bonuses, the run (`run`: clock, XP, injuries; `run.explore`: torch, sight, monster sight, fight radius, escape, follow, companion roaming and props, walk factor). |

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
| `movement.ts`      | `travel`: a unit moves hex by hex, so the ground can act on it and stop it. `dashPath`: where a skill's dash runs. `rushPath`: the walk to somebody's side.      |
| `attack.ts`        | `weaponStrike`: who is struck (intercept), hit roll, crit, flank and resource bonuses, block and guard, damage, on-hit effects. `strikeEstimate` predicts it.    |
| `skills.ts`        | Using an active skill: `skillBlocker`, `skillTargets`, `skillArea`, and the checks before it resolves.                                                           |
| `triggers.ts`      | `triggerHolds`: the conditions a companion skill carries (D23), evaluated for one user and one target.                                                           |
| `skill-effects.ts` | What a skill does: its `effects` from the data worked out into numbers (`skillSummary`, also for tooltips), then applied in order.                               |
| `statuses.ts`      | What the statuses on a unit do, read from `statuses.json`: damage multipliers, hit chance, `effectiveMovement`.                                                  |
| `passives.ts`      | What learned passives and reactions do, read from `skills.json`: max HP, resource pools (`unitResources`), guard zones, terrain bonuses.                         |
| `effects.ts`       | Primitives that change the fight and emit events: damage, heal, mana, resources, statuses, terrain, entering a hex, pushes.                                      |
| `query.ts`         | Read-only helpers: units, `canTarget` (hidden, taunt), line of sight, `stepCost`, walking distances (`walkDistances`, `walkField`) and the arena as `arenaGrid`. |
| `context.ts`       | `Ctx`, what rule code works with while one command resolves.                                                                                                     |
| `combos.ts`        | `comboLinks`, `ruleNeeds`: the setups and payoffs of a party, read from the data for the setup screen (D28).                                                     |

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
  A turn is movement (splittable) plus action points to spend on attacks and
  skills (D29, below).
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
  acting unit takes effect at once (a slow takes movement, a stun the turn, a
  status with an `actionPoints` rule adds or takes action points).
- **Terrain** counts down at the start of each round. Stepping onto difficult
  ground costs its `moveCost`; of two equally short ways, a walk takes the one
  crossing less terrain. New terrain replaces old unless the two react
  (`terrains.json`).
- **Cooldowns** count the user's own turns (1 = every turn). Reactions (block,
  guard, intercept) fire on their own and go on cooldown the same way.
- **Facing**: a unit faces where it last walked, struck or aimed a skill (the
  centre of the arena at the start). A strike lands in its target's front,
  flank or rear (`rules.combat.facing`); passives and skills read the arc, and
  a block only works from the front.
- **Hidden and taunted**: a hidden unit cannot be aimed at until it acts or an
  enemy steps next to it. A taunted unit can only aim at its taunter.
- **Job resources** start a fight empty. What builds and spends them is data:
  momentum grows per hex walked with a `move` and is spent by the next weapon
  strike that hits; devotion grows per heal that restores HP.

### Action points (D29)

What a unit can do in a turn besides walking. Every number is data.

- **How many.** A turn starts with `Unit.actionPoints`: the unit's own
  (`UnitSpec.actionPoints`, set per monster in `monsters.json`) or
  `rules.combat.actionPoints.perTurn`, plus what its statuses add or take
  (status rule `actionPoints`, per potency), never below 0, and 0 when stunned.
  `actionPointsPerTurn(content, unit)` gives it. `turnStarted` carries the
  number; `state.turn.actionPoints` is what is left.
- **What they pay for.** A basic attack costs `Unit.attack.ap`
  (`attackCost(unit)`): the weapon's `attack.ap` when it sets one, else
  `rules.combat.actionPoints.attack`. An active skill costs its `cost.ap`.
  Moving costs none: movement is its own budget. Reactions cost none.
- **As often as they pay.** Nothing else limits how many attacks or skills a
  turn holds. A skill with a cooldown is still used once per cooldown; one
  without can be used again in the same turn.
- **Lost at the end.** Points not spent do not carry over.
- **Refusals.** `attackBlocker` and `skillBlocker` say what is missing in a
  sentence (`actionPointsBlocker` in `query.ts`), and `attackTargets` and
  `skillTargets` are empty when the points are short.
- **Events.** Every change emits `actionPointsChanged` with the new total:
  a cost paid, a payoff's refund, a status gained or lost during the unit's
  own turn. Only `changeActionPoints` in `effects.ts` writes the number, and
  only for the unit whose turn it is.
- **The AI** chooses one command at a time and is asked again after each, so
  a turn of several actions needs no plan object in the state.

### Setups and payoffs (D28)

Combos are written on the skills, in data, and work in both directions: the
leader sets up its companions, and the companions set up the leader.

- **A setup** is anything that leaves a status or a terrain: a skill's
  effects, what follows a hit, a coated blade, ground that gives a status.
  `statusesCaused` and `terrainsCreated` (`packages/content/src/combos.ts`)
  read it from the data.
- **Gaining from a setup, as a rule.** A `trigger` condition such as
  `targetHasStatus` or `targetOnTerrain`: the skill can only be used there.
  This is how companions follow up on the leader.
- **Gaining from a setup, as a bonus.** A skill's `payoff`: statuses on the
  target (`on: "target"`) or on the user (`on: "self"`), any one of which
  makes it hold, and what it then gives: `damage` (multiplies the skill's
  strikes and damage effects on that unit), `effects` (applied on each
  carrier once the skill's own effects are done), `refund` (action points
  back, once per use) and `consumes` (the statuses are removed afterwards).
  The skill is usable without the setup; it is simply better with it. This
  is how the leader's skills gain from what companions apply.
- **How a payoff resolves** (`skill-effects.ts`). Who carries the statuses is
  read when the skill is used, so what the skill itself applies on the way
  never counts. The payoff counts for a carrier the skill actually touched: a
  strike that hit it (not an ally that stepped in), a damage, heal, status,
  push or cleanse effect on it. A payoff on the user counts for any use that
  went through. Each carrier it counted for gets one `paidOff` event; then
  the extra effects, the consumption and the refund, in that order.
- **`leaderExploits`**, a trigger condition: the companion's rule holds only
  when a skill in the leader's loadout has a payoff on a status the rule leads
  to (`setsUp`). A companion keeps every skill it has learned (D30) and lays
  only the setups its leader has a use for. `targetLacksStatus` keeps it from
  laying one twice.
- **Reading a party's combos.** `comboLinks(content, party)` lists who sets
  up what for whom; `ruleNeeds(content, party, member, skill)` says what a
  rule waits for and whether the party brings it, so a screen can show a rule
  as live or idle before the fight. `skillSummary` carries `apCost` and the
  `payoff` with its numbers; `payoffStatusesHeld(skill, user, target)` says
  whether a use on that target would pay off.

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
  `targetIsLeaderFocus`, `targetOnTerrain`, `targetLacksStatus`,
  `leaderIsRanged`, `leaderExploits`). `triggers.ts`
  evaluates them and `skillTargets` only offers the hexes where all of them
  hold, so a trigger is a rule of the skill, not a hint for the AI: nobody can
  use the skill when it does not hold. A new condition is a schema entry, a
  check in `validate/skills.ts`, a case in `triggers.ts` and a test.
- **Rules in order, no limit (D30).** A companion fights with every active
  skill it has learned: the `loadout` of its build only orders them, first
  rule first, and skills it leaves out follow in data order (`fightLoadout`).
  The loadout limit of `rules.json` applies to the leader alone. The numbers
  companions read the fight with are in `rules.companions`.
- **Reactions for someone else.** The `intercept` reaction (Guard): a
  companion steps in and takes a weapon strike aimed at its leader.
  - _When._ An enemy's weapon strike (a basic attack or a skill's strike, not
    a guard's counter) is about to resolve against a leader that has no block
    of its own for it: none learned, already used this round, stunned, or
    struck from the flank or the rear.
  - _Who._ The leader's nearest ally whose reaction is ready and that stands
    within the reaction's `range` hexes of the leader; ties go to the lowest
    unit id. A stunned or downed unit never steps in.
  - _The rush._ Next to the leader already, it stays where it is. Otherwise it
    walks to a free hex next to the leader with at most `range` movement
    (`rushPath`: the walk crossing the least temporary terrain, then the hex
    nearest to the attacker), through `travel`, so the ground it crosses acts
    on it. A rooted unit cannot rush; with no free hex in reach nobody steps in
    and the reaction is kept.
  - _The strike._ It turns to face the attacker and the whole strike resolves
    against it: hit roll, its own block, damage, gear on-hit effects and what
    a skill does `onHit` (`AttackOutcome.struck`). If the ground stopped it on
    the way (downed, stunned or rooted before it stood next to the leader),
    the reaction is spent and the strike lands on the leader. One ally tries
    per strike.
  - _Events._ `reacted` with `protects` naming the leader, the `moved` of the
    rush and what the ground did, then `attacked` with the companion as
    `target`.
  - _Other reactions._ The leader does not `guard` the ally that stepped in
    for it (it would take a share of its own hit back); other allies' guards
    and guard zones protect that ally as they would any target.
  - _Estimates._ `interceptorFor` says who would step in. `strikeEstimate`,
    and so the AI when it weighs a strike on a leader, ignore interception, as
    they ignore an ally's guard.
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
  shield), `blockShare`, `interceptorFor` (the companion that would step in
  for its leader).
- Action points: `actionPointsPerTurn`, `attackCost`, `actionPointsBlocker`.
- Skills: `skillBlocker`, `skillTargets`, `skillArea`, `skillSummary`,
  `damageEstimate`, `dashPath`, `triggerHolds`, `payoffStatusesHeld`.
- Combos: `comboLinks`, `ruleNeeds`.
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
is: monsters, companions, and the leader on autoplay. It is deterministic (it
never rolls dice and never touches the state), always legal, and always ends
its turn: every command spends movement, spends action points or ends the
turn. `rankCommands` gives the candidates behind it, best first.

| File           | What                                                                                                                                                                                                                         |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `index.ts`     | `chooseCommand`, `rankCommands`: a companion with a standing leader is played by `companion.ts`, everybody else by the general planner.                                                                                      |
| `profiles.ts`  | How a kind of unit weighs its options: rusher, kiter, ambusher, support for monsters (`monsters.json`), fighter, skirmisher, healer for characters, from the build. `asCompanion`: the same profile as a companion plays it. |
| `skills.ts`    | Reads a skill from its data: who it helps or hurts, its reach and area, what it costs (action points, mana, cooldown), its effects and its payoff as numbers for this unit (`skillSummary`).                                 |
| `situation.ts` | What the unit knows when it chooses: who it may aim at, how far everyone really is, where it can walk and what the walk would cost and build, what it can still pay for; for a companion, its leader and the leader's enemy. |
| `value.ts`     | What one use of a skill or one attack is worth, in hit points, and what it is expected to leave behind (`Outcome`).                                                                                                          |
| `options.ts`   | Where the unit can walk to this turn (`Position`) and what it could do from each of those hexes (`Option`).                                                                                                                  |
| `turn.ts`      | Looking ahead within a turn: the fight as an action is expected to leave it (`project`) and the best rest of the turn after an action (`lookAhead`).                                                                         |
| `plan.ts`      | The general planner (`planCommands`): every "end the move on this hex, do that, then make the best of what is left" is scored; the best one is played one command at a time. Ground and first steps, also for companions.    |
| `companion.ts` | How a companion plays: its rules in order while it has the action points, then its leader's enemy, near its leader and out of its way.                                                                                       |

The AI knows no skill, status, terrain or job by name. It values damage and
healing with the engine's own estimates, a status by its polarity, flags and
rules, the ground a skill leaves or a walk crosses by the terrain's rules,
job resources by what the unit's skills and passives do with them, and setups
by the payoffs and the rules that wait for them. A new skill made of existing
effects is used without touching the AI; a new kind of effect needs a case in
`skills.ts` (who it is for) and `value.ts` (its worth).

### A turn of action points

A turn is movement plus action points (D29), so the best first action is not
always the start of the best turn: two attacks can beat one heavy skill, and
a cheap setup followed by the blow that pays off on it can beat two attacks.
The AI is asked for one command at a time and keeps nothing in the state
between two commands. Each time, the general planner works out the best way
to spend what is left of the turn and returns its first step; after the
command the engine has rolled the dice, and the next command is planned from
what really happened.

- **Options.** For every hex the unit can walk to, the attacks and skills it
  can pay for there (`options.ts`), each with its worth (`value.ts`). Where
  the unit stands, these are the engine's own answers (`attackTargets`,
  `skillTargets`); elsewhere they are estimates, confirmed with the engine
  before the unit walks there.
- **The rest of the turn.** For an option, `lookAhead` finds what can follow
  it. The fight is read as the option is expected to leave it (`project`: hit
  points, statuses, action points with what a payoff gives back, mana,
  cooldowns, job resources, ground; an effect counts as having happened from
  a chance of one in two), the options then open on that hex are weighed in
  that fight with the same worths, and so on until nothing can be paid for.
  So a payoff counts once its setup is expected to be in place, a status is
  not laid twice, a heal is not repeated on somebody already mended, and what
  was laid on an enemy counts for nothing once the plan downs it. After the
  first action the search also tries walking on to a few hexes that open
  something the unit could not do from where it acted (the next enemy once
  this one is down).
- **The score** of "from this hex, do that" is the worth of the action, plus
  the best rest of the turn, plus how good the hex is that the unit can end
  its move on (`standing`, by its profile), minus what the walk costs
  (harmful ground). Standing still, or walking somewhere without acting, is
  scored the same way with no action. A unit that can get at an enemy this
  turn always prefers acting to not acting (`ACT`).
- **Bounds.** The search reads the fight ahead at most `READS` times per
  command and at most `DEPTH` actions deep. It looks first at each action
  from the best hex to make it from, and first at the actions that leave the
  most to follow them; the same actions in another order are worked out
  once. Past the bound an action is scored as the last one of the turn. A
  command therefore costs a bounded amount of work, whatever the loadout.

What this gives, in game terms: a unit spends its action points on the best
combination it can pay for; it strikes with a payoff where the setup is, and
lays the setup first when the two together are worth it; it does not use up
a state that is worth more than the payoff adds; it downs an enemy and walks
on to the next one when it has the movement; a unit that keeps its distance
shoots with everything it has and then steps back; and nobody ends a turn
while something useful and affordable is in reach, or spends points on
something useless.

### Setups and payoffs (D28)

- A skill used where its payoff holds (`payoffStatusesHeld`) is weighed with
  what the payoff adds: more damage on the units that carry the status, its
  extra effects, the action points it gives back (worth a share of the basic
  attack they help pay for), less what the setup it uses up (`consumes`) was
  still worth.
- A status or terrain put on a unit is also worth what it sets up: the rules
  of the unit's allies whose trigger waits for it (`targetHasStatus`,
  `targetOnTerrain`), and the payoffs its side could cash in on it, for
  somebody who can get at that unit on its next turn. Each ally counts for a
  share (`SET_UP`) of what its rule or payoff then adds; the enemy the leader
  is after counts in full. The unit's own payoffs count for a small share,
  for later turns: what it cashes in this same turn is found by the search.
- A status with no `rules` and no `flags` is taken to do something
  (`UNKNOWN_EFFECT`), unless the data says what it is for: a status that a
  payoff or a `targetHasStatus` trigger names is worth what the unit's side
  can do with it, and nothing else. Nobody lays a mark that nobody in the
  fight can use.
- **Openers.** A skill that is worth nothing by itself is still offered to
  the search when it would put in place what one of the unit's own skills
  pays off on and the unit can pay for both this turn (a mark gone before
  its next turn). It costs the plan a little (`OPENER`) and is dropped
  unless what follows earns it back.
- What takes a share of a unit's damage (Weak), or its whole turn (a stun),
  is weighed against all the basic attacks that unit can pay for in a turn,
  and so is the danger of standing within an enemy's reach.
- A debuff on an enemy that the unit's side is about to down is worth that
  much less, and the worth credited for it is taken back if the plan itself
  downs that enemy.

All of it is read from the data (`payoff`, `trigger`, effects, estimates).

### Companions

A companion takes no orders during a fight (D21, D23, D26, D30): what it does
follows from its loadout and from what its leader does. It is asked for one
command at a time, and each time:

1. **The first rule that applies.** Its loadout is tried in order. A rule
   applies when there is a hex the companion can walk to from which the skill
   has a target (`skillTargets`: trigger, cooldown, mana, action points,
   reach, line of sight), the use is worth something (a heal on somebody
   unhurt is not) and the walk costs less than the use brings (it does not
   cross fire for a small blow). A skill without a trigger is a rule that
   always holds. Among the ways to apply that one rule, the planner's
   valuation picks the target and the hex. A companion keeps no mana back for
   later rules: the order says what comes first.
2. **Otherwise a basic attack**, in this order: on the leader's focus
   (`leaderFocus`) wherever that takes it this turn; on an enemy whose attack
   reaches the leader; on any other enemy. For the last two it must be able
   to end its move as near to its leader as it could have without attacking.
3. **Otherwise a walk**: back to its leader, a little towards the leader's
   enemy, and out of the leader's way.

Over a turn of action points that is: its rules in their order for as long
as it can pay for them (the same rule again only when it has no cooldown),
then basic attacks with what is left, then its place. A companion does not
reorder its rules to fit more into a turn: the order is the player's.

**A setup for the leader.** A rule that waits for `leaderExploits` (D28) is
aimed where the leader can use it: on the leader's focus when the leader has
a payoff on what the rule leaves there, failing that on an enemy the leader
can get at on its next turn (its movement plus the reach of the skill that
pays off). Where the leader could not use it, or where the state is already
in place, the rule is passed over and the next one is tried.

What shapes all three:

- **Near the leader.** A companion keeps within `rules.companions.followDistance`
  hexes of its leader, or within the `range` of its own intercept reaction when
  that is shorter, so that a guard stays where it can step in. Each hex beyond
  costs more than anything else about where it stands. Movement can be split:
  it walks out, strikes and walks back when it has the movement for it. Only
  the leader's focus, or a rule, takes it further.
- **The leader's enemy** (`Situation.goal`) is the leader's focus, or the enemy
  nearest to the leader before it has attacked anybody.
- **Never in the way.** A hex on the leader's shortest walk to where it can
  fight its enemy from (its own reach) costs what standing there adds to that
  walk, when no other hex of the same length of walk is left; a hex that
  cuts the leader off altogether costs more than any attack is worth; a hex on
  the straight line between the two costs a little, for a charge or a shot.
  Harmful ground is priced as for everybody (`value.ts`).
- **Careful builds.** The profile of the build still says how careful it is:
  a bow keeps its distance from enemies, a healer stays behind its leader
  (the leader is its front line). A companion whose weapon is not how it
  fights (a healer, a caster with a staff) only makes its basic attack when
  that leaves it standing as well as not attacking would: it strikes and
  steps back, or does not strike.
- **Without a standing leader** on its side (the fight is then lost, D25) the
  general planner plays it. The leader itself, on autoplay, is always played
  by the general planner.

### Fights end

As the rounds go by units care less for their own safety, and late in a fight
they stop healing and buffing (`atRound`: monsters from round 16, characters
from round 18, over eight rounds). A fight cannot turn into an endless chase
or into endless mending, so a simulated fight ends before the simulator's
round limit (40) rather than as a draw.

## Simulation (`packages/core/src/sim`, `packages/sim`)

`simulateFight` plays a whole fight with the AI on both sides, the leader
included, and reports it as plain data:

- **`units`**: what every unit did (`UnitReport`): its `role`, damage dealt
  and taken, healing, kills, how often it used each skill of its `loadout`
  (a companion's rules, in their order, the unused ones with 0), how often
  each of its `reactions` fired (`protections` counts those that were for
  someone else, the `reacted` events with `protects`), its `actionPoints`,
  and for a companion its `ruleNeeds`: what each of its rules waits for from
  this party (`ruleNeeds` of the combat engine).
- **`party`**: the players' side (`PartyReport`): who still stands, whether
  the `leader` went down and in which round (D25), and the leader's and the
  `companions`' parts of the party's work as a `WorkShare`: damage to the
  other side, kills, and damage taken (who is soaking).
- **`actionPoints`** (`RolePoints`): the points of the leader, of the
  companions together and of the monsters together.
- **`combos`** (`ComboReport`): the payoffs that held and the setups laid.
- **`stalls`** and **`notes`**: see "A fight always ends" and "What the
  events do not say" below.

"Work" is what a unit does to the other side: burning an ally counts as
`damageDealt`, not as `damageToEnemies` or as a kill. A share is null, not 0,
when there is nothing to have a share of.

`fightReport(state, events)` gives the same unit reports for any list of
events, a fight a person played included, and `partyReport(units)` the party's
numbers. Given the game data as a third argument, `fightReport` also lists the
reactions a unit has that never fired, with 0, and a companion's `ruleNeeds`;
given the `FightNotes` of whoever played the fight as a fourth, the attacks
passed up and the stalled turns. `simulateFight` gives both.

**Action points (D29)** (`points.ts`). `actionPointUse(events, content?)`
reads, per unit, an `ActionPointUse`: the `turns` it played, the points it
had to spend (`available`), those it paid for basic attacks and skills
(`spent`) and those left when its turns ended (`unspent`: lost), the points
payoffs gave back (`refunded`), its `basicAttacks` and `skillUses`, its
`idleTurns` (ended with points left and nothing paid for), its
`attacksPassed` (turns ended with a basic attack paid for and a target in
reach) and its `stalls`. `pointRates` turns the totals into a turn's worth
and into shares (`unspentShare`, `actionsPerTurn`...), each null when there is
nothing to divide by. Rules of the count:

- `available` is `spent` plus `unspent`. Points a status took in the middle
  of a turn are neither; points left when a turn was cut short (the unit went
  down, the fight ended) are nobody's waste and are not counted.
- A turn counts once it ended, or was cut short after something was paid for
  in it. A turn the unit was stunned through counts, with no points.
- The strikes of a skill and a guard's counter are not basic attacks.

The events carry the number of points and not why it changed, so the reason
is read from what stands next to the change (the cost of a skill comes just
before its `skillUsed`, the cost of an attack before the unit's own strike,
a refund after its `paidOff`). Checked against the commands of real fights,
this is exact; one case stays a guess and is settled by the game data when it
is given (a status that changes points lands on a unit in the middle of its
own skill).

**Setups and payoffs (D28)** (`payoffs.ts`). `comboReport(content, state,
events, sources)` gives:

- `payoffs`: per unit and skill, how often the payoff held (the `paidOff`
  events), how often on a status another unit of its side had applied
  (`setUpByAllies`), and per status who had last applied it (`SetupBy`:
  `self`, `leader`, `companion`, `ally`, `enemy` or `unknown`). A payoff is
  judged on what was in place when its skill was used, not on what the skill
  applies on its way.
- `setups`: per companion and rule that carries `leaderExploits`, how often
  it was used (`laid`) and how many of those uses a payoff of its side then
  held on (`used`). A setup is followed to what it leads to (the poison a
  coated blade applies, the status ground gives later) and is used at most
  once; it is lost when its status runs out or its bearer goes down.

**What the events do not say.** `statusApplied` has no source, so the events
alone cannot tell who set a payoff up. The state can
(`StatusInstance.source`): `simulateFight` writes down, after each command,
who applied the status of each `statusApplied` event
(`FightNotes.statusSources`, by the event's place in the list). Without those
notes every setter is `unknown`: nothing is guessed from the order of events.
With them, `unknown` is left for a status no unit applied (ground that was
there before the fight); a status applied again by no unit keeps the unit it
had. In the same notes: `attacksPassed`, counted when the chooser ends a turn
while `attackTargets` still has a target, and `stalls`.

**A fight always ends.** A turn now holds many commands, so a round limit is
not enough: an AI that keeps choosing commands that change nothing would
never end its turn. After `maxTurnCommands` commands in one turn
(`DEFAULT_MAX_TURN_COMMANDS`, 40) `simulateFight` ends the turn itself and
counts a stall, for the fight and for the unit. A stall is a bug in whoever
chooses; the numbers of a fight with stalls are not to be trusted.

**What-ifs** (`tuning.ts`). `SimOptions.monsters` is a `MonsterTuning`, tried
on every unit of the monsters' side without touching the data: `actionPoints`
(added per turn, negative to take away, never below what the monster's
attack and each of its skills cost), `hp` (a factor on max HP) and `damage`
(a factor on the hit of its weapon, basic attack and weapon skills; poison,
ground and a spell's own damage are not changed). The same seeds play the
changed fight, so two runs compare number for number.

`simulateMatchup` and `simulateBatch` play encounters x parties x seeds and
summarise each pairing (`MatchupSummary`): wins, losses, draws and timeouts,
length, survivors, `stalls`, then:

- `leader` (`LeaderSummary`): how often it went down (`downs`, `downRate`:
  how a party loses), in which round on average, its HP left in the fights
  won, and its `damageShare`, `killShare` and `damageTakenShare`. The design
  aims at a leader doing about half of the party's work (GDD 6.2), so
  `damageShare` is the number to read against that target.
- `companions` (`CompanionsSummary`): how many still stand at the end on
  average, their shares together, and how often they stepped in for an ally.
- `actionPoints`: an `ActionPointSummary` (the totals over all the fights
  and their `PointRates`) for the leader, the companions and the monsters.
- `combos` (`CombosSummary`): the party's `payoffs` per fight and those set
  up by somebody else in the party, every payoff by unit and skill
  (monsters' too), the `setupsLaid` per fight with the `setupsUsedShare`,
  and the `idleRules`: the companions' rules that were not used once in the
  pairing (D30), each with the needs this party does not meet (`unmet`).
  Unmet needs: the party cannot trigger the rule. None: it could have and
  never did.
- `units` (`UnitSummary`): per unit, averages per fight, its share of its
  side's work, its rules and reactions per fight, and its `actionPoints`.

Shares in a summary are parts of everything done over all the fights of the
pairing, not averages of each fight's share. A party is one from the data, by
id, or a `PartyChoice` of builds put together for the occasion.

`packages/sim` is the command line around it. `pnpm sim --help` lists the
options:

| Option                                             | What                                                                                                            |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `--seeds`, `--max-rounds`                          | How many fights per pairing, and when to stop one.                                                              |
| `--encounter`, `--level`, `--party`                | Which encounters and which parties from the data.                                                               |
| `--leader`, `--companions`                         | A party that is not in the data, called `custom`: played alone, or after the `--party` ones.                    |
| `--monster-ap`, `--monster-hp`, `--monster-damage` | A what-if on every monster: points added or taken away, HP and weapon damage in percent.                        |
| `--units`                                          | Per pairing: how the fights ended, who did the work, and a line per unit.                                       |
| `--ap`                                             | Per pairing: the action points of the leader, the companions, the monsters and every unit.                      |
| `--combos`                                         | Per pairing: the payoffs and who set them up, the setups laid for the leader, the rules that never fired.       |
| `--balance`, `--target <min>-<max>`                | One line per encounter: the range of win rates across the parties against a target (55-85).                     |
| `--json`                                           | Everything as JSON (`JsonReport`: the what-if, parties, balance lines, matchup summaries), to compare two runs. |

The main table keeps one line per pairing. Next to the win rate and the
leader's numbers it shows `AP left`, the points left unspent by the leader,
the companions and the monsters in percent (`33/20/100`: a leader that wastes
a third of its points, monsters that never spend theirs), and `Payoffs`, the
party's payoffs per fight: those somebody else in the party had set up, then
all of them. Stalled turns are named under the table when there are any.

The balance view judges the win rates only. Beside the verdict it shows what
to look at before changing a number: how long the fights last (the party
with the shortest to the one with the longest) and the points left unspent,
all parties together; monsters that leave points unspent gain little from
more. Fights stopped at the round limit count as not won, so they and the
stalled turns are added to the verdict when there are any.

| File         | What                                                                                               |
| ------------ | -------------------------------------------------------------------------------------------------- |
| `options.ts` | The command line read and checked: `parseOptions`, `selectPairings`, `customParty`.                |
| `report.ts`  | The main table, the details per pairing (units, action points, setups and payoffs), the JSON.      |
| `balance.ts` | The balance view: `balanceLine` and its verdict (ok, too hard, too easy, for all or some parties). |
| `table.ts`   | Plain-text tables. A column carries its own `help`, and the legend is printed from the columns.    |
| `cli.ts`     | Reads, plays and prints. The only file with I/O; the others are tested.                            |

The simulator only measures. Retuning is a change of data in
`packages/content/data`, checked by running it again; a what-if says which
way to move a number and roughly how far before the data is edited.

## Action combat (`packages/core/src/action`)

The A/B prototype of real-time combat (GDD 6.8, "Action combat"). The same
fight as the turn engine, in real time: same content, same rule code.

| File        | What                                                                                                                                                 |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `types.ts`  | The contract: `ActionState`, `Body`, `Cast`, `ActionInput`, `ActionEvent`, `AiOrder`.                                                                |
| `engine.ts` | `createActionFight`, `stepAction` (one step of `rules.action.tickSeconds`), `runActionFight` (everyone on the AI), `resolutionContent`.              |
| `view.ts`   | `turnView`: the fight as a `CombatState` in which it is one unit's turn, so the turn engine's queries answer. `apCap`, `windupSeconds`, `walkSpeed`. |
| `space.ts`  | Hexes and world points: neighbouring hex centres are 1 apart.                                                                                        |
| `ai.ts`     | `aiOrder`: what a unit nobody controls wants to do now.                                                                                              |

**State.** `ActionState` = `time` + the turn engine's `CombatState`
(`combat`, whose `turn` is always null between steps) + a `Body` per unit:
its point in the arena, its angle, the action points it holds (`ap`,
fractional), the time to its next start of turn, the blow it winds up
(`cast`), its dodge, and the AI's current order (`intent`, `thinkAt`).
`Unit.position` is always the hex the body is in, and `Unit.facing` the hex
direction nearest its angle. Durations kept in turns in `combat` (cooldowns,
statuses' `turnsLeft`, terrain) run down continuously, by `dt /
secondsPerTurn` a step, so they become fractional. Plain JSON, like the
combat state.

**A step** (`stepAction(content, state, input, options?)`) clones the state
once, then, in order, checking for a winner after each phase:

1. the clock advances; action points refill (a turn's worth per
   `secondsPerTurn`, up to `apCap`, none while stunned); cooldowns, statuses
   and terrain run down (`statusExpired`, `terrainChanged` null); finished
   dodges end;
2. each unit's own start of turn, every `secondsPerTurn` on its own clock
   (staggered at the start): mana, the ground under it (`turnStart`), damage
   over time;
3. blows whose windup is over land or miss;
4. the player's input for the unit it drives (`options.controls`, default:
   the first standing leader), and `aiOrder` for every other standing unit
   (all of them with `options.autoLeader`; only `options.aiUnits` when given):
   blows and dodges start, units turn, and each says where it walks;
5. walking and dodging, hex by hex (`enterHex`: terrain, hidden enemies
   found; `gainOnMove` resources; a `moved` event per hex), never into a
   wall, the edge or another standing unit's hex.

Paused or finished fights come back unchanged. Turn events (`turnStarted`,
`roundStarted`, `turnEnded`) never appear.

**Blows go through the turn code.** Starting one is checked on a `turnView`
holding the unit's current points: `attackRefusal` (the attack command's own
checks) or `skillBlocker` and `skillTargetRefusal`, with the cooldown told in
seconds. Accepted, its action points leave the bar at once and a `Cast` is
kept with `resolvesAt = time + windupSeconds`. When it lands, the cost goes
back into the bar and the unit gets a one-blow turn: `combat.turn = { unit,
movementLeft: 0, actionPoints: floor(ap) }`, `ctx.acting = unit`; the engine
calls `weaponStrike` (after `attackRefusal`) or `useSkill` exactly as the
commands do, then copies `turn.actionPoints` back into the bar (costs and
payoff refunds), and sets `turn` back to null. It never calls
`applyCommand`, which would move turns on. A status a unit gives itself
during its blow is not given the extra turn the turn engine adds for the turn
in progress. Blows aimed at a unit follow it and land on its current hex;
they miss (`whiffed`, with a sentence) when it is down, dodging or no longer
a valid target, and the points and the cooldown are spent anyway. A stun or a
down breaks a windup (`castCancelled`), with no refund. Blows resolve with
`resolutionContent(content)`: when `rules.action.hitRoll` is false, the data
with the hit chance clamped to 1, so weapon strikes always hit (crits, block,
guard and intercept unchanged). The end of the fight is the turn engine's
`updateWinner` (D25).

**AI orders.** `aiOrder(content, state, unitId)` returns an `AiOrder`: where
to walk (`walkTo`), what to start (`act`) and where to look (`faceTo`). The
engine asks every `rules.action.aiThinkSeconds`, and sooner when the unit has
nothing left to do (its blow landed, it got where it was going). It keeps the
order in `Body.intent`, walks the unit along the shortest way (`walkField`
from the goal around standing units, then without them; the body steers to
the centre of the next hex), and starts `act` as soon as it is accepted. A
refused order is silent and tried again next step.

## Fully action combat, a test (`packages/core/src/brawl`)

The one-fight test of D35, separate from `action/` and from runs. Data: `brawl.json` (schema `schemas/brawl.ts`, checks `validate/brawl.ts`).

- `BrawlState` wraps a `CombatState` (health, statuses, who is down), so the client's renderer shows it as is. There `position` follows the body and a status's `turnsLeft` counts seconds. Damage, healing and statuses go through `combat/effects.ts`.
- `createBrawl(content, { fight, leader, companions, seed })` starts a fight; `stepBrawl(content, state, input)` plays one tick (`tickSeconds`) and returns a new state and the `BrawlEvent`s. Same seed and inputs, same fight.
- `moves.ts` starts and lands moves (arcs, circles, spots, shots, rushes), shields, long spells, and the two halves of combos. `minds.ts` is how companions decide: a list of scored choices, no scripts. `monsters.ts` picks targets and hands out turns to strike. `engine.ts` holds the player's character, movement, waves and the end.
- `autoBrawlInput` plays the player's character with a human's delays and misses. `pnpm sim:brawl [--seeds n]` plays both fights with each trio of companions and counts the party moments that came up.
- Client: `apps/client/src/brawl` (choice of fight and companions, input, overlay). `window.__ds.brawl` drives it from scripts.

### Voices and sounds

- **What plays when** is `sounds.json` (schema `schemas/sounds.ts`, checks `validate/sounds.ts`): the sounds, what each move sounds like when it starts, goes on (`during`), lands and strikes somebody, and the other moments (a wave, a dodge...). `apps/client/src/audio/cues.ts` turns a step's events into cues; `mixer.ts` plays them with Web Audio: panned to where the speaker stands, one line at a time (a chant goes on, quieter, under the others), effects lowered while somebody speaks.
- **Files** are in `apps/client/public/audio`: `effects/<sound>-<take>.mp3` and `voices/<name>/<the line>.mp3`. A voice is looked up by speaker and words (`voiceFile` in `packages/content/src/voices.ts`), so another recording only has to take the old one's name.
- **After changing a line** in `brawl.json`, a client test names the recordings that are missing or left over. `npx tsx tools/audio/lines.ts` lists every line with its file; `tools/audio/cast.json` describes each voice.
- **Where they come from.** Voices: Qwen3-TTS 1.7B (Apache 2.0), on a PC with a graphics card. VoiceDesign makes a voice from the `description` in `cast.json`, saying its `sample`; Base then says every line in that voice, three takes each. `takes.json` names the take in use and `tools/audio/takes.py` trims and levels it (and lowers Dorn's). For a new line without such a PC, `tools/audio/voices.py` records a stand-in with Kokoro-82M (Apache 2.0). Effects: `tools/audio/effects.py`, layers of real recordings (blades, fire, thunder, drums, harp and strings), all CC0 and listed in `tools/audio/SOURCES.md`. All of it may be used in a game that is sold.

## Runs (`packages/core/src/run`)

One dungeon run (M2, GDD 6.7), second design (Guillaume, 18 Dec 2026): one
contiguous dungeon explored in real time, fights played in place. The
contract is `types.ts` and `api.ts`; the same principles as combat:

- **`RunState`** is plain JSON: the map (floor, rooms, props), the monster
  groups, the party (builds, HP, downed, injuries, XP, world positions), the
  pack, the supplies, the time and the run clock, the auto-map (`explored`),
  the leader's `goal`, the fight in progress, `complete` and `outcome`. It
  carries its own generator state (`rngState`): ambient lines, fight seeds,
  loot, escape losses and injuries come from it.
- **`stepRun(content, state, input, { autoLeader? })`**: time passes by one
  `rules.action.tickSeconds`. **`applyRunCommand(content, state, command)`**:
  out-of-combat actions. Both return a new state and the **`RunEvent`s**
  (`applyRunCommand`: or `{ ok: false, error }` with a sentence). Neither
  modifies its input; the same state and inputs give the same run.
- **Coordinates**: the dungeon's hexes ("world hexes") and points (`Vec`,
  `hexToWorld`). A fight's `ActionState` lives in its own arena around
  (0, 0): `toWorld` / `toFight` translate hexes (by `fight.centre`),
  `toWorldPoint` a body's point. The leader's fight input is in fight
  coordinates.
- **Pause** (D32): `input.pause` (true / false) before the step, or
  `withPaused(state, paused)`; `isPaused(state)` reads it. Exploring, the
  pause is `state.paused`; in a fight it is `fight.action.paused`. A paused
  step changes nothing else, a finished run nothing at all.

| File          | What                                                                                                            |
| ------------- | --------------------------------------------------------------------------------------------------------------- |
| `types.ts`    | State, map, groups, members, pack, the fight, inputs, commands, events, `RunSummary`.                           |
| `api.ts`      | The public functions: the map work's ("Map") and re-exports of the run rules below.                             |
| `geometry.ts` | The map functions as the run rules import them (one place, so tests can stand in for them).                     |
| `paths.ts`    | Walking: a grid of the floor (`walkGrid`), distance fields (`fieldTo`, `walkSteps`, `nextStep`), `nearestOpen`. |
| `create.ts`   | `createRun` (generates the dungeon) and `startRun` (a run on a given map: tests' hand-made ones).               |
| `step.ts`     | `stepRun`, `isPaused`, `withPaused`.                                                                            |
| `explore.ts`  | One step of exploring: walking, following, ambient lines, monsters noticing the party.                          |
| `sight.ts`    | The auto-map, rooms seen and visited (`visibleHexes`, remembered per positions).                                |
| `fight.ts`    | Fights in place: `startFight`, `stepFight`, `endFight`, `toWorld`, `toFight`.                                   |
| `commands.ts` | `applyRunCommand` and every command.                                                                            |
| `shared.ts`   | The working copy and the changes steps and commands share (healing, injuries, loot, rooms, props).              |
| `summary.ts`  | `runSummary`.                                                                                                   |
| `loot.ts`     | `rollLoot` (a loot table), `rollItem` (rarity and affixes), `salvageOf` (disassembly).                          |
| `party.ts`    | `memberMaxHp`, XP per monster (`monsterXp`), levels (`xpToNext`, `levelWith`).                                  |
| `auto.ts`     | `playRun` / `playFrom`: a whole run on autoplay, for tests and `pnpm sim --run`.                                |

Nothing in these files names a territory, room, prop, interest, supply,
material or rarity: they come from the data and `rules.run` (`explore` for
everything in seconds and hexes). A prop is read by what it does (`chest`,
`camp`, `light`, `interests`), a supply by `use.kind`.

Steps copy only what they change: the map's floor, rooms and props stay the
same objects from one step to the next unless a room or prop changed, which
lets `paths.ts` and `sight.ts` remember their grids and fields (memos of
pure functions, keyed by those objects; no rule depends on them).

### A new run

`createRun` generates the dungeon from the seed's generator
(`generateDungeon`), then `startRun`: the leader on `map.start`, the
companions on the nearest free floor that can be walked to; full HP; the
territory's supplies; the entrance seen and visited; `explored` from the
first `visibleHexes`; each companion's first ambient moment drawn within
`ambientSeconds`.

### Exploring (one step)

1. **The leader walks**: `input.move` (any length, normalised; it clears
   `goal`), else towards `goal` (`input.goTo` sets or clears it) one hex at a
   time along the shortest way (`nextStep`); a goal on a blocking prop (a
   chest) stops next to it. Speed: the leader's movement times
   `rules.action.speed.perMovement`, as in a fight (`walkingSpeed`). Bodies
   move in steps of 0.1 hex and never enter rock or a blocking prop; they
   slide along walls.
2. **Companions follow**: one more than `followDistance` walking steps from
   the leader, a companion walks the shortest way towards it, preferring
   hexes nobody stands on, at the faster of its own and the leader's speed
   (half again when more than two steps behind).
3. **Time**: `time` and `minutes` (`minutesPerSecond`) run, in fights too.
4. **Sight**, when someone changed hex: what `visibleHexes` gives joins
   `explored` (sorted), rooms with a hex in sight are seen, the room the
   leader stands in is visited (`roomEntered`, once).
5. **Ambient** (flavour): a standing companion whose `ambientAt` has come
   picks, with the run's generator, a prop in sight within `torchRadius` of
   it whose `interests` meet its `personality.interests`, and says a line of
   one of those interests with `{name}` and `{prop}` ("the bookcase")
   filled: `ambient`. It turns to face it. Next time: `ambientSeconds` to
   twice that later.
   At a spot it wanders to, a companion often finds something to do
   (`roam.idleChance`): `Roam.idle` names an entry of idles.json until
   `restUntil`, and `idleOf` reads it. Its own habits (`personality.habits`)
   are `roam.habitWeight` times likelier than what everyone does, and never
   the same twice in a row. A `warmth` idle is done beside a `warm` prop,
   once per companion and prop. It ends at once when the leader gets too far
   or a fight starts.
6. **Detection**: the first asleep group (map order) with a standing
   monster whose home is within `monsterSight` of a standing member and
   `seesHex` it starts a fight. A group that has just gone home after an
   escape stays calm until `calmUntil` (`escapeSeconds` after).

### Fights in place

- **Start**: the centre is the floor hex nearest halfway between the
  spotting monster and the member it saw; the arena is every hex within
  `fightRadius` of it, its walls (`blocked`) every one of those that cannot
  be walked on (rock, blocking props). Every asleep group with a standing
  monster at home within the radius joins (`fighting`). Units: the standing
  members in party order (p1, p2...) with their HP, then the groups'
  standing monsters (m1, m2...), each on the free arena hex nearest where it
  stands. `fight.units` says who each unit is. The seed comes from the
  run's generator. `fightStarted`, then the fight's first events.
- **Each step**: one `stepAction` with `input.fight` (`autoLeader` plays the
  leader too); its events come wrapped in one `fight` event. Members' HP and
  downed are copied from their units. `unseenFor` counts the seconds since a
  standing monster of the fight last saw a standing member within
  `monsterSight` (the dungeon's `seesHex`, so a crate, which blocks walking in
  the fight, does not hide anyone).
- **The end**, checked after each step: _won_ (the players won), _wiped_
  (the leader, member 0, is down, or the monsters won), _escaped_
  (`unseenFor` reaches `escapeSeconds`, or the leader stands on the arena's
  edge). In every case members take back their bodies' world positions; the
  XP of the monsters downed (level times `xpPerMonsterLevel`, an elite
  `eliteXpFactor` times more) is shared among those who fought, each its
  share rounded up; monsters downed stay down; a group with all its monsters
  down is dead and rolls its room's `fightLoot` into the pack and supplies.
  - _Won_: `fightWon`; members downed stand up with `downedHpAfterWin` of
    max HP; a group of a `boss` room completes the run (`runComplete`). The
    run still ends only by extracting.
  - _Escaped_ (D16): `fleeLootLost` of the pack's items (rounded up), picked
    by the generator, are dropped (`escaped`, with what was lost); members
    downed are injured (`injuryRuns`) and come along at 1 HP; the groups'
    other monsters are home again, asleep, at full health (monsters carry no
    HP between fights), calm for `escapeSeconds`.
  - _Wiped_ (D25): everyone downed is injured, the run ends `wiped`. XP is
    kept; `runSummary` banks nothing (D2); `state.pack` keeps what was lost
    for the end screen.
- Mana, cooldowns and statuses do not carry out of a fight (members carry HP
  only, so mana is full at each fight's start: `manaRefillsAfterFight`).

### Commands

Out of a fight. Every refusal is a sentence ("You can't open a chest during
a fight.", "Walk up to the chest first.", "Brakk can't wear the Leather Cap:
Leather Cap is Common, so it carries no affix, not 1.").

- **`useProp`**, the leader within one hex of the prop: a `chest` rolls its
  loot table once (`propUsed`, `lootFound`); a `camp` gives one free rest
  worth the first rest supply's (refused when everyone standing is at full
  health). Anything else: "There is nothing to do with the bookcase."
- **`useSupply`**: `heal` gives one member `hpShare` of max HP (rounded up),
  or stands a downed one up with it; `rest` gives every standing member
  `hpShare` and runs `minutes.rest`; `survey` draws the room the leader
  stands in and the rooms it leads to on the auto-map (their hexes and the
  rock around them), marks the room surveyed and the others seen, adds one
  to `pack.surveys` and runs `minutes.survey`. Refused when it would do
  nothing.
- **`equip`** an item of the pack on a member, through `withItem`; any
  problem `validateBuild` finds that the build did not have before refuses
  it, in the build rules' own words. What it replaces goes to the pack.
  **`unequip`** through `withoutItem`. HP is clamped when max HP drops.
- **`disassemble`** an item of the pack: its base's `salvage` plus its
  rarity's.
- **`extract`**: the run ends `extracted`; `runSummary` banks the pack.

Every command after the end is refused ("The run is over.").

### Loot

A loot table draws `rolls` entries by weight, each on its own. An item entry
picks a base (its `items`, else any item), a rarity by `dropWeight` (D13),
and that rarity's `affixCount` affixes among those whose `slots` meet the
base's `occupies`, none twice. When too few fit, the item drops to the
highest earlier rarity whose count fits.

### The summary

`runSummary` turns each member's XP into levels from its build's level
(`xpToLevel`), without changing the build. It lists the banked items,
materials and surveys (nothing unless extracted), injuries, rooms visited,
the dungeon minutes, and the main path's `legs`: the run's shape on the
global map (D14).

### Autoplay

`playRun(content, { territory, party, seed, maxSeconds? })` (and
`playFrom(content, state, { maxSeconds? })`) plays a whole run with
`autoLeader`: it drinks a heal for a member under 40%, opens a chest and
uses a camp (when the party averages under 75%) it stands by, eats a ration
under 55%, surveys a room with doors to rooms not seen yet, then walks to
the nearest of: a chest seen and not opened, a camp seen (when worn), a room
seen and not entered, the edge of the auto-map, the end room while the boss
stands. It gives up on a target after 4 seconds without changing hex, and
extracts once the boss is down, nothing is left, or `maxSeconds` (default 1800) of play have passed (a fight going on is finished first). It returns
the final state, the events without the fights' own, and the number of
fights. `pnpm sim --run [--seeds N]` prints, per party, the runs completed,
extracted and wiped, and per run the fights, dungeon minutes and items
found.

## Dungeon map (`packages/core/src/map`)

The contiguous dungeon of a run (M2, second design, Guillaume 18 Dec 2026):
one hex map in world axial coordinates, on the same grid as combat. Pure
geometry; the run rules and the client both read it. Everything is exported
from `run/api.ts`.

| File          | What                                                                                                          |
| ------------- | ------------------------------------------------------------------------------------------------------------- |
| `generate.ts` | `generateDungeon(content, territory, rng)`: plan, layout, props, monster groups.                              |
| `sight.ts`    | `isWalkable`, `seesHex`, `litHexes`, `visibleHexes`, `memberHexes` (standing members' world hexes).           |
| `query.ts`    | `mapBounds`, `roomAt`, `corridorHexes`, `wallHexes`, `propAt`, `walkPath` (A\*, `adjacent` stops beside).     |
| `lookup.ts`   | Per-map caches: a WeakMap keyed by `map.floor` (floor, walls, rooms), props rebuilt when `map.props` changes. |
| `cells.ts`    | Hexes packed into numbers, and `lineIsClear`: the steps of `hexLine`, without allocating.                     |

### Generation

1. **Plan.** `path.legs` legs: the first heads a random compass way, each next
   one turns a right angle (never the same way, never straight back), each
   with `roomsPerLeg` rooms. `branches.count` side paths (at least one per
   forced `branch` room) of `branches.rooms` rooms. Rooms `r0` (the entrance
   template), `r1`..`rN` along the main path, then the side paths' rooms in
   order. Forced rooms take their slot: `farthest` the main path's last room
   (`map.end`), `middle` the main room closest to N / 2, `near` the first
   main room, `branch` the last room of a side path; filler by weight for the
   rest. Each room rolls its radius from its template.
2. **Layout.** The entrance at (0, 0). Each next room is a disc of its radius
   with its outer ring partly worn away, placed the leg's way (north is up the
   screen: world -y) at about 30 degrees of jitter, pulled back towards the
   leg's axis, with 2 to 5 hexes of corridor beyond a 2-hex rock gap. Rooms
   never overlap or touch. A corridor runs middle to middle, bent once by up
   to 2 hexes, as wide as the biome's `corridorWidth` (each half widened on
   its own left so the lanes stay side by side); it may touch only its two
   rooms (and other corridors near their doorways). A side path leaves a
   main-path room (not the last) at a right angle to its leg, each on its own
   origin when it can. A layout that does not fit starts over with new
   jitter. Then `loops` x rooms extra corridors (the fraction is a chance)
   join close rooms that are not forced, so the boss room and the nook keep
   one way in. `Room.links` lists every corridor, both ways.
3. **Props.** The entrance's camp (`stairs-up`) in its middle, the party's
   `start` next to it towards the way on. Per room: its template's camp in
   the middle, a light from `biome.lights` near the middle with `litRooms`
   chance, its chest (with its chance) against the edge, and
   `propsPerRoom` props by weight. No prop on a corridor or a doorway (a room
   hex next to a corridor); a blocking prop is placed only if every floor hex
   stays reachable from `start`. Corridors get a light about every
   `corridorLightEvery` hexes: one that blocks movement hangs on a wall hex
   beside the corridor, one that does not stands on it.
4. **Monsters.** Each room whose template has `encounters` picks one; its
   monsters keep their layout around the room's middle (the encounter's
   positions minus their mean), each moved to the nearest free walkable hex
   of the room when its own is taken. Groups `g0`.. start `asleep`; elites
   are copied from the encounter.

The upper warrens take about 1.6 ms a dungeon (about 12 rooms, 680 floor
hexes, 67 props). `test/map/ascii.ts` prints one:
`pnpm --filter @dungeonsurge/core exec tsx test/map/ascii.ts <seed>`.

### Sight and light

Line of sight is the combat rule: nothing solid strictly between the two
hexes on `hexLine`; solid is rock and props that `blocksSight`. Lit: within
`explore.torchRadius` of a standing member (no line needed), or within a
light prop's radius in its line of sight (computed once per map). Visible:
lit floor hexes within `explore.sightRange` in a standing member's line of
sight, every hex next to a member, and the walls next to visible floor.
Standing members are `RunMember.pos`, or in a fight the member units'
bodies plus `fight.centre`. `visibleHexes` with four members takes about
0.1 ms once the map's cache is built (about 1 ms, once).

## Tests

`packages/core/test/helpers.ts`: `startFight`, `spec`, `knows`, `stats`, `starterSquad`, `act`,
`refusal`, `turnOf`, `nextTurnOf`, `eventsOf`, `damageTo`, `contentWith`, and
`sureContent` (the real data with no misses and no crits). Tests that play
many whole fights state their own time limit. Real-time fights:
`packages/core/test/action/helpers.ts` (`actionFight`, `play`, `once`,
`ofType`); `play` keeps the AI off unless told otherwise. Runs:
`packages/core/test/run/helpers.ts` (`asciiMap`: a hand-made dungeon from
text, `runOn`, `play`, `placed`, `deepFreeze`) and `fake-map.ts`, simple
stand-ins for the map work's sight and walking that run tests on hand-made
maps swap in with `vi.mock("../../src/run/geometry.ts", ...)`;
`run.test.ts` uses the real generator.

## Client (`apps/client`)

Holds the current `CombatState`, calls the queries to show what is possible,
sends commands through `applyCommand` and animates the returned events. It
contains no game rules: if the client needs to know something about the
rules, add a query to `core`. What it still works out from core's public
queries is gathered in `rules.ts`, to be moved into core when convenient.

- **Who is who** (`rules.ts`). `unitPart(unit)` says what a unit is to the
  person playing: `"leader"` (their own character), `"companion"` or
  `"enemy"`, from `isPlayerControlled` and `UnitSpec.role`.
  `playerCommands(unit, controlCompanions)` says whom they give commands to:
  the leader only. The fight controller waits for the player on those turns
  and lets `chooseCommand` play every other one; the action bar only ever
  shows the leader's actions (`playerCharacter`), also while somebody else
  acts.
- **The 3D view** (`scene/`, three.js). An isometric scene: orthographic
  camera, turned 30 degrees, looking down at 40. Everything is made in code,
  except the characters that have a model file (below). The rest of the client keeps working in flat
  ground pixels (`WORLD_HEX` per hex size).
  - `iso.ts` (pure): ground to screen and back, screen directions to ground
    directions (the walking keys), and which figure a click is on.
  - `stage.ts`: the scene, lights, fires, figures by key and the frame loop.
    Screens describe each frame anew (`figure(key, spec, state)`,
    `fire(...)`). It has four levels of quality: it starts at the simplest
    without a graphics card and steps down when frames lag. `?quality=0`
    (best) to `3` in the address fixes the level.
  - Getting ready (`Stage.prepare`, called by every screen through
    `ArenaRenderer.prepare` once its canvas is in place): shaders, textures and
    character models take seconds the first time, so they are made behind a
    cover (`cover.ts`) while time stands still, and nothing is left to make
    when the fight begins. A screen names everybody who may still come (later
    waves, a dungeon's monsters). Figures off screen wait in `pool.ts` for the
    next one who looks the same, so a restart has no cover and no wait. A new
    kind of material that a fight may show later must be in the scene during
    `prepare`, or its first appearance will stutter.
  - `frames.ts`: who draws each frame, in order. A screen that is closed during
    a frame (a fight that just ended) does not draw again, not even in that
    frame.
  - `dungeon.ts`, `textures.ts`, `models/props.ts`: floors, walls and
    furniture. A wall between the camera and a floor is cut low
    (`isLowWall`). A model with `hung` hangs on a wall (`wallMount`) or, where
    no wall is tall enough, shows its `standing` model. `models/scenery.ts`
    holds the building blocks, `models/relics.ts` the furniture left behind
    and `models/wear.ts` the age of the place (fallen fragments, moss, damp,
    cobwebs), which `buildPlace` scatters from the hexes' coordinates: the
    same dungeon always looks the same. Cracks and missing pieces are not laid
    on top: `textures.ts` paints them stone by stone, so that a break ends at
    its stone's edges and keeps its colour. `floorSlab` tells where the slabs
    are, for what is let into one (`models/grate.ts`). `shade.ts` puts the fog of war in every material.
  - `appearance.ts` (pure): what somebody looks like, from the data (`figure`
    of a monster; `appearance`, job `colors` and item `model` of a
    character). `models/humanoid.ts`, `models/beasts.ts` and `models/gear.ts`
    build it, `pose.ts` (pure) moves it, `figure.ts` ties them together.
  - `idles.ts` (pure): what companions do at rest (`ACTIVITIES`, named by
    `action` in idles.json). A pose says where the hands and feet go and
    `limb` finds the angles, from the lengths of the person's own bones, so
    one movement fits every person, coded, VRoid or made of parts. It also
    says what the hands need: `handsFree` stands the torch on the ground,
    `holds` puts a book or a pebble in them. To add one: an entry in
    idles.json, one in `ACTIVITIES`, a case in `idlePose`; look at it in the
    character test (Movement).
  - `models/character.ts`: characters made in VRoid Studio. A build whose
    `appearance.model` is set shows `public/characters/<model>.glb`, clothes
    and all, so its worn armour does not show (held weapons do). The figure
    built in code stands in until the file has loaded, or for good if it
    cannot. The same poses move both: a plain set of bones sits where the
    model has its joints, and `sync` passes their turns on.
    To add one: export it from VRoid Studio as VRM 1.0, run
    `python3 tools/pack-character.py <Model>.vrm` and name the model in the
    preset. `tools/characters.json` says how each one is dressed: the dyes of
    its clothes and the leggings, if any.
  - `models/kit.ts`: characters made of swappable parts (a test, 22 Dec
    2026). `public/characters/people.glb` holds one skeleton and many parts
    (a head, ears, faces, hairstyles, outfits), all our own, written by
    `tools/kit/build.py` (Python with numpy and Pillow; shapes and paint are
    code). It is a VRM, so `models/character.ts` moves it like the VRoid
    characters. A build with `appearance.parts` shows a few parts of it:
    `kitParts` names them, `pickParts` leaves the others out before the file
    is read, and `dye` fills in the character's colours (skin, hair, eyes and
    the two job colours). The outfit follows the armour worn
    (`KIT_ARMOR` in `appearance.ts`: cloth, leather or plate, else plain
    clothes) and its rarity (`fine` in rarities.json).
    To change a part: edit `tools/kit/{body,faces,hair,outfits}.py`, run
    `python3 tools/kit/build.py <part>` and look at it in the character test
    (`wardrobe/`, a button on the setup screen).
  - `pen.ts` draws marks on the ground, `hud.ts` what is written over the
    scene (bars, names, speech), `particles.ts` sparks and flames.
  - `fight/renderer.ts` shows a fight on that stage; in the sandbox it builds
    a room for the arena.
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
  (a new one starts from `emptyBuild` with that job).
- **Loadout and rules (D30)** (`setup/editor.ts`). `ruleOrder(build)` is what
  the editor lists: the loadout of the player's character (its keys, limit
  `rules.loadoutLimit`, with Add and Remove), and for a companion
  `fightLoadout`, every active skill it has learned, with nothing to equip
  and no limit. Reordering has no edit in the core: `withLoadoutMove` moves
  one entry of `ruleOrder` as plain data, writes the whole order to
  `loadout` (so a rule the companion had never listed keeps its place) and
  asks `validateBuild`.
- **Combos in words (D28)** (`comboText.ts`, `setup/comboPanel.ts`).
  `comboParty` turns builds into the `UnitSpec`s that `comboLinks` and
  `ruleNeeds` read, the leader first. `ruleStanding` says whether a
  companion's rule is **live** or **idle** with that party and why, one
  clause per `RuleNeed` ("Idle: no skill in your loadout pays off on
  Marked."); the editor, the build cards and the unit card in a fight show
  it. `comboGroups` groups the links by direction, one sentence per setup
  with everybody who gains from it: "Your companions set you up" and "You
  set your companions up" are always there, with a note when empty (what is
  missing, from `payoffStatuses` and the unmet needs); "Companions set each
  other up", "You set yourself up" and "Idle rules" only when they have
  lines. The panel "Combos in this party" sits between the player's
  character and the companions and is redrawn with the party; the editor
  shows a compact one for the party as it would be with the build being
  edited (`partyWith`), so a change of skill or loadout shows at once.
- **Rules in words (D23)** (`skillText.ts`, `describe.ts`). `describeTrigger`
  writes a trigger from its conditions in the data: one phrase per condition
  type, statuses and terrains by their names, numbers from `skillAttributes`
  at the unit's levels. `targetLacksStatus` reads "is not already Marked";
  `leaderExploits` names what the rule sets up (`statusesCaused`) and, in a
  fight, the leader's skills that pay off on it (`exploitingSkills`).
  `ruleText` is the whole rule ("When ...", then what the skill does),
  `reactionText` a reaction as a rule, `fallbackRule` what a companion does
  when no rule holds (from `rules.companions`). `describeCost` puts the
  action points first, then mana and cooldown; `payoffText` writes a payoff
  from `skillSummary(...).payoff` ("Payoff: against a Marked enemy, +50%
  damage and 1 action point back. Uses the status up."), and `payoffHint`
  the short form for the prompt. A weapon whose attack does not cost
  `rules.combat.actionPoints.attack` says so wherever its attack is shown
  (`describeAttack`, `attackFact`). The editor, the build cards, the unit
  card and the log all go through these; no skill id is special-cased, and a
  condition type the client has never seen still gets words, from its name.
  A new condition type wants a phrase here.
- **Fight screen** (`fight/`, `hud/`). The turn heading and the prompt
  (`hint.ts`) tell the player's turn from a companion's and an enemy's. The
  turn order and the unit card mark the three parts; a companion's card lists
  its rules in order, with their triggers, prices and cooldowns, and its
  reactions. `leaderFocus` is marked on the arena and in the turn order. No
  event carries the focus: the view that plays events back (`view.ts`) copies
  it from the state after the command when an `attacked` or `skillUsed` event
  plays.
- **Action points on screen (D29).** The view follows them one event at a
  time: `turnStarted` sets them, `actionPointsChanged` moves them
  (`applyEvent`). `FightSnapshot.turnPoints` is the scale of the display, the
  most the acting unit has had this turn (`turnPointsAfter`: reset at
  `turnStarted`, raised by a refund or a buff that goes above). The meter in
  the action bar (`hud/actionBar.ts`) shows the unit whose turn is drawn,
  whoever plays it: one pip per point (`pointPips`: left, spent, what the
  action looked at would spend, what it lacks) and "4 / 6"; the acting unit's
  card repeats it above its movement. Every button carries its price
  (`attackCost`, `skillSummary(...).apCost`); `attackBlocker` and
  `skillBlocker` give the sentence for one that cannot be used, shown on the
  button, in the detail line and, on a click, as the prompt. An action does
  not end the turn: the prompt then says what is left (`turnLeft`: "3 action
  points and 2 hexes left") and offers Space; `canStillAct` tells points that
  buy nothing more, `nothingLeftToDo` the turn where only Space remains. The
  turn is never ended for the player.
- **Payoffs while aiming (D28)** (`rules.ts`, `highlights.ts`).
  `payoffPreviews(state, skill, target)` lists the units on which the aimed
  skill's payoff would hold, from `payoffStatusesHeld` over the units its
  effects reach (`walkEffects`, the same walk `strikePreviews` makes; a
  strike's estimate is multiplied by `payoff.damage` there). The highlights
  carry them: `payoffUnits` (every unit in reach carrying the setup, ringed
  in the arena in `THEME.payoff`) and `payoffs` (for the hex under the
  pointer). The prompt says what the payoff gives or why there is none here;
  the action bar tags a skill whose setup is in reach. On unit cards
  `exploitableStatuses(leader, unit)` flags the statuses a skill of the
  leader's loadout pays off on, with those skills in the tooltip.
- **Log** (`log.ts`, with `names.ts` for the fight at hand). `describeEvent`
  gives one sentence per event, or null for one that is deliberately silent:
  an `actionPointsChanged` that pays for an action (the first event of its
  command), which shows on the points themselves. A refund after `paidOff` in
  the same command reads "Brakk gets 1 action point back (5 left)."; any
  other gain or loss says so. `paidOff` reads "Brakk's Cleave pays off on
  Giant Rat B: it is Marked." The log also says why a companion used a rule
  (its trigger, in the words of that fight), when it attacks the leader's
  target, and whom a reaction protected (`reacted.protects`, worded after the
  reaction's rule type). `test/log.test.ts` lists every event type of the
  contract: a new one fails to compile there until it has a sentence or a
  decision to stay silent.
- **Playback** (`fight/player.ts`, `timing.ts`). Events play one at a time;
  `eventTiming` gives each its pause. A unit the AI plays now sends several
  commands a turn: the controller waits `AI_DELAY_MS` before the first and
  the shorter `AI_FOLLOW_MS` before the next ones of the same turn, so a
  companion's second rule follows its first without a new beat.
- **Losing (D25).** The last log line and the end screen say that the fight
  was lost because the leader went down (`endSentence`, `endSummary`).
- **Real time with pause is the main mode (D32).** The setup screen's
  "Combat: Real time with pause | Turn-based" (`SetupModel.mode`, `COMBAT_MODES`
  with the main mode first) starts on real time; turn-based stays a choice.
  A link without `mode` plays in real time; `mode=turn` asks for turns, and
  the links the client writes always say their mode.
- **Action combat** (`action/`, GDD 6.8). `SetupModel.mode` `"action"` opens
  `action/screen.ts` instead of the turn screen. Its HUD and input are
  `action/mount.ts` (`mountActionHud`: leader panel, unit cards, skill bar
  and queue, log, cast overlay, callouts and ticker, pause banner, controls,
  keys and mouse, the frame loop that advances the fight); the sandbox
  screen lays those parts out around the arena, and a run's world screen
  mounts the same parts over the dungeon. `action/fight.ts` starts the fight with `createActionFight` on the
  same `encounterSetup` and calls `stepAction` once per
  `rules.action.tickSeconds` of real time (`clock.ts`: a fixed-step
  accumulator, at most a few steps a frame); Autoplay passes
  `{ autoLeader: true }` as its 4th argument. Input goes by physical key
  (`KeyboardEvent.code`, `input.ts`), so Z Q S D on AZERTY walk; the mouse
  aims; a click, the digit keys and Space become one `act` per step
  (`aim.ts`: the enemy nearest the pointer, the valid unit nearest it from
  `skillTargets(turnView(...))`, the hex under it, or the leader's own hex).
  The engine accepts or refuses; `refused` sentences show near the skill bar.
  The arena is the turn screen's renderer, with units drawn between hex
  centres (`setPositions`, world units times `hexSize() * sqrt(3)`) and its
  `layers` for what real time adds (`overlay.ts`: cast areas filling up as
  they come due, cast bars, the attack reticle). Events go through the same
  `animate` (floating numbers, payoffs) and, for the log, `action/log.ts`
  (`describeEvent` plus lines for casts, whiffs and dodges; turn bookkeeping
  stays silent). `window.__ds.action` gives scripts the state, the events,
  the acts sent, the queue, the speed, the callouts and headless `steps(n)`.
- **Real time with pause** (action combat, Baldur's Gate / Pillars style).
  Space, P or Esc pause; paused, the player still aims and gives orders.
  Orders go into the action queue of `action/fight.ts` (`orders.ts`: up to
  3; a plain order replaces it while the fight runs, Shift or a pause adds to
  it). Each step the head of the queue is read against the state
  (`readiness`: wait while the leader winds up, dodges or lacks the action
  points; walk straight towards a target out of reach; drop a target already
  down) and sent as `input.act` when ready; an order the engine refuses is
  dropped with its sentence ("Swipe was dropped from the queue: ..."). A
  right click, or a left click on open ground, sets a walk destination
  steered with `input.move`; the walking keys override it. After each step
  `autopause.ts` may pause the fight with a reason for the banner (an enemy
  area skill that can hurt the party, a companion or the leader below 30%
  health, the queue run out); the choices and the game speed (0.5x, 0.75x,
  1x: the clock feeds `stepAction` speed x real seconds) are kept in
  `localStorage` (`settings.ts`). Readability: `overlay.ts` paints enemy
  area skills red, pulsing, with a ring and the seconds left, enemy aimed
  blows as a line and a mark on the target, skill banners over casters,
  callout bubbles and the queue's ghosts; `chatter.ts` keeps the banners,
  bubbles and the "what's happening" ticker in fight seconds, so a pause
  holds them. Keys stay physical codes: the dodge moved from Space to F.
- **Callouts** (`callouts.ts`). Core's `setupCallout` / `payoffCallout`
  give the lines (`statuses.json`, `callouts`); the client says them on
  `castStarted` of a skill and on `paidOff` in action combat (a setup line
  at most every 4 s per character, a payoff every 2 s: `fight.ts`), as a
  bubble and a quoted log line, and on `skillUsed` / `paidOff` in the turn
  log (`fight/player.ts`).
- **Dungeon run or single fight (M2)** (`setup/model.ts`). `SetupModel.kind`
  is `"run"` (the default: a territory from `territories.json`, the same party
  slots, seed and combat mode, "Start the run") or `"fight"` (the sandbox, as
  in M1). A link with an `encounter` is a single fight. `setupProblems` asks a
  run for a territory instead of an encounter; `levelWarning` compares the
  party with the territory's level (`tunedFor`).
- **World screen of a run** (`run/screen.ts`, Guillaume's continuous
  dungeon). One screen for the whole run, on the arena renderer: no switch
  to another screen when a fight starts.
  - _The core behind one door_ (`run/core.ts`). `RunCore` bundles
    `createRun`, `stepRun`, `applyRunCommand`, `visibleHexes`, `litHexes`,
    `isWalkable`, `toWorld` / `toFight` and `runSummary`; `main.ts` passes
    `realRunCore`, tests pass fakes. `run/session.ts` holds the `RunState`,
    its events and the run log; it changes only by `step(input)` (`stepRun`)
    and `send(command)` (`applyRunCommand`, a refusal keeps the core's
    sentence), and asks the core what is seen and lit once per state.
  - _Pausing is the client's_: a paused run, exploring or fighting, is not
    stepped. `ActionState.paused` is not used.
  - _Drawing_ (`run/world.ts`, on the renderer's `stage`, world pixels).
    The dungeon is built once from the floor hexes and the rock around them.
    Fog (`run/fog.ts`): unseen hexes black, explored but not visible dark and
    nearly colourless, visible ones darker the farther from a light
    (`lightLevel`: torches of standing members at `explore.torchRadius`,
    light props at their radius, a soft falloff; lit by `litHexes`). The
    party stands at `RunMember.pos` (drawn between the last two steps), torch
    in hand; monsters asleep are at their homes when their hex is visible,
    fallen ones where they fell. `figureKeys` names the figure of each fight
    unit, so the same figure explores and fights.
  - _Camera_ (`run/camera.ts`, pure). Follows the leader with an exponential
    ease (jumps when very far), mouse-wheel zoom between `ZOOM_MIN` and
    `ZOOM_MAX`. The renderer's `setCamera` sets the view centre and zoom, and
    `offset`, the world pixel of the fight's centre hex.
  - _Exploring_ (`run/explore.ts`). A fixed-step clock (`action/clock.ts`)
    calls `stepRun` every `rules.action.tickSeconds` at the game speed
    (shared with the fight settings). Walking keys by physical code
    (`exploreInput`: held keys send `move` and `goTo: null`); a left click
    on an explored floor hex sends `goTo` once (`clickRefusal` says why
    not). Space, P or Esc pause exploring.
  - _Fights in place_ (`run/fightLink.ts`). When `state.fight` is set the
    world screen mounts `mountActionHud` over the view with an `ActionFight`
    that starts from `fight.action` (`startActionFight(..., { initial })`)
    and whose stepper is `stepRun(state, { fight: input })`: the HUD keeps
    its queue, log, callouts, auto-pause and pause, the run stays the truth.
    The HUD works in fight coordinates throughout; the renderer draws the
    arena at `offset = hexToPixel(fight.centre)` inside the world (the
    dungeon is the floor), so the pointer, the tokens and the overlay
    need no other transform, and the leader's input reaches `stepRun` in
    fight coordinates. Monsters on hexes the party cannot see are hidden
    (`hiddenUnits`, through `toWorld`; `ArenaModel.hidden`) and left off the
    enemy cards. Members not in the fight (downed before it) stay drawn by
    the world. `fightStarted` shows "Spotted by the Goblin den!" and, with
    `ActionSettings.pauseWhenSpotted` (default on), pauses the fight with
    that reason; `fightWon` and `escaped` show banners. When the run's fight
    ends (or a script stepped the run past the HUD's fight), the HUD is taken
    down on the next frame and mounted again if a fight is still on.
  - _Panels_ (`run/panels.ts`, `run/status.ts`, collapsible sides). Party
    (HP from `memberMaxHp`, downed, injuries, XP, a heal per member, gear
    with "Take off"), supplies (a heal asks who; rest; "Survey this room")
    and pack (items by `itemLabel`, "Equip on...", "Disassemble",
    materials, survey data); during a fight they are off with a sentence
    (`packLocked`). The top bar: the room where the leader stands
    (`whereText`, "A corridor" between rooms), the dungeon clock, speed,
    pause, "Pause if spotted", and "Leave the dungeon" (off in a fight).
    Props next to the leader offer a button (`propOffers`: "Open the
    chest", "Rest at the old campfire") that sends `useProp`. The auto-map
    (`run/minimap.ts`) draws explored floor, brighter where seen.
- **Run log** (`run/log.ts`). `describeRunEvent(content, before, after,
event)` gives one sentence per `RunEvent` (rooms by their template's name,
  groups by their encounter's, members by their build's, props by their
  data name), or null for `fight` (its events go to the fight's own log).
  `test/run.test.ts` lists every run event type: a new one fails to compile
  there until it has words.
- **End of a run** (`run/end.ts`, from `runSummary`): the outcome, complete
  or not, dungeon time, the run's shape (`summary.legs` as a small polyline
  from the entrance and "North 3 rooms, then East 2", `legsText`: how it
  inscribes on the global map, D14), what was banked (or lost), survey data,
  XP, levels and injuries per member. "New run" keeps the party with a new
  seed; "Keep this party" (`run/keep.ts`) saves each member's build as the
  run left it, at the level the summary gives, in the build library (a
  preset becomes a new build of the player's own, a build already theirs is
  updated) and puts them in the setup slots. Runs are played in real time
  whatever the combat mode (turn-based fights inside runs come later); the
  turn screen keeps its `setup` / `onFinish` options for then.
- **Deep links** (`params.ts`): `encounter`, `party`, `builds` (the leader
  first, then the companions, `-` for an empty place), `seed`, `speed`, `auto`,
  `control` and `mode` (`turn`; real time without it, D32). A run has no link
  yet: it starts from the setup screen. A sandboxed frame gives the page no
  query string: everything is reachable from the setup screen.
- **Checks.** `pnpm test` covers the pure parts (setup model, rules and
  combos in words, log lines, the view's playback, who the player commands,
  prompts, the action bar, and the world screen's camera, fog states, keys,
  run log, panels' text, legs, session and fight link, on hand-built run
  states and a fake `RunCore` in `test/run.test.ts`). Setups and payoffs
  the data does not have are invented in `test/helpers.ts` (`payoffData`, `payoffParty`). `pnpm smoke`
  drives the built client in Chrome under a strict content security policy:
  the setup screen with its combos panel, a deep-linked fight, several
  actions in one turn with the action points on screen, both editors and a
  sandboxed frame, action combat, and a dungeon run (start, walking keys
  and the explored set growing, a click walking there, fights in place on
  Autoplay, a chest or camp near the entrance, extract, the end screen with
  the run's shape, "Keep this party"; `window.__ds.run` gives scripts the
  run's state, events, log, `send(command)`, headless `step(n, input)`,
  `visible()` and `hexPage(hex)`); see `apps/client/scripts/smoke.mjs`. The sandbox passes
  pick a single turn-based fight first. It reads every id
  from the running page and does not depend on what the AI chooses.

## The data editor

"Edit game data" on the setup screen (`apps/client/src/editor`) edits every
file of `packages/content/data`: jobs and skills as trees, the rest as lists,
all with one form.

- **It is built from the schemas.** `packages/content/src/shape.ts` turns the
  Zod schemas into plain data; `drafts.ts` cuts the files into collections of
  entries ("skills", "brawl.moves"). A new field or a new file shows up in the
  editor by itself. The comment above a field in its schema is the help shown
  under it (`apps/client/fieldHelp.ts`): write it for the person who fills it
  in. Which field chooses from which list is read from the data (`links.ts`).
  Only the tree view knows field names (`parents`, `job`, `prerequisites`).
- **Changes are drafts**, one per entry, with the entry as it was when the
  change began. They are kept in the browser and, on the published page, in
  the `drafts` collection of the page's database (the artifact must declare
  the `db` capability). The game boots with them applied, as long as the
  result is valid data.
- **Into the repository:** save the documents of `drafts` (or what "Copy my
  edits" gives) to a file, then `pnpm content:apply <file>`. It writes nothing
  if the data would be invalid, and leaves out entries that changed in the
  repository since, unless `--force`. Then open a pull request as usual. Once a
  build with the change is published, the page drops the draft by itself.
- An entry's id never changes in the editor, since other data and voice files
  refer to it: change its name instead.
