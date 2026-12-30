# Architecture

How the code is organised and the contracts between its parts. Read this
before changing anything in `packages/core`.

## Packages

```
packages/content   game data (JSON) + schemas + validation + lookups
        ^
packages/core      rules: combat, character builds, encounters, the dungeon, runs
        ^
apps/client        browser UI: draws the state, passes on the player's input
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

| File                | What                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `stats.json`        | The six stats.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `rarities.json`     | Item rarities: affix counts, `dropWeight` (chance of a looted item's rarity), extra `salvage` materials.                                                                                                                                                                                                                                                                                                                                                                                          |
| `slots.json`        | Equipment slots.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `jobs.json`         | The job tree, and the types of weapon each job allows (`weapons`).                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `skills.json`       | Every skill: active (`move`, and for companions and monsters `use`: when they use it) or `passive`.                                                                                                                                                                                                                                                                                                                                                                                               |
| `statuses.json`     | Temporary conditions on a unit: `polarity`, yes-or-no `flags` (root, stun, taunt, hidden), `rules`, the `symbol` on its badge over a head (`fight/badges.ts`), and the `callouts` companions say when they lay one or follow up on it.                                                                                                                                                                                                                                                            |
| `terrains.json`     | Ground set on fire, frozen or charged: what it does to who stands on it, how two of them react. `look` names the kind of magic it is drawn as.                                                                                                                                                                                                                                                                                                                                                    |
| `looks.json`        | The kinds of magic and blows as they are drawn: the shape their effects are cut out as and three colours. Every move and every ground names one in `look`.                                                                                                                                                                                                                                                                                                                                        |
| `affixes.json`      | Item affixes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `items.json`        | Item bases, with the `salvage` materials each gives when disassembled. `unique`: the only one there is, a gift, never found by chance.                                                                                                                                                                                                                                                                                                                                                            |
| `weapons.json`      | The types of weapon (D45) and the attacks each has.                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `monsters.json`     | Monster kinds: stats, attack, skills, how they fight, their look, and `variants` of it for the others in a pack. `boss`: the one a dungeon leads up to, with the skill it shows as it comes in (`entrance`).                                                                                                                                                                                                                                                                                      |
| `arenas.json`       | What the place of a single fight is made of: `floor`, `tall`, `arches` in the back walls, a `fire`, what `blocks` the way, the `corners`.                                                                                                                                                                                                                                                                                                                                                         |
| `families.json`     | Families of monsters and how each fights (`manner`). See "Families of monsters".                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `encounters.json`   | Fights: the `arena` and its size, where the player's party and the monsters start, `waves` that come later (when few are left `standing`, or the first of them is `hurt` so much), elites (D14; `boss` as in `monsters.json`), recommended party level.                                                                                                                                                                                                                                           |
| `presets.json`      | Ready-made builds for the player's character.                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `companions.json`   | The people who can come along, one entry each: look, `personality`, fighting style, build, what is `special` about them, voice `lines` and `bonds`.                                                                                                                                                                                                                                                                                                                                               |
| `parties.json`      | Parties of four: a preset and three companions.                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `materials.json`    | Crafting materials, each of a rarity (D12, D13): looted or salvaged from gear.                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `crafts.json`       | Crafting professions (D22): each companion has one (`craft` in `companions.json`, carried over to its build), each material names those that use it. `player`: the player's own, cartography (D4).                                                                                                                                                                                                                                                                                                |
| `guilds.json`       | The guilds of the city: their craft, their `hall` (a building in `city.json`), and the quartermaster: what they say, sell and buy, with prices.                                                                                                                                                                                                                                                                                                                                                   |
| `recipes.json`      | What can be made in the city: the craft (the player's, or one a guild keeps), what it `needs`, `surveys`, what it `makes` (`kind`: a plain `item`, or a `supply`). `page` in `crafts.json` is the title of its page.                                                                                                                                                                                                                                                                              |
| `supplies.json`     | What a party carries and uses up in a run (D16): heal, rest, survey, chart (a map drawn in town: shows the main way or the chests).                                                                                                                                                                                                                                                                                                                                                               |
| `loot.json`         | Loot tables: `always` (sure to be there), then rolls and weighted entries (an item, a material, a supply, nothing).                                                                                                                                                                                                                                                                                                                                                                               |
| `interests.json`    | What companions take an interest in while exploring (books, shiny things...): lines with `{name}` and `{prop}`. Flavour only.                                                                                                                                                                                                                                                                                                                                                                     |
| `idles.json`        | What companions do at rest while exploring (sit, stretch, warm their hands): `action`, `seconds`, `everyone` or only those with the habit, `warmth` for what is done beside a `warm` prop. `offered`: only done at something in the town that offers it (`things` in city.json), by companions and by the player; what the player is asked there ("Read the notices"). Only to be looked at.                                                                                                      |
| `props.json`        | Things standing on a hex: blocks move or sight, `light` radius, `chest` loot table or `camp` (one free rest), `warm` (a fire), `interests`, placeholder glyph. `hidden`: what it turns out to be once noticed, and the `signs` that give it away; `door`: a shut way, what it `opens` as and for which craft.                                                                                                                                                                                     |
| `biomes.json`       | The look of a kind of place: floor and wall colours, weighted props, props per room, light props, the `camp` (an arena) the party waits at on the start screen, share of lit rooms, corridor lights, corridor width; `layout`: corridor length, worn walls, scenes per room, collapses.                                                                                                                                                                                                           |
| `rooms.json`        | Room templates: `radius` range, encounter pool, fight loot, `chest` (a prop and a chance, and `at` for its own place), `camp` (a prop), `furniture` set out by hand (offsets from the middle; one hex outside hangs in the wall), `floor` (`slabs`, `cobbles` or `broken`; slabs unless named), `tall` (higher walls), `again` (the room a run gets instead every second time), the `shapes` it can have and the `scenes` that fill the rest of it, boss flag.                                    |
| `finds.json`        | The kinds of things a party can find (a treasure room, a trap): a room names its kind in `find`, a run keeps `finds`, and quests count them. `findsIn(content, territory)`: the kinds every run there holds.                                                                                                                                                                                                                                                                                      |
| `hiding.json`       | How well things are hidden (`schemas/secrets.ts`): who notices them by themselves (`notice`), who with an `eye` for them, and which companion stops at a sign and wonders (`hunch`): each a `radius` and a `chance` per second.                                                                                                                                                                                                                                                                   |
| `traps.json`        | Traps (`schemas/secrets.ts`): the prop nobody takes for one (`hidden` in props.json says what it turns out to be), the `places` it is made for, `delay`, `radius`, `harm`, the `craft` that takes it apart and what that gives (`salvage`), what it `leaves`, its `lines`. `line`: it strikes along a row of hexes instead of all round. `cloud`: what it leaves in the air.                                                                                                                      |
| `puzzles.json`      | Doors that open once a puzzle is solved (`schemas/secrets.ts`): the `door`, the `text` read at it, and a `rule`: an `order` to touch things in, `lights` that stir their neighbours, or `dials` whose signs are carved in rooms near by.                                                                                                                                                                                                                                                          |
| `events.json`       | Odd encounters: a prop, a text, and choices. A choice may need a supply or a craft; one of its `outcomes` happens, by weight, with `effects` (loot, heal, harm, reveal, disarm, ambush).                                                                                                                                                                                                                                                                                                          |
| `shapes.json`       | Room outlines: blocks of floor less blocks of rock, counted from the back corner. Mirrored ones are used too.                                                                                                                                                                                                                                                                                                                                                                                     |
| `scenes.json`       | Small groups of props that belong together: where they stand (`wall`, `corner`, `open`), the `turns` allowed, `pieces` with their offsets and the way they face.                                                                                                                                                                                                                                                                                                                                  |
| `territories.json`  | How runs are generated: `biome`, main `path` (`legs` with `roomsPerLeg`, or with `rooms`: every room by name, in order), side paths (`branches`), entrance, forced rooms (`farthest`, `middle`, `near`, `branch`), filler, `loops`, starting supplies. `newcomers`: whoever falls wakes at the last camp. `meeting`: people found on the way. `next`: where the door leads once the boss is beaten. `secrets`: how many hidden rooms, craft doors, traps and events a run there holds, and which. |
| `difficulties.json` | What the player can choose at the door (D39): `levels` above or below their own, shares of `monsters` and `loot`, how monsters take turns (`pressure`: so many `more` at once in all, the time `apart`), how much more often gear is fine (`rarity`), how many draughts and rations there are (`healing`), and on a harder one a `longer` way (more `legs` and `camps`) with so many `elites` on it. One is the `usual`.                                                                          |
| `elites.json`       | Elites met on the way (D43): which `monsters` it can happen to, their `names`, the `extraSkills` that make the fight different (the `look` of the first one colours them) and their `toughness`.                                                                                                                                                                                                                                                                                                  |
| `meetings.json`     | People found in the dungeon who come along: where (`room`, with a camp), who and how good they are now (`members`), the `talk` with its answers, a `gift`, a word after a fall (`again`), the talk `after` the boss. A line may have the view go to a prop of the room (`shows`).                                                                                                                                                                                                                 |
| `quests.json`       | Quests: how many notices a board has and how many one can take, how rewards grow, the `first` quest, and the `templates` they are drawn from (guild, words with blanks, goal, how many, what the guild `lends` for it, levels, weight, reward).                                                                                                                                                                                                                                                   |
| `combat.json`       | How fights feel: ticks, the dodge, turns to strike, answers and openings, how companions think (`minds`), `moves`.                                                                                                                                                                                                                                                                                                                                                                                |
| `sounds.json`       | Which sound plays when: takes, volumes, what each move sounds like.                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `rules.json`        | Tuning numbers: combat formulas, loadout limit, elite bonuses, the run (`run`: clock, XP, injuries, how a run fits its party (`scaling`), what companions find for their craft (`craftFinds`); `run.explore`: torch, sight, monster sight, escape, follow, companion roaming and props, walk factor).                                                                                                                                                                                             |

And `receptionists.json`: who may register a new adventurer: look, clothes,
`manner` (a note for writers), and optionally `lines` (by the id of a line of the registration's `talk`) and `remarks` (by skill) in their own words.

Adding a data file: JSON in `data/`, schema in `schemas/`, key in
`ContentSchema` and `rawContent`, map in `lookup.ts`, id set in
`validate/context.ts`, duplicate-id check in `validate/basics.ts`, checker,
and a mutation test.

## Combat (`packages/core/src/combat`)

Fully action combat, the game's only combat (D36): the player's character
acts at once, companions and monsters do few things, and time never waits.
The rules of play are in `docs/design/06-08-combat.md`; the contract is
`types.ts`.

- **`CombatState`** is plain JSON: the time, the arena (its floor, as a list
  of hexes), the units, their bodies (where they stand, what they are doing),
  the ground set on fire or frozen, the waves still to come, the opening on
  offer, the winner and the generator's state.
- **`createCombat(content, setup)`** starts a fight.
  **`stepCombat(content, state, input, ticks?)`** lets time pass by one or
  more ticks of `combat.tickSeconds` (0.02 s) and returns the new state and
  the **`CombatEvent`s**: everything that happened, for the screen, the
  sounds and the simulation. **`joinCombat`** adds units to a fight going on
  (a second group of monsters in a run). None of them modifies its input; the
  same state and inputs give the same fight.
- **`CombatInput`** is what the player's hands do: `move`, `aim`, `attack`
  (the button, down or not), `skill`, `special` and `dodge` (pressed). There is nothing to pause: a client
  that stops stepping has paused.

Positions are points on a plane (`Vec`, `space.ts`) and bodies are circles.
Hexes only draw the floor: walls are the hexes that are not in it. One hex is
one unit of distance from middle to middle.

| File                       | What                                                                                                                              |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `types.ts`                 | State, bodies, setup, input, events.                                                                                              |
| `engine.ts`                | Starting a fight, one tick, walking and pushing, waves, the end.                                                                  |
| `arrivals.ts`              | Units coming in: at the start, with a wave, or called by a monster (`calls`).                                                     |
| `leader.ts`                | The player's character: the chain of blows, skills, presses kept a moment (`buffer`), the dodge.                                  |
| `turns.ts`                 | Which monsters may close in, and when the next blow may start.                                                                    |
| `minds.ts`                 | Companions: a few times a second each scores everything it could do and does what scores best.                                    |
| `peril.ts`                 | Where it is dangerous: every blow on its way, what keeps falling, bad ground, and the nearest safe place.                         |
| `leash.ts`                 | How many walking steps companions are from the player's character, and what would take them past the leash.                       |
| `monsters.ts`              | Whom monsters go for, and their turns to strike.                                                                                  |
| `combos.ts`                | Companions answering what the player lays, and opening an enemy for the player.                                                   |
| `moves.ts`                 | Starting a move, giving it up, landing it.                                                                                        |
| `reach.ts`                 | What a move reaches: arc, circle, line, single target, spot, dash.                                                                |
| `effects.ts`               | Damage, healing, statuses put on and taken off.                                                                                   |
| `statuses.ts`, `ground.ts` | What statuses and ground do, read from their `flags` and `rules`. No status or terrain is named in code.                          |
| `formulas.ts`              | Every formula: health, walking speed, damage, armor, blocks. Coefficients come from `rules.combat`.                               |
| `arena.ts`                 | Walls: what stops a shot or a walker, and the way round.                                                                          |
| `talk.ts`                  | Who may say what, and when.                                                                                                       |
| `context.ts`               | The working copy of a tick and the queries the other files share (`moveOf`: the move behind a skill, scaled to the unit's level). |
| `auto.ts`                  | `autoInput`: plays the player's character the way a person might, for "Auto", tests and simulation.                               |

### Moves

Everything that strikes, heals or shields is a **move**: `windup`, `active`
and `recover` seconds, a `shape`, `power` or `heal`, a push, statuses,
ground, a shield. There are three places for them, all in one schema
(`packages/content/src/schemas/combat.ts`):

- `weapons.json`: the types of weapon and their attacks, by the ids of moves in
  `combat.json`. `basic` blows, one after the other, for the player's character,
  one `strike` for companions. `heavy` and `special` (which needs a cooldown)
  are optional while not every type has its own. An item names its type in `attack.type`, a job the
  types it allows in `weapons` (`wieldProblem` in `core/src/character` says who
  may fight with what).
- `skills.json` `move`: what an active skill does. Numbers may be plain (`5`)
  or grow with the skill's level (`{ "base": 5, "perLevel": 1 }`).
- `combat.json` `moves`: the weapons' blows and the monsters' own.

The attack button (`leader.ts`): let go within `player.hold` seconds it is a
basic blow, and the time the tap took counts as windup, so nothing lands later
for it; held longer it is the heavy one, again and again. With a type that has
no `heavy`, holding strings the basic blows together.

**Masteries** are skills with a `weapon` in place of a `job`, and `mastery`: a
list of what they change (`power`, `reach`, `shots`, `applies`...) and in which
attack (`of`: `basic`, `last`, `heavy`, `special`). `mastered` in
`content/src/scaling.ts` works a change into a move, and `moveOf` in core does
so for whoever has learned it, so nothing else needs to know of them.

What a move can do besides striking, for weapons and skills alike: `parry`
(blows do nothing for a moment and whoever struck from close by gets a status;
what falls on the ground or bursts all round, `canParry`, goes through),
`bursts` (a shot goes off where it stops), `repeats` (a `spot` keeps falling on
its place, `CombatState.falling`, event `fell`), the shape `wall` (a stretch of
ground across the way), and `then` and `fan` (below).

A companion's skill also says **when it is used** (`use.when`): `answer` (the
player just laid one of these statuses), `open` (lays a status for the
player), `hurt`, `ailing`, `fighting` (an ally), `shelter` (a hard blow
is coming at an ally), `crowd` (enemies on an ally) or `attack`. A passive says what it
changes (`passive`: health, flanking, a guard zone, a block, stronger ground).

Damage is (weapon damage + half of the move's stat) times the multipliers of
the move, the statuses, the flank and the payoff, minus half of the target's
armor.

### Payoffs and combos

`move.payoff` is a bonus when the target carries one of its `statuses`: more
damage (`power`), another status (`applies`), the skill ready again
(`readies`), the status used up (`consumes`).

- **Answers**: when the player's character lays a status that a companion's
  `answer` skill waits for, one companion follows up, at most once every
  `answers.every` seconds and the same one every `answers.own`. Whoever has no
  such skill strikes with its plain blow times `answers.force`. On the statuses
  in `answers.together` all of them come at once. A heavy or special attack of
  the player's without a status is answered with a plain blow (`answer` in
  `combos.ts`). Event `answered`.
- **Openings**: at most once every `openings.every` seconds a companion lays
  a status that one of the player's equipped skills pays off on. That skill is
  ready at once and lit for `openings.seconds`. The weapon's `heavy` attack
  counts as well (`leaderPayoffs`). Companions take turns (`Body.openedAt`).
  `paidOff.with` names who had laid the status, when it was somebody else.

`packages/content/src/combos.ts` reads from the data which statuses a skill
brings about and which its payoff waits for; the workshop's combos panel
is written from it.

### Turns to strike

`turns.ts` decides for every monster and for everything meant to harm, plain
blows and skills alike (what helps their own side does not count). The limits
are `attackers.party` in `combat.json`, and `attackers.alone` while only one
character stands:

- `onOne` blows at most are on their way to one character, `total` in all;
- two blows fall on the same character at least `apart` seconds apart. What a
  blow would strike on the way counts too, not only the one it is meant for;
- the same skill is not used on somebody again within `sameSkill` seconds,
  whoever has it;
- `sweeping` of the blows on their way at most take a stretch of floor
  (circles, places, rushes, shots); the others are swings at arm's length;
- a blow waits while, together with those on their way and with bad ground, it
  would leave somebody no way out on foot, `react` seconds after it starts
  (`escape.ts`). A blow alone is always allowed;
- no monster spoils more ground (`leaves`) where more than the share `spoilt`
  of the floor round its target is burning, frozen or webbed already.

A harder run may add to `total` (`pressure.more`), never to `onOne`, and the
data check refuses blows that fall closer together than a dodge takes to come
back.

Whoever could strike soonest closes in, so a monster that has just struck
steps back and another takes its place; the rest circle at `waitDistance`. Somebody who walks into a blow meant
for a companion can still be struck twice in a row. `Body.blows` remembers when
each move last fell on a character.

A monster's blow turns with its target for the first part of its `windup` only
(`attackers.follow`, or the move's own `follow`), then goes where it was
aimed, so that stepping aside works. `Body.next` holds what follows a move by
itself (`then`): monsters aim each anew and start it when `mayStrike` lets
them, blows of one row at least `attackers.chained` apart. The data check
refuses a row that leaves no time for a dodge between two of its blows. The
player's row goes on the same way without waiting. A stun, a dodge or a heavy
blow ends it (`stopMove`).

### What only monsters do

- **`calls`** (on a skill's move) brings `count` monsters of a kind to the
  caller's side, never more than `most` of them at once. `UnitSpec.brood` holds
  them ready, scaled like their caller. They belong to no group of the
  dungeon's: they give no XP and no loot, and count for no quest.
- **`climbs`** takes a monster out of reach for up to `seconds`, or until
  those it called are down. `Body.aloft` says so; `pos` is then its shadow, which
  goes after its target. `monsters` and `foesOf` leave it out, `standing` has it,
  so the fight goes on. It comes down with the move `lands`, a circle in
  `combat.json`, which waits for its turn like any other blow. The events are
  `climbed` and `cameDown`.
- **`scatter`** (on a spot) lets a spell fall on `places` more spots, up to
  `within` hexes from the first. `MoveState.around` has them from the start, so
  each has its warning; `placesOf` lists those no wall cuts off.
- **`use.wounded`**: a monster keeps the skill until it has less than this
  share of its health.
- A monster `steady` in `monsters.json` can't be stopped in a `heavy` move, so
  what a boss must get done (a call, the way to the roof) is heavy.

### Families of monsters

`families.json` says how each family fights, whatever skills its kinds have
(`manner`, all of it optional): how they wait (`waits`), get out of reach after
a blow (`fallsBack`), stand behind their own (`ranks`), run when one falls
(`routs`), whom they rather go for (`preysOn`), what the fall of one does to the
others (`avenges`), and getting up again (`rises`). Nothing in code names a
family, and all of it stays within the turns to strike.

- `monsterUnitSpec` takes the dungeon's level: what has a higher `from`, or is
  in a higher step of the monster's `later`, is left out. In a run that is
  `scale.level`, or the territory's; in a single fight `recommendedLevel`.
- `UnitSpec.manner` holds what is left. A boss has an empty one.
- `Body.fallen` is a heap (`heaps.ts`): it stands for the rules, can be struck
  and broken, does nothing, and takes no statuses. Companions go for `threats`,
  which leaves heaps out. When only heaps are left they
  are all downed. Events: `fellApart`, `roseAgain`; `downed` comes only when it
  is over, so XP and quests count it once.
- `Body.flight` and `Body.backUntil`: running, and getting out of reach. The
  event is `routed`.
- `pull` on a move drags whoever it strikes towards the striker; a shield stops
  it, as it stops a push.

### Queries

For the screens: `moveOf` (a skill's or weapon's move at the unit's level),
`skillRefusal` (why a skill does nothing now, in a sentence), `reachOf`,
`leader`, `standing`, `longCast`, `hasStatusFlag`, `walkSpeed`,
`damageAfterArmor`. If a screen needs to know something about the rules, add a
query here.

### Voices and sounds

- **What plays when** is `sounds.json` (schema `schemas/sounds.ts`, checks `validate/sounds.ts`): the sounds, what each move sounds like when it starts, goes on (`during`), lands and strikes somebody, and the other moments (a wave, a dodge...). `apps/client/src/audio/cues.ts` turns a step's events into cues; `mixer.ts` plays them with Web Audio: panned to where the speaker stands, one line at a time (a chant goes on, quieter, under the others), effects lowered while somebody speaks.
- **Files** are in `apps/client/public/audio`: `effects/<sound>-<take>.mp3` and `voices/<companion id>/<the line>.mp3`. A voice is looked up by speaker and words (`voiceFile` in `packages/content/src/voices.ts`), so another recording only has to take the old one's name.
- **After changing a line** in `companions.json`, a client test names the recordings that are left over, and the data editor marks the lines that have none. A line or a move without a sound is silent: the line still shows as text. `npx tsx tools/audio/lines.ts` lists every line with its file and whether it is recorded; `tools/audio/cast.json` describes each voice.
- **Where they come from.** Voices: Qwen3-TTS 1.7B (Apache 2.0), on a PC with a graphics card. VoiceDesign makes a voice from the `description` in `cast.json`, saying its `sample`; Base then says every line in that voice, three takes each. `takes.json` names the take in use and `tools/audio/takes.py` trims and levels it (and lowers Dorn's). For a new line without such a PC, `tools/audio/voices.py` records a stand-in with Kokoro-82M (Apache 2.0). Effects: `tools/audio/effects.py`, layers of real recordings (blades, fire, thunder, drums, harp and strings), all CC0 and listed in `tools/audio/SOURCES.md`. All of it may be used in a game that is sold.

### Companions

`companions.json` is a list of people, not of kinds. Everything about one of
them is in one entry; `companionBuild` (`packages/content/src/companions.ts`)
gives the part that is a character build, and `indexContent(content).builds`
holds the presets and the companions together.

- **Lines** name nobody, since the party depends on the run. The validator
  refuses names. The long spell's words (`ask`, `chant`, `release`, `broken`)
  are the companion's, not the skill's.
- **`bonds`**: a companion related to another has lines about them, said in
  place of its usual ones when it covers, helps, heals, joins or loses that
  one. Only these may use a name, and only the other's.
- **`special`**: what only this one has: a sentence for the player and, if it
  does something, a `skill` that belongs to no job. It is known at level 1 and
  costs no points.
- A companion the player builds by hand fights like the first one of its job
  and has no lines.

## Characters (`packages/core/src/character`)

| File              | What                                                                                                                                                                       |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `build.ts`        | `validateBuild` lists everything wrong with a `CharacterBuild`, in words for the player. `buildUnitSpec` derives the unit that fights. `jobPoints`, `knownSkills`.         |
| `edit.ts`         | Changing a build step by step, for the workshop: `emptyBuild`, `withLevel`, `withJob`, `withSkillPoint`, `withItem`... and `...Options` that say what is possible and why. |
| `registration.ts` | Signing up at the guild: a blank form, what is wrong with a name, and `register`, which makes the build of a new adventurer.                                               |
| `rules.ts`        | The single rules of building (points, prerequisites, evolutions, loadout, slots). `build.ts` and `edit.ts` both read them, so they agree. Internal: not exported.          |

A companion's build has the same shape as the player's character: one
companion job, points in that job's small tree, a loadout and gear (D24, D27).
`emptyBuild` takes a companion `job`; `jobOptions` lists the jobs of the
build's own kind; `validateBuild` and the edits refuse a player job on a
companion and a companion job on the player's character.

Every edit is pure: it returns `{ ok: true, build }` with a new build or
`{ ok: false, error }` with a sentence. From a legal build, every accepted
edit gives a legal build.

## Town (`packages/core/src/town`)

`TownStore` (schema in `schemas/trade.ts`) is what the player owns in town: gold, gear, materials,
supplies, surveyed rooms. Pure, like everything in `core`: whatever pays the player goes through
`gain`, whatever costs them through `pay`, which refuses with a sentence. `broughtHome` is what a run
adds: the pack, and the supplies that were not `lent` for that run. `packedFor` is what comes along
into the dungeon: up to `rules.run.carry` of each supply, given to `createRun` as `supplies`.
`moneyText` (`content`) writes an amount.

Whatever the player does with it is a `TownCommand` (buy, sell, make, equip, unequip, disassemble)
through `applyTownCommand`, which gives the new `TownState` (store and party) or a sentence that says
why not. Prices, stock and recipes are data (`guilds.json`, `recipes.json`). In `city.json`, `opens`
says whose page using a thing or speaking to somebody opens, and the words on its button (`label`); one of `props` or `background` may open another
page than its kind does.

## Encounters (`packages/core/src/encounter`)

`monsterUnitSpec` (with elites: a name, extra skills and the bonuses in
`rules.elite`, D14), `partyBuilds`, and `encounterSetup`: an encounter from
the data plus a party of builds gives the `CombatSetup` for `createCombat`.

## Simulation (`packages/sim`)

`pnpm sim` plays encounters with parties, everybody on autoplay
(`autoInput` for the player's character), and prints one line per pairing:
fights won, how long they last, and what happened in them (`playFight` in
`fight.ts`). The party moments (a spell guarded, a second front, a huddle
behind a shield, openings, answers) are counted here and nowhere else: no
rule knows about them, so the numbers say whether they happen by themselves,
and whether too often. A fight still going on after `MAX_SECONDS` counts as
lost.

`--seeds`, `--encounter`, `--level`, `--party`, `--leader`, `--companions`
choose what to play, `--json` prints everything for a script, and
`pnpm sim --run` plays whole dungeon runs instead (`run.ts`, on `playRun`).
`pnpm sim --help` has the details. Autoplay is no measure of difficulty: it
says what happens in a fight, not how hard it is for a person.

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
- **`stepRun(content, state, input, { ticks?, autoLeader? })`**: time passes by one
  `combat.tickSeconds`, or `ticks` of them. **`applyRunCommand(content, state, command)`**:
  out-of-combat actions. Both return a new state and the **`RunEvent`s**
  (`applyRunCommand`: or `{ ok: false, error }` with a sentence). Neither
  modifies its input; the same state and inputs give the same run.
- **Coordinates**: one plane for everything. A fight's bodies stand on the
  dungeon's own points (`Vec`, `hexToWorld`), so nothing is translated.
- **Pause** is the client's: a paused run is not stepped.

| File          | What                                                                                                            |
| ------------- | --------------------------------------------------------------------------------------------------------------- |
| `types.ts`    | State, map, groups, members, pack, the fight, inputs, commands, events, `RunSummary`.                           |
| `api.ts`      | The public functions: the map work's ("Map") and re-exports of the run rules below.                             |
| `geometry.ts` | The map functions as the run rules import them (one place, so tests can stand in for them).                     |
| `paths.ts`    | Walking: a grid of the floor (`walkGrid`), distance fields (`fieldTo`, `walkSteps`, `nextStep`), `nearestOpen`. |
| `create.ts`   | `createRun` (generates the dungeon) and `startRun` (a run on a given map: tests' hand-made ones).               |
| `scale.ts`    | How a run fits its party (D39): `fitRun`, more or fewer monsters (`crowd`), stronger ones (`scaledSpec`).       |
| `craft.ts`    | What companions find for their own craft.                                                                       |
| `step.ts`     | `stepRun`.                                                                                                      |
| `explore.ts`  | One step of exploring: walking, following, ambient lines, monsters noticing the party.                          |
| `sight.ts`    | The auto-map, rooms seen and visited (`visibleHexes`, remembered per positions).                                |
| `fight.ts`    | Fights in place: how they start, who joins, how they end.                                                       |
| `commands.ts` | `applyRunCommand` and every command.                                                                            |
| `shared.ts`   | The working copy and the changes steps and commands share (healing, injuries, loot, rooms, props).              |
| `meeting.ts`  | People found in the dungeon: where they wait, who may pass them, how they join.                                 |
| `secrets.ts`  | Hidden things, traps, craft doors and odd encounters: noticing, springing, taking apart, opening, answering.    |
| `puzzles.ts`  | Doors that a puzzle opens: their pieces, clues and dials.                                                       |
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

With a `difficulty`, `fitRun` works out `state.scale` from the level of the
leader and the number of companions (`rules.run.scaling`), and `crowd` adds or
removes monsters with dice of its own, so that a seed keeps its rooms. The
rest of the rules read `state.scale`: a fight makes its monsters with
`scaledSpec` and hands its `pressure` to `createCombat` (`limitsOf` in `turns.ts` reads it), `rollLoot` rolls more and finer, XP is shared by it, and
`searchForCraft` runs in rooms nobody guards and after a win. It is null
without a difficulty and in a territory for `newcomers`, and then nothing changes.
In the client the panel at the door is `town/depart.ts`; who stays in the city
is `Story.others`.

### Exploring (one step)

1. **The leader walks**: `input.move` (any length, normalised; it clears
   `goal`), else towards `goal` (`input.goTo` sets or clears it) one hex at a
   time along the shortest way (`nextStep`); a goal on a blocking prop (a
   chest) stops next to it. Speed (`walkingSpeed`): the leader's speed in a
   fight times `explore.walkFactor`, or `sprintFactor` with `input.sprint`
   (`sprintingSpeed`). `state.sprinting` is true while the leader really moves
   at a sprint: nobody notices anything hidden then. Bodies
   move in steps of 0.1 hex and never enter rock or a blocking prop; they
   slide along walls.
2. **Companions follow**: one more than `followDistance` walking steps from
   the leader, a companion walks the shortest way towards it, preferring
   hexes nobody stands on, at the faster of its own and the leader's speed
   (half again when more than two steps behind). While the leader sprints they
   all run behind it, in rooms too.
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

- **Start**: the floor is every hex of the dungeon that can be walked on, so
  a fight can move from room to corridor. Units: the standing members in
  party order (p1, p2...) where they stand, with their HP, then the standing
  monsters of the group that saw them (m1, m2...) at their homes.
  `fight.units` says who each unit is. The seed comes from the run's
  generator. `fightStarted`.
- **Each step**: `stepCombat` with `input.fight` (`autoLeader` plays the
  leader too); its events come wrapped in one `fight` event. Members' HP,
  downed and positions are copied from the fight. `unseenFor` counts the
  seconds since a standing monster of the fight last saw a standing member
  within `monsterSight` (`seesHex`).
- **Others join**: an asleep group that sees a member during the fight comes
  in as well (`joinCombat`, `fightJoined`).
- **The end**, checked after each step: _won_ (the players won), _wiped_
  (the leader, member 0, is down), _escaped_ (`unseenFor` reaches
  `escapeSeconds`, or the leader has been `escapeDistance` away from every
  monster of the fight for `escapeAwaySeconds`). In every case the XP of the monsters downed (level times `xpPerMonsterLevel`, an elite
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
- Cooldowns and statuses do not carry out of a fight: members carry HP only.

### Commands

Out of a fight. Every refusal is a sentence ("You can't open a chest during
a fight.", "Walk up to the chest first.", "Brakk can't wear the Leather Cap:
Leather Cap is Common, so it carries no affix, not 1.").

- **`useProp`**, the leader within one hex of the prop: a `chest` rolls its
  loot table once (`propUsed`, `lootFound`); a `camp` gives one free rest
  worth the first rest supply's (refused when everyone standing is at full
  health). Anything else: "There is nothing to do with the bookcase."
  Which props those are is the list `GAMEPLAY` beside `PropSchema` (D38): a
  prop with one of its fields is there for the player, any other is there to
  be seen, and in the dungeon only companions toy with it. A prop with
  something new to do gets a field in the schema, its name in `GAMEPLAY`, its
  words in `propOffers` and its rule in `useProp`. A chest may have
  `interests` too, so that companions notice it.
- **`useSupply`**: `heal` gives one member `hpShare` of max HP (rounded up),
  or stands a downed one up with it; `rest` gives every standing member
  `hpShare` and runs `minutes.rest`; `survey` draws the room the leader
  stands in and the rooms it leads to on the auto-map (their hexes and the
  rock around them), marks the room surveyed and the others seen, adds one
  to `pack.surveys` and runs `minutes.survey`. Refused when it would do
  nothing.
- **Gear is not changed in a run** (D48): there is no command for it. The one
  exception is the gift of people met (`welcome`), which the leader wears at once.
  `wearing` and `takingOff` say what a build becomes with other gear; town commands
  use them. Any problem `validateBuild` finds that the build did not have before
  refuses it, in the build rules' own words.
- **`disassemble`** an item of the pack: its base's `salvage` plus its
  rarity's.
- **`extract`**: the run ends `extracted`; `runSummary` banks the pack.

- **`welcome`**, in the room of the people met here: they join the party where
  they stand (`joined`), and the leader takes their `gift` in hand (what it
  replaces goes to the pack). The talk itself is the client's: the rules only
  hear that it is over.

Every command after the end is refused ("The run is over.").

- **`useProp`** on a trap that was noticed: a companion of its craft takes it
  apart (`trapDisarmed`, and the salvage). On a door: whoever has the craft
  opens it (`opened`); without them a sentence says who is needed.
- **`answer`** `{ prop, choice }`: one of the choices of an odd encounter, once.

### Secrets

What nobody has noticed is a prop with `hidden`; the client draws what it
looks like, and offers and says nothing about it (`disguised` in
`map/lookup.ts`). A hidden door blocks the way and the sight, and is seen
together with the floor in front of it, like any wall. There is no search: the
place itself gives everything away.

- **Signs** (`hidden.signs` in props.json): flat props that `map/secrets.ts` lays
  near a hidden thing when the dungeon is made, turned towards it (`faces`), or
  along the row in which a blade strikes. At least one always finds a place; a
  trap without one lies somewhere else. `traps.harmless` in territories.json
  says how many places have the signs of a trap and no trap.
- **Places** (`places` in traps.json): where a trap of that kind lies: a
  doorway, a corridor, before a chest, across a long row of floor, in a gap, or
  where a way ends. Hidden doors prefer quiet rooms that lead nowhere else, and
  walls away from the ways in.
- **Finding a door** (`leanOnWalls`): the leader walks straight against it for
  `rules.run.explore.lean.seconds` (`state.leaning`), or is sent to that hex
  (`goTo`), or right beside it, and walks up to it. The client sends a tap on any wall there
  (`wallTapped`), so that the tap itself tells nothing.
- **Noticing** (`noticeThings`, chances per second by `level` in hiding.json):
  every standing member with a hidden thing in sight may see it for what it is
  (`noticed`, the prop is swapped), with better numbers for a companion whose
  craft is its `eye`. Something hidden in the floor needs a level with `notice`,
  so that it can always be seen in time.
- **Hunches**: once for each thing, a companion may stop, turn to one of its
  signs and say something about it. The event carries no place. The player's
  own character says nothing.
- A survey finds everything hidden in its room.

`state.hidden` is how much was hidden at the start; the summary's `secrets` say
how much of it was found.

**Puzzles** (`run/puzzles.ts`): `state.puzzles` holds each door, its pieces, the
answer and how it stands. `useProp` on a piece touches it, or reads the clue
(`puzzleTouched`); `turnDial` `{ prop, dial }` sets a dial of a door. Solving one
opens the door (`opened`). A stone that was read is `used`, and `dialsOf` tells
its sign at the door from then on, so that nobody has to write it down.
Autoplay solves none.

Only the leader sets traps off, by stepping on them, noticed or not
(`trapStepped`, `goesOffAt`); companions walk round. After `delay` seconds
whoever is within `radius` loses `harm` of their full health, but never the
last of it (`trapSprung`, `hurt`). A trap with a `line` hits the hexes of its
row (`trapReach`; `faces` is the way it lies) and nobody beside it. One with a
`cloud` leaves it in `state.clouds`, which hurts whoever stands in it every few
moments until it is gone. A fight that begins first settles it
without harm.

`finds` count a treasure room when the leader enters it, a trap once it is
noticed or sprung, a secret passage once it is noticed, a craft door or a
riddle door once it is seen, an event once it is answered.

### Newcomers and people met

- **A territory for `newcomers`** (the first run) is gentle. A party that
  falls wakes around the last camp it reached (`state.refuge`, `rescued`),
  in full health and with everything it had; monsters beaten stay beaten, the
  others are home again, and waves wait for their moment again. Running away
  costs nothing either.
- **A `meeting`**: its people stand around the fire of their room from the
  start (`state.meeting.people`), and nobody gets past that room without them:
  a leader who tries stops there (`heldBack`). Monsters behind it notice
  nobody. None of this happens to a party that has one of them already.
- Each stands where their `at` says, from the fire. Before the talk opens the
  player's character steps aside to where they hide nobody (`run/aside.ts`).
  A line that `takes` a prop has it picked up: it is gone from the floor.
- In a run with a meeting companions do not idle, play or chat.

### Loot

A loot table gives what is `always` in it. Then it draws `rolls` entries by weight, each on its own. An item entry
picks a base (its `items`, else any item), a rarity by `dropWeight` (D13),
and that rarity's `affixCount` affixes among those whose `slots` meet the
base's `occupies`, none twice. When too few fit, the item drops to the
highest earlier rarity whose count fits.

### The summary

`runSummary` turns each member's XP, and what its build brought from earlier
runs (`xp`), into levels from its build's level (`xpToLevel`), without changing
the build. `towardsNext` is what is left over: `keptBuilds` puts it in the build. It lists the banked items,
materials and surveys (nothing unless extracted), injuries, rooms visited,
the dungeon minutes, and the main path's `legs`: the run's shape on the
global map (D14).

### Autoplay

`playRun(content, { territory, party, seed, maxSeconds?, hands?, until? })` (and
`playFrom(content, state, { ... })`) plays a whole run with
`autoLeader` (`hands.notices`: how many of the blows coming it dodges, from 1 down to 0, somebody
who never does; `until`: stop there): it drinks a heal for a member under 40%, opens a chest and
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

## Quests (`packages/core/src/quests`)

Quests are drawn from the templates in `quests.json` and kept in the story (`Story.quests`, a `QuestLog`: what hangs
on each guild's board, what is taken, and the state of the dice).

- **`pinBoards`** puts new notices on every board, for the territory the door leads to and the level of the player's
  character: after every run, and once the first quest is handed in. `targetsIn` leaves out what cannot be there
  (`findsIn` and `holds` of the content package), and nobody is offered the like of what they have taken. Until the
  `first` quest is done it is the only one. Whoever goes down without it has it all the same (`withFirst`).
- **Counting** needs no events: `countIn` reads the state of a run (its finds, rooms, chests, fallen monsters).
  `questsAfter` adds it to the taken quests when somebody came back to tell (`isTold`): a lost run counts for
  nothing, but a first run is won once its boss is beaten. Several runs add up.
- **Materials to be brought** are counted in the town's store, whatever way they came there, and `handIn` takes them out.
- **`handIn`** pays the reward: gold into the store, experience to everybody in the party. It is fixed when the
  notice is drawn, so what was read on the board is what is paid.
- **`lends`** in a template is a supply the guild gives along on every run, one for each thing still missing
  (`lentFor`, `createRun`'s `lent`). It is lent like the territory's own, so nobody can collect it. A quest to survey
  rooms must lend what they are surveyed with. In a run `surveyOffer` puts the button in the room.
- **`questWords`** fills in the words. A saved quest keeps ids and numbers, never sentences: edited words change at once,
  and a quest whose template is gone is dropped when the story is loaded.

- **Quests that lead to a job** are those a job names in `requirements.quest`. They are never drawn: `withJobQuests` pins
  one up as soon as `jobsFor` finds a job this character can take, and `handIn` wants the `job` that was chosen. A second
  job needs only its quest in `quests.json`. What the guild suggests (`suggestJob`) is read from `CharacterBuild.habits`,
  which `countHabits` (`combat/habits.ts`) counts during a run's fights and `keptBuilds` adds up after it.

A new kind of goal needs an option in `QuestGoalSchema`, and a case in `targetsIn`, `countIn` and `questWords` (and
`askedThere` in the checks). In the client, `quests/board.ts` is the board, `quests/desk.ts` what is done at it, and
`quests/watch.ts` the lines that show during a run whenever a quest gets further. In the city a thing whose `opens`
names the panel `quests` is a board; `signFor` (`story.ts`) says when the sign leads to one: for the first quest, and
whenever a quest is done.

## Dungeon map (`packages/core/src/map`)

The contiguous dungeon of a run (M2, second design, Guillaume 18 Dec 2026):
one hex map in axial coordinates. Pure
geometry; the run rules and the client both read it. Everything is exported
from `run/api.ts`.

| File          | What                                                                                                                                                            |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `outline.ts`  | The outlines a template can have, their worn walls, and whether a floor is sturdy (no one-hex pinch). Walls never wear deep into a room's front (`FRONT_BITE`). |
| `scenes.ts`   | `sceneSpots`: every place in a room where a scene fits.                                                                                                         |
| `layout.ts`   | The rooms and corridors while a dungeon is laid out: which hex is what, whether a room fits.                                                                    |
| `secrets.ts`  | Rooms behind shut ways, traps and odd encounters, added once the dungeon stands.                                                                                |
| `generate.ts` | `generateDungeon(content, territory, rng)`: plan, layout, props, monster groups.                                                                                |
| `sight.ts`    | `isWalkable`, `seesHex`, `litHexes`, `visibleHexes`, `memberHexes` (standing members' world hexes).                                                             |
| `query.ts`    | `mapBounds`, `roomAt`, `corridorHexes`, `wallHexes`, `propAt`.                                                                                                  |
| `lookup.ts`   | Per-map caches: a WeakMap keyed by `map.floor` (floor, walls, rooms), props rebuilt when `map.props` changes.                                                   |
| `cells.ts`    | Hexes packed into numbers, and `lineIsClear`: the steps of `hexLine`, without allocating.                                                                       |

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
2. **Layout.** The entrance at (0, 0). Each next room takes one of its
   template's `shapes` that holds its furniture, as drawn or mirrored, and its
   walls crumble in a few places (`layout.wear`). A template without shapes
   gets a disc with a worn outer ring. The room is placed the leg's way (north
   is up the screen: world -y) at about 30 degrees of jitter, pulled back
   towards the leg's axis, with `layout.corridorLength` hexes of corridor.
   At least 2 hexes of rock stay between two rooms. A corridor is the best of
   ten tries: round the furniture, not along a wall, not long. It is as wide
   as `corridorWidth`, opens on at most 4 hexes of a room, and touches only
   its two rooms and no other corridor. A side path leaves a main-path room
   (not the last) at a right angle to its leg, each on its own origin when it
   can. A layout that does not fit starts over with new jitter. Then `loops` x
   rooms extra corridors join close rooms that are not forced, so the boss
   room and the nook keep one way in. `Room.links` lists every open corridor,
   both ways.
3. **Collapses** (`layout.collapse`). `ways` corridors that would have joined
   two close rooms are blocked at both ends, `deadEnds` lead a few steps out
   and stop, and a share of `rooms` (no forced one) lost up to 30% of its
   floor, away from its furniture and doorways. Every hex of a collapse holds
   the collapse `prop`, which must block the way and the view, so nobody looks
   for a way through. A light stands at the foot of a blocked corridor. No
   collapse closes a way that is needed: every floor hex without a blocking
   prop can be reached from `start`.
4. **Props.** The entrance's camp (`stairs-up`) in its middle, the party's
   `start` next to it towards the way on. Per room: its template's camp, its
   `furniture` (a piece in a doorway stands a hex aside; one that stands along
   a wall stays along a wall), its chest, then `scenes`: one for every
   `hexesPerScene` hexes still empty, whole or not at all, those seen least in
   this dungeon first. A corner too far from any light gets one. A template
   without furniture gets a random light (`litRooms`) and `propsPerRoom` props
   by weight instead. No prop on a corridor or a doorway, except at the foot
   of a collapse; a blocking prop is placed only if every floor hex stays
   reachable from `start`. Corridors get a light about every
   `corridorLightEvery` hexes: one that blocks movement hangs on a wall hex
   beside the corridor, one that does not stands on it.
5. **Monsters.** Each room whose template has `encounters` picks one; its
   monsters keep their layout around the room's middle (the encounter's
   positions minus their mean), each moved to the nearest free walkable hex
   of the room when its own is taken. Groups `g0`.. start `asleep`; elites
   are copied from the encounter.

6. **Secrets** (`map/secrets.ts`, the territory's `secrets`), with dice of their
   own: a seed keeps its rooms whatever is hidden behind them. Rooms behind a
   hidden way or a craft door are dead ends off a room of the main path or a
   side path (`Room.behind`: the door, the room it starts from), entered
   through a wall that stands high; their monsters come in the same way as
   everywhere. A share of the craft doors (`fitting`) are ones the party can
   open. Traps lie where there is a way round them, away from the start, the
   monsters and each other, most in corridors. Events stand in quiet rooms;
   an `ambush` is a group in state `hidden` until a choice wakes it.
   Everything can be reached from `start` without opening anything, except
   what lies behind those doors (tested over many seeds).

The upper warrens take about 36 ms a dungeon (about 12 rooms). `test/map/ascii.ts` prints one:
`pnpm --filter @dungeonsurge/core exec tsx test/map/ascii.ts <seed>`.

### Sight and light

Line of sight: nothing solid strictly between the two
hexes on `hexLine`; solid is rock and props that `blocksSight`. Lit: within
`explore.torchRadius` of a standing member (no line needed), or within a
light prop's radius in its line of sight (computed once per map). Visible:
lit floor hexes within `explore.sightRange` in a standing member's line of
sight, every hex next to a member, the walls next to visible floor, and the whole of
a collapse that visible floor touches (the auto-map leaves collapses out).
Standing members are at `RunMember.pos`, in a fight too. `visibleHexes` with four members takes about
0.1 ms once the map's cache is built (about 1 ms, once).

## Tests

`packages/core/test/helpers.ts`: the real data, and `contentWith` (the data
with a change). Fights: `packages/core/test/combat/helpers.ts` (`scene`: an
empty field with the characters and monsters named, each where told, monsters
still unless `awake`; `play`, `begin`, `suffer`, `of`). Runs:
`packages/core/test/run/helpers.ts` (`asciiMap`: a hand-made dungeon from
text, `runOn`, `play`, `placed`, `deepFreeze`) and `fake-map.ts`, simple
stand-ins for the map work's sight and walking that run tests on hand-made
maps swap in with `vi.mock("../../src/run/geometry.ts", ...)`;
`run.test.ts` uses the real generator.

## Client (`apps/client`)

Draws the state, hands the player's input to the core and turns the returned
events into figures, marks, words and sounds. It contains no game rules: if
the client needs to know something about the rules, add a query to `core`.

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
    (best) to `3` in the address fixes the level. A phone's small screen gets
    at least so many pixels (`least`), or the simple levels would be a blur there.
  - `pace.ts` (pure) decides when frames lag and which level to try: a slow
    graphics chip goes down step by step, a slow processor straight to the
    first level without shadows. A level that does not make frames clearly
    shorter is left again, and not tried again in places of that kind.
    Another level means other shaders for everything that is lit, seconds of
    work. The stage has them made while the game goes on in the old level
    (`shadersFor`) and changes at the start of a frame when all are there,
    but not as a fight breaks out (`Stage.tense`).
  - `remembered.ts` (pure but for the storage it is given) keeps the level that
    was found in `localStorage` (`dungeonsurge.quality.v1`), and the next visit
    begins with it behind the cover. A day later a visit begins one level
    better, so that one bad moment does not leave a good machine with a poor
    picture; each try that fails doubles the wait, up to 16 days. A level asked
    for in the address is not kept.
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
    same dungeon always looks the same. `floorSlab` (`textures.ts`) tells
    where the slabs are, for what is let into one (`models/grate.ts`).
  - `stonework.ts` lays the floors and walls: plain lists of numbers from a set
    of hexes, without anything of the page. It is most of the work of building a
    dungeon, so `stoneAhead.ts` has it done on a second thread
    (`stone.worker.ts`) while the player is still in the city; `ahead.ts` starts
    it. It is only a head start: where there is no second thread, where it is
    not done in time or was for another place, `buildPlace` lays the stone itself.
    What `stonework.ts` imports is loaded by the second thread as well, so
    nothing that loads models or draws belongs there.
  - `surfaces.ts`, `masonry.ts`, `models/carpentry.ts`: the detail of a place.
    Stone, wood and iron have surfaces with a colour and a relief (normal,
    roughness, height), loaded from `public/surfaces`. They are made in code
    ahead of time: `look/carve.ts` carves the height first and paints from it,
    so cracks are grooves in their stone. After a change there, run
    `node look/bake.mjs` while `pnpm dev` runs, then `python3 tools/surfaces.py`. The floor's joints have real
    depth in the shader (`lay`). Walls are laid block by block
    (`layWall`), and every `box` given to `SceneryBuilder` as stone or wood
    becomes a hewn block or a board.
    Where floor meets rock the hexes' zigzag is drawn halfway in (`bent` in
    `stonework.ts`), so a row of hexes has one straight wall; the rules still
    count in hexes. The floor's slabs come in all sizes (`FLOOR_SLABS`).
  - The light of a place (`lamplight.ts`, by `docs/art/style-guide.md`): not
    three.js's own shading. A lamp gives a small pool in two tones, hot and
    amber, with an edge between them; elsewhere it is nearly black. Where the
    roof has a hole (`daylight` of a model, `stage.shaft`) one pale shaft
    falls in. Lines are drawn where a shape turns sharply. The point lights
    and the moon are still there for the figures and for their shadows: the
    nearest fires' are drawn six times over each, so only what is in the layer
    `BY_FIRE` (walls, furniture, figures) throws them, no farther than
    `SHADOW_REACH`, and `cull.ts` leaves out figures a lamp does not see.
    `flames.ts` draws the flames as flat shapes.
    The tone mapping would take the blue out of dark stone, so the shader adds
    it back first. `turns.ts`: the place is drawn, then the dust in the shaft,
    then the figures, so that the dust never washes them out.
  - **Ground that lasts** (`grounds.ts`) is one mesh with a drawing of its own for each kind
    (`DRAWN`), built again only when a ground comes or goes, and low pieces that stand on it. Its
    edge is exact and in sight from first to last, it has no red, and all of it lies under the
    warnings; the middle of ice is kept faint so that they read on it as on stone.
  - **A new kind of magic** needs a trail (`TRAILS`), a landing (`landed`) and, if it can lie on
    the floor, a ground: each unlike the others in shape and not only in colour.
  - **Magic and blows** are drawn like the flames: `cutouts.ts` knows the flat shapes (one draw
    call in the air, one on the floor), `spells.ts` what they add up to over time: a long spell
    gathering in four steps, fire coming down, a blade's sweep and a star where it lands. A move's
    `look` gives the shape and colours; no skill is named there. All of it gives one light, which
    also edges the figures near it (`Glow` in `cel.ts`), none at the lowest quality. The rules say
    when it hits. Marks on the floor lie under the warnings. Bolts, arrows, bites, heals and
    wards are one recipe each, made of the pieces of their kind (`PIECES`). `eruptions.ts` (pure)
    says what stands up from the floor where any burst but fire lands: a new kind is an entry in
    `KINDS`. Bursts and marks end at walls (`roomAt`; `fight/reached.ts`, which also draws
    ground on fire or frozen, as far as the room goes). A shot has struck by the rules before it is seen to arrive: until then the renderer
    keeps the old health (`arriving`), and the sound of the blow waits too (`wait` of a cue).
  - **Words over a figure** come one at a time, "down" in place of any other; a number stands on
    the side away from the nearest figure, or above the health bar when both sides are taken.
  - **Monsters on guard** are never still (`alert` in `pose.ts`), and whoever goes aside
    turns the hips that way under a chest that still faces the enemy (`hipsFollow`); the feet do the
    rest across, so that they neither slide nor cross. Whoever turns on the spot steps round
    (`turning`). The feet of rats and spiders stay where they are set down (`treading`).
    How a two-legged monster falls depends on where the blow came from (`fallFrom`), and so does
    the way it flinches; the eyes of the dead go dark (`lit` in `rig.ts`).
  - **Struck figures** (`struck.ts`) keep their colours: for a moment they lose their shade and
    get a pale edge (healed ones the edge alone), a second hull behind the outline's (`addEdge` in `rig.ts`) that is hidden the
    rest of the time. Thicker and longer on the player's own character.
  - `look/` (development only): one room with every surface and the reference
    props at `/look/`; `node look/shots.mjs <folder>` takes pictures of it.
  - `shade.ts` puts the fog of war in every material.
  - `verge.ts`: the thin line along everything one can't walk through, in a run. It follows
    `isWalkable` (`waysOf` in `run/world.ts`), with the corners the walls are built to. Only floor the
    party has seen has it, fainter where it is only remembered. A shut way, noticed or not, counts as
    rock, so the line runs past it; what stands on the floor gets its line once it is seen itself. A
    hidden trap is plain floor. `test/verge.test.ts` holds it to that for every hidden door.
  - `cel.ts`: the cel shading of characters with painted textures and of what
    they hold: settings for each kind of surface (`CEL`), metal, outlines. How
    to use it: [the character guide](art/anime-characters.md).
  - `appearance.ts` (pure): what somebody looks like, from the data (`figure`
    of a monster; `appearance`, job `colors` and item `model` of a
    character). `models/humanoid.ts`, `models/beasts.ts` and `models/gear.ts`
    build it, `pose.ts` (pure) moves it, `figure.ts` ties them together.
  - `idles.ts` (pure): what companions do at rest (`ACTIVITIES`, named by
    `action` in idles.json). A pose says where the hands and feet go and
    `limb` finds the angles, from the lengths of the person's own bones, so
    one movement fits every person, coded, VRoid or made of parts. It also
    says what the hands need: `handsFree` has the torch laid on the ground first (`stoop`), and
    picked up again after,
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
    (six heads with ears, face and hair, and outfits), all our own, written by
    `tools/kit/build.py` (Python with numpy and Pillow; shapes and paint are
    code). It is a VRM, so `models/character.ts` moves it like the VRoid
    characters. A build with `appearance.parts` shows a few parts of it:
    `kitParts` names them, `pickParts` leaves the others out before the file
    is read, and `dye` fills in the character's colours (skin, hair, eyes and
    the two job colours) and marks what is metal. The outfit follows the armour worn
    (`KIT_ARMOR` in `appearance.ts`: cloth, leather or plate, else plain
    clothes) and its rarity (`fine` in rarities.json).
    Each set of armour is a file of its own in `public/clothes`, written by `build.py clothes`; the plain
    clothes and those of the town are in `people.glb`. `clothesFile` names the file, `models/wardrobe.ts`
    gets it, and `wearing` in `models/heroes.ts` hangs it on the body. Only what is worn is loaded. A set is
    fetched when it is found (`clothesAhead` in `ahead.ts`). Whoever changes keeps the old clothes on until
    the new ones are on the graphics card (`makeReady` in `scene/stage.ts`), and when the file can't be had
    they stay on.
    The people of the town are made of it (`folk` in city.json: `face`, `build`, `tall`), except the quartermasters, who have a model of their own (`who`, `body`, `stance`). `models/builds.ts`
    makes somebody broad or stooped before anything is drawn: it moves the points of the clothes and the joints.
    Whoever signs up at the guild has a head of their own choosing (`parts.eyes` is set): a small file
    each for the head, the eyes and the hair in `public/heroes`, written by `build.py heroes` from
    `heroes.py`, `faces.py` and `herohair.py`. `models/heroes.ts` puts them together on the body and
    the clothes of `people.glb`. All heads share one skull and one net of the face, so any eyes and any
    hair go with any head.
    Somebody whose eyes are drawn in depth (`deep` in `faces.py`) has a
    second file, `public/closeups/<who>.glb`: the same head with finer hair,
    larger face pictures, an iris of its own that looks around
    (`models/gaze.ts`) and two more moods. A look with `close` takes that head
    on the everyday body, and keeps the everyday one if the file does not
    come. Change over on a cut, never by distance. Nothing in the game asks
    for it yet; dialogues and portraits are to. The parts called `side:` are paint for the mouth
    and the nose that only shows from the side (`besides` in character.ts).
    To change a part: edit `tools/kit/{body,faces,hair,outfits}.py`, run
    `python3 tools/kit/build.py <part>` and look at it in the character test
    (`wardrobe/`, a button in the workshop).
  - **Bodies with settings** (`parts.body` in an appearance, `bodies.json`, `models/bodies.ts`): a base (female or male), a
    height, and six settings that are 0 when usual. For new characters; the cast keeps its own bodies.
    A setting stretches the space round the body, so whatever is in it goes along: any shared clothes, straps, hair
    on the shoulders, joints, and the places where hands rest (`fitsOn`). Nothing has to be made again for a new body.
    No two points may change places, or layers would come through each other: `test/bodies.test.ts` tries every
    corner of the limits. The limits are data, and at the lower end everybody still has to read as an adult.
    Whoever has a body wears shared clothes, also somebody with a head of their own (`who`). Clothes for it are made on the
    usual body, with 5 mm between layers where cloth bends; one that comes in a single version is a name in `KIT_ALONE`.
    Not good yet: plate stretches like cloth, and so do patterns. Reshaping costs time once, while a character loads.
    The shapes are measured from an anatomical body (`models/skins.ts`). `tools/kit/anatomy.py` puts a few bodies together from
    MakeHuman's shapes for muscle and fat (CC0, not kept here) and writes only their outlines, `skins.json`; the settings blend
    those, and clothes keep their distance from the skin.
    The bare body (`clothes/mannequin.glb`) is one skin from the neck to the fingers and toes, so that nothing shows at the
    joints: `tools/kit/skin.py` makes it from the same source (`skin.npz`), `mannequin.py` dresses it, and `flesh.py` cuts bare
    hands out of it for the clothes. It covers the neck that every head brings along, which `rebuild` in `builds.ts` makes
    slimmer under it (`WHOLE_SKIN` in `kit.ts`).
    The shoulders of the shared body lie lower under the chin than real ones: `NECK` in `skins.ts` brings the head down to them.
    To try them out: `npx vite -c vite.bodies.config.ts` in `apps/client`, then `/bodies.html`; `bodies/shots.mjs` takes pictures.
  - `models/worn.ts`: props shaped in Blender (crates, barrels, chest, table,
    books, bookcases, arched door, niche, pier, urns, skull, lanterns; how is in
    `docs/art/environment.md`), because what is put together from boxes in code
    looks too straight. `tools/props/build.py` runs inside Blender 5.3
    without its window and writes `public/props/worn*.glb`: boards are cut
    with uneven outlines and split ends, made fine, worn down at their edges
    and brought back to few triangles, and the shade in the corners is
    counted into their colours. A model puts one in with `b.worn(name)`; the
    materials are the scene's own. `models/wornFiles.json` says which file
    holds which prop: a place fetches the files with the props it names, and
    `setProps` builds again what was asked for before they came.
  - `files.ts` fetches every large file of the scene (figures, props,
    surfaces): at once when somebody waits for it, else quietly by rank, two at
    a time and only while nothing else is on its way. The start screen is
    `inNoHurry`: files of all ranks come quietly there, and those that are
    only seen there stop as soon as the player goes on. `ahead.ts` says what the
    next place needs: the guild's desk from the start screen, the city from
    the desk, the dungeon from the city (its seed is known by then). Nothing
    is fetched ahead for somebody whose browser spares data. The cover waits
    as long as files that were asked for keep coming (`PATIENCE` in `stage.ts`).
  - `pen.ts` draws marks on the ground, `hud.ts` what is written over the
    scene (bars, names, speech), `particles.ts` sparks.
  - `fight/renderer.ts` shows a fight on that stage.
- **Start screen** (`setup/title.ts`): the party by the fire over the whole window, and one thing to press
  first: "New adventurer" or, once there is a story, "Continue the story". Before anybody has signed up
  `hearth` in `registration.json` says who sits there; nobody who is only met later in the dungeon may (checked).
  The fire and the button are there first, people come out of the dark once their files are here. Somebody new in the place of
  a story is asked about first, by the name of who would be lost; the story is only gone once the newcomer has signed up.
- **Workshop** (`setup/screen.ts`, a small button on the start screen): a practice run, a single fight and the city with
  any party, and our own tools (data editor, character test, seed). What begins here comes back here and never
  changes the story. The party is `slots[0]`, the player's
  character, then `rules.party.size - 1` companion slots (`model.ts`). Each
  part only offers builds of its kind (`buildHolder`), and `setupProblems`
  says in sentences what is wrong: nobody to play, a build of the wrong kind
  in a slot, too many for the encounter. The build editor (`customise.ts`)
  edits both kinds through `character/edit.ts`. A companion keeps its one job
  (a new one starts from `emptyBuild` with that job).
- **The party by the fire** (`setup/hearth.ts`). The picture on the start screen and in the workshop:
  the party in the game's own scene, in the arena its territory's biome
  names as `camp`. It is made after the controls (`options.scene`), and without
  it the screen does all it did. Words over it (`covered`) move the party to what is free. Whoever is picked takes their seat once their
  figure is loaded. Seats, and which of them are on the ground, are in `SEATS`;
  what is done there comes from `idles.json` and the companion's habits. On the
  weakest machines (`Stage.lively`) it is a still picture, taken anew after
  every change, and the scene stops in between.
  - Without `stage.lively` it is one still picture: the scene goes on `unseen` and is drawn once,
    and the picture before stays until then. `prepare` without a cover leaves the shaders of the
    rest of the game to the next one that has a cover, or the form would freeze meanwhile.
  - The same figures sit for the portraits on the cards (`onFace`), one a frame at most, before a
    still picture ends the frames.
  - The end of a run (`run/end.ts`) has the same fire: `lightHearth` is the way in for all of them.
    It shows the members as the run left them, their portraits, and `state.pack` as drawn tiles,
    the rarest first: brought home, or lost with the pack. After a defeat (`beaten`) everybody sits
    with a hanging head, the hurt with an arm pressed to the side (`brood`, `ache` in `idles.ts`).
- **Signing up** (`guild/`, `?guild`, "New adventurer" on the start screen). Where a story begins:
  the guild's desk from the newcomer's own eyes. What the clerk says, what the papers offer and what
  a newcomer is given are data (`registration.json`); who serves there is one of
  `receptionists.json`, picked at random (`pickReceptionist`) and kept on the build (`registeredBy`,
  read with `signerOf`). `?guild=<id>` opens the desk with that one. `core`'s `register` makes the
  build. `desk.ts` is a scene and a renderer of its own, `talk.ts` (pure) the order of the lines,
  `form.ts` the papers, `screen.ts` puts them together. Hair, faces and eyes are choices of what
  `looks` a figure can wear, so a new part needs only its line in the data. Faces seen from so near
  are lit from the front (`keyAhead` in `scene/cel.ts`). A face comes with eyes of its own (`gaze`)
  until others are chosen. The small pictures to choose by are taken by `scripts/choices.mjs`.
- **The story so far** (`story.ts`): the party of whoever signed up at the desk, what they own in town (`store`), and the territory
  behind the door, kept in the browser. "Continue the story" is the first thing to press on the start screen, and goes on with it; so does
  opening the page again (`?story`). Until the first boss is beaten every way back leads to the first
  run, alone (`storyAfter`). The workshop's own party is for practice and never the story's.
  A run begun from the city ends with the way back there, everybody as they came out.
- **A talk** (`talkBox.ts`, `talk.css`): who speaks, the words as they are said, the answers. The
  desk uses it, and so does `run/scene.ts` for the people met in a dungeon. Time stands still
  meanwhile, the camera takes everybody who talks into the picture, and their faces are beside the
  words. The first time it begins a few steps from their fire; "Give me a moment" leaves a button
  to come back to it. The view (`run/shots.ts`) shows
  everybody for the first line and then goes as close as whoever speaks and the player allow, or
  whoever speaks, the prop they speak of (`shows`) and the fire. These are always whole and clear of
  the words, on an upright phone too; others nearby come in where it costs little (`shotOf`). For
  that the people met stand near their fire (`at`), and the player walks up beside them first
  (`run/aside.ts`). They look at each other, but never away from the camera.
- **The sign to the dungeon** (`town/sign.ts`, pure; `signFor` in `story.ts`): in a story's city a
  board at the edge of the picture points to the door, and stands over it once that is in sight; a
  tap walks there. Only until the first run is done, and after that until the party has been once
  where the door leads now (`Story.entered`).
- **What newcomers are told** (`run/lessons.ts`): one thing in each fight, beside the button it speaks of,
  until the player has done it; what they did by themselves is never taught. Between fights one line at the
  bottom (`exploreHint` in `run/text.ts`). Only in a territory for `newcomers`.
- **The adventurer card** (`guild/card.ts`): draws any build. The clerk hands it over, and
  `guild/view.ts` shows it over the city ("Card") and in a run ("Party and pack"), with its pages as
  tabs. "Skills", in a story's city: to spend skill points, the companions' too (`guild/spend.ts`, pure, and
  `guild/points.ts`). "Equipment" (`guild/gear.ts`, pure, and `guild/equipment.ts`): every slot of the data
  with what the player's character wears there, and the gear on hand, all of it or what fits the slot tapped,
  each with what it would change or why it can't be worn. A weapon unfolds to
  its basic, heavy and special attacks (`weaponMoveText`). In the city that is the store and it can be changed
  (`CardGear.change`, town commands); in a run it is the pack, to look at only.
  `main.ts` keeps every change in the story at once.
- **Things as small pictures**: the same everywhere gear, supplies and materials are listed (the Equipment
  page, the Store, the pack, what a guild sells and makes). `popover.ts` is the sheet beside a picture: a mouse resting on it reads
  (`about`), a click, a tap or Enter pins it with what can be done (`acts`), Escape or a tap elsewhere closes
  only the sheet. `tells` makes any button do that, `thingTile` is the usual one. A page that is drawn anew
  calls `refreshPopover`, which finds the thing again by its `name`. `itemShelf.ts` has the tiles for gear,
  supplies and materials, and the shelf with its filters; `itemFilter.ts` (pure) puts alike things together
  and says what can be filtered: slots, and in one slot the weapon types, both from the data.
- **Pages over the city** (`town/sheet.ts`: the empty frame, `openSheet`). In a story's city, using what
  has `opens` calls the town screen's `onOpen`; nobody walks until the page is closed. `town/trade.ts` draws
  the store ("Store", always at hand), a guild's quartermaster and where the things of its craft are made
  (two pages of one sheet; `missingCost` says what buying the missing materials takes); it only
  sends town commands. `dress` tells the town screen that the party has changed.
- **The map of the city** (`town/map.ts`; `town/places.ts`, pure): Tab, or the small map in the corner, which is
  also the button for a finger. It is drawn from `city.json` (grounds, ways, and houses by the `footprint` they are
  walked round by). `placesOf` marks whatever has `opens` (quartermasters, quest boards, places to craft at), the guilds'
  halls, the dungeon and the houses in the square, so a new one needs no change here. Choosing a mark or a name walks there
  and does what a tap on the thing itself does (`Hand.marked`); the party walks on while the map is open. The goal of
  the sign has a ring.
- **Out of a door** (`town/leave.ts`, pure, and `wayOut` in `town/walk.ts`): with `from`, the
  first of the party comes out of that building before the player leads them. Without it the party
  stands in the square, as when a party is loaded.
- **A build on a card** (`setup/buildCard.ts`): a face, a name and the symbols of its skills. All
  the numbers are in one line that unfolds. Our own tools (`Workshop`: the character test, the data
  editor, the seed, Auto) are small, beside Start.
- **Loadout (D20, D30)** (`setup/editor.ts`). The player's character picks up
  to `rules.loadoutLimit` active skills, in the order of the keys 1 to 5. A
  companion fights with every skill it has learned: nothing to equip.
- **Combos in words (D28)** (`comboText.ts`, `setup/comboPanel.ts`).
  `comboGroups` reads the party's skills and writes who opens what for whom:
  what companions lay for the player's payoffs, what they follow up on, and
  what the player's skills do for each other. The panel "Combos in this
  party" sits below the companions; the editor
  unfolds it for the party as it would be with the build being edited, so a
  change of skill shows at once.
- **Skills in words (D23)** (`skillText.ts`, `describe.ts`). `skillFacts`
  writes a skill from its data at the unit's level: when a companion uses it
  (`useText`), what it does, its cooldown and its payoff. No skill id is
  special-cased. A new kind of `use`, status rule or passive wants a phrase
  here.
- **A fight** (`fight/`), the same code for a single fight and inside a run.
  - `fight.ts`: the clock. A `Source` says where the fight comes from
    (`encounterFight`, or `runFight` on the run's session). `startFight`
    steps it once per `combat.tickSeconds` of real time, at most a few ticks a
    frame, keeps a press until a step has taken it, and holds time for an
    instant when a heavy blow lands (hit stop). "Auto" lets the core play the
    leader.
  - `input.ts` (pure): the keys, by physical place (`KeyboardEvent.code`), so
    Z Q S D on AZERTY walk; click to attack, hold for a heavy attack, right click for the
    weapon's special one (F does it too, and `keepMenuShut` keeps the browser's menu shut), 1 to 5 for skills, Space dodges, Esc or P pauses.
    With fingers (`byTouch`) one walks with a stick (`stick.ts`), in a run also outside fights and in
    the city; each finger is followed by itself. The largest button is Strike, with the weapon in the
    player's hand on it: a tap is a basic blow, held a heavy one; the special one is right above it. It and the skills go to `foeToStrike`, the nearest
    enemy, who stays the one aimed at until another is much nearer or the player walks towards them;
    a place touched a moment before comes first.
  - `view.ts`: what each event looks and sounds like, the skills. Each has a
    symbol chosen from its move's data (`symbols.ts`), so a new skill has one.
    `renderer.ts` draws figures and ground, `warnings.ts` where enemy blows
    will land and how soon, on ground that `dangerOf` in core works out from
    the rules' own tests (reach, walls, cover), so that feet inside the edge
    are always in danger. `overlay.ts` draws long spells, raised shields,
    openings and speech. `words.ts` (pure) puts things in
    words.
  - `screen.ts` is a single fight in a room of its own, `end.ts` its end
    (D25: it says why the fight was lost), `pause.ts` the pause panel with the
    controls and the volumes, shared with runs.
- **Look of the interface**. `play.css` dresses everything on screen while
  playing (`.play`): leather for what holds things, paper for what is to be
  read or pressed now. Its uneven frames are drawn by `tools/ui/build.py`
  into `src/ui`. Titles are in Grenze, the rest in Alegreya Sans (both SIL
  Open Font License, from `@fontsource`). All sizes follow `--u`: a phone held
  sideways has the same interface, smaller, and one held upright a layout of its
  own at the end of the file. Hints speak of taps where fingers play (`byTouch`).
  `setup.css` dresses the start screen, the workshop
  and its build editor the same way; where three columns don't fit, the editor
  shows one part at a time behind tabs. The data editor and the character test keep
  the plain look of `style.css`.
- **Dungeon run or single fight (M2)** (`setup/model.ts`). `SetupModel.kind`
  is `"run"` (the default: a territory from `territories.json`, the same party
  slots and seed, "Start the run") or `"fight"` (one encounter). A link with an `encounter` is a single fight. `setupProblems` asks a
  run for a territory instead of an encounter; `levelWarning` compares the
  party with the territory's level (`tunedFor`).
- **World screen of a run** (`run/screen.ts`, Guillaume's continuous
  dungeon). One screen for the whole run: no switch
  to another screen when a fight starts.
  - _The core behind one door_ (`run/core.ts`). `RunCore` bundles the run
    functions the screen uses; `main.ts` passes `realRunCore`, tests pass
    fakes. `run/session.ts` holds the `RunState`, its events and the run log;
    it changes only by `step(input)` (`stepRun`) and `send(command)`
    (`applyRunCommand`, a refusal keeps the core's sentence), and asks the
    core what is seen and lit once per state.
  - _Drawing_ (`run/world.ts`, on the renderer's `stage`, world pixels).
    The dungeon is built once from the floor hexes and the rock around them.
    Fog (`run/fog.ts`): unseen hexes black, explored but not visible dark and
    nearly colourless, visible ones darker the farther from a light
    (`lightLevel`: torches of standing members at `explore.torchRadius`,
    light props at their radius, a soft falloff; lit by `litHexes`). The
    party stands at `RunMember.pos` (drawn between the last two steps), torch
    in hand (in a fight the leader's lies burning where the fight began,
    `stage.lay`: only the picture, the rules' light stays with the members;
    its light reaches along the fight towards the enemies, `lightAlong` in `run/world.ts`);
    monsters asleep are at their homes when their hex is visible,
    fallen ones where they fell, on any explored hex (`monsterShown`: the
    place of the body counts, not its home). `figureKeys` names the figure of each fight
    unit, so the same figure explores and fights.
  - _Camera_ (`run/camera.ts`, pure). Follows the leader with an exponential
    ease (jumps when very far), mouse-wheel zoom between `ZOOM_MIN` and
    `ZOOM_MAX`. In a fight it leans slowly towards those in sight
    (`leanTowards`): `LEAN` is how much, 0 switches it off, and `LEAN_ROOM`
    keeps the leader clear of the panels. The lean holds still while the player
    points or strikes (`FightView.aiming`), so what is aimed at stays put.
    On top of that, in every fight, the view gives way (`fight/clear.ts`) just as
    far as it takes to bring party members out from behind the skills, the cards
    and the stick; slowly, and hardly at all while the player takes aim.
    It keeps the enemy they fight in sight too, with room for what it swings:
    the nearest, or a boss who towers over it (`foeToWatch`). With fingers, whose
    buttons cover more, the other enemies count a little too (`OTHER`).
    On a small screen (`isSmall`) a fight is also seen from closer (`closerBy`, at most `CLOSER`),
    only as far as every enemy in it keeps room around it. There the lean counts the enemies alone, and the leader
    weighs most in giving way (`SMALL`), so archers far off come into the picture too.
    Whatever draws the view away, there the leader stays within `KEEP_ROOM` of the middle (`keepNear`), so somebody who runs
    from a fight sees where to.
    The renderer's `setCamera` sets the view centre and zoom.
  - _Bosses_ (`fight/boss.ts`, `fight/entrance.ts`). Whoever has `boss` in the data
    (a monster in `monsters.json`, or an elite in `encounters.json`) comes in before the
    fight: the view goes there (`towardsBoss`, less close to a large one), it draws back for the skill named as its
    `entrance` and lets it go at nobody, its name appears, the view comes back. The
    rules know nothing of it: `FightView` does not step the fight meanwhile
    (`coming()`), so nobody can be hurt. A tap skips it, and who was seen once since the page
    was opened does not come in again. While it stands, its health is a wide bar across the top
    instead of the small one over its head; `clear.ts` keeps the fight, and `hud.plates` what
    is said, out from under it.
  - _Exploring_ (`run/explore.ts`). Walking keys send `move` and
    `goTo: null`; a left click on an explored floor hex sends `goTo` once
    (`clickRefusal` says why not). Space held, or the Sprint button on a touch
    screen (`run/sprint.ts`), adds `sprint`. A fight shares the keys that are
    down, so whoever runs into one keeps moving, and a held Space is no dodge:
    only a fresh press is. Esc or P pauses.
  - _Fights in place_. When `state.fight` is set, the world screen creates the
    fight view (`createFightView`) over the dungeon, with `runFight(session)` as its
    source: the run stays the truth. Monsters where the party cannot see are
    hidden (`hiddenUnits`). `fightStarted` and `fightJoined` say who has
    spotted the party. When the fight ends the view is taken down.
  - _What is on screen_. Exploring: the party's cards (`fight/cards.ts`, the
    same in a fight: portrait, name, health, what a companion is doing; with
    fingers they are folded to the player's own health and a dot for each
    companion, which lights up in danger, and a tap opens or closes them), the
    auto-map with the room and the dungeon clock, the name of a room for three
    seconds when the party walks in, the last line of the log for four. A
    fight: the cards, the skills, what must be read now. The hints on keys show
    until the party has walked a little, and in the first fight; the pause
    panel always has them. Portraits are taken of the figures themselves
    (`stage.portrait`), again when the gear changes.
  - _The party's things_ (`run/panels.ts`, `run/status.ts`), behind "Party and
    pack" or a click on a card (not with fingers, where a tap folds the cards): they open over the dungeon, which stands still
    until Esc or P closes them. Everybody with a portrait, health, injuries
    and gear, the supplies and the pack. Things are small drawings
    (`things.ts`, picked by `symbol` in items.json and supplies.json) with
    their rarity's colour; what they tell about themselves is described under
    "Things as small pictures". During a
    fight all that is off with a sentence (`packLocked`). Under the map: where the leader stands
    (`whereText`, "A corridor" between rooms), the log, pause, and "Leave the
    dungeon". "Abandon run" and the seed are in the pause panel.
    Props next to the leader offer a button (`propOffers`: "Open the
    chest", "Rest at the old campfire") that sends `useProp`. E takes the first
    button. A tap on a chest walks up to it and opens it (`tapped`); a tap on
    a camp only walks up, as it has one rest. Props that are there to be seen
    offer nothing; a tap on ground they take up walks up to them (`inTheWay`).
    The auto-map
    (`run/minimap.ts`) draws explored floor, brighter where seen.
  - _What happens on the way._ One thing to read at a time: the name of a room
    waits for a banner, companions wait for both and for what was found, and
    one conversation ends before the next (`run/talk.ts`). Loot rises as drawings
    over the chest or the fallen (`run/finds.ts`), clear of the panels
    (`besidePanels` in `fight/clear.ts`). When the party rests it sits down
    round the camp for a few seconds, until the player walks on; a camp is only
    offered when somebody is hurt. After the last fight time runs
    slowly for a moment, then everybody cheers. All of this is display: the
    run itself stands still meanwhile. On touch screens the log and the way out
    are in the pause panel.
- **Run log** (`run/log.ts`). `describeRunEvent(content, before, after,
event)` gives one sentence per `RunEvent` (rooms by their template's name,
  groups by their encounter's, members by their build's, props by their
  data name), or null for `fight`, whose events show on screen.
  `test/run.test.ts` lists every run event type: a new one fails to compile
  there until it has words.
- **The line at the bottom** (`run/line.ts`, pure): the newest sentence of the
  log, for four seconds. What comes right behind another waits until that one
  can have been read; a trap underfoot cuts in.
- **The player's fall** (`run/fall.ts`, pure): the run is already over, or a
  newcomer already awake at the last fire, when their character goes down.
  `run/screen.ts` keeps drawing the run as it was last (`drawn`) for two
  seconds, the view goes to whoever lies there and it grows dark, with
  `endings.caught` as the last thing a newcomer notices; a tap or a key skips
  it. Then comes the end of the run, with the portraits it already has, or the
  dark lifts from the place where the newcomer wakes.
- **A win**: the banner says `endings.beaten` of the place. Once the finds
  have been seen, the way out is the one bright button, named by
  `endings.beaten.home`; what else there is to use stays, less bright.
- **End of a run** (`run/end.ts`, from `runSummary`): how it ended in the
  place's own words (`endings` in territories.json: won, left, lost, lost with
  the boss already beaten; `quiet` for a win after which nobody cheers), what
  there is to do in the city now (points to spend, a new place behind the
  door), the gear somebody put on during the run, what goes
  into the store in the city, dungeon time, the run's shape (`summary.legs` as a small polyline
  from the entrance and "North 3 rooms, then East 2", `legsText`: how it
  inscribes on the global map, D14), survey data,
  XP, levels, and who went down where (not for how many runs: an injury does
  nothing in later runs yet), and what came home or was lost, supplies of the
  party's own included. "New run" keeps the party with a new
  seed; "Keep this party" (`run/keep.ts`) saves each member's build as the
  run left it, at the level the summary gives, in the build library (a
  preset becomes a new build of the player's own, a build already theirs is
  updated) and puts them in the workshop's slots.
- **Deep links** (`params.ts`): `encounter`, `party`, `builds` (the leader
  first, then the companions, `-` for an empty place), `seed` and `auto`. A run has no link
  yet: it starts from the workshop. A sandboxed frame gives the page no
  query string: everything is reachable from the start screen. A link with a party or a seed but no encounter opens the workshop.
- **Checks.** `pnpm test` covers the pure parts: the setup model, skills and
  combos in words, keys, the fight's clock and presses, sounds, and the world
  screen's camera, fog, run log, panels' text and session (on hand-built run
  states and a fake `RunCore`, `test/run.test.ts`). `pnpm smoke` drives the
  built client in Chrome under a strict content security policy: the setup
  screen, a fight with the keys and the mouse, both build editors, a sandboxed
  frame, a dungeon run up to its end screen, and the data editor; see
  `apps/client/scripts/smoke.mjs`. It reads every id from the running page and
  does not depend on what the AI chooses. Scripts drive the page through
  `window.__ds` (`hook.ts`): the fight and the run in progress, headless
  steps, page coordinates of places, and what was played.

## Feedback from the player

While the game is opened from Claude, "Feedback" (F2) in a run or a fight
stops time: a click picks something, and what is written about it is kept for
Claude to read (`apps/client/src/feedback`). The data editor has the same for
every entry, and lists all of it under "My feedback". Anywhere else (`pnpm
dev`, a plain file server) the page has no storage and shows none of this.

- **A note** (`Note` in `notes.ts`) is one document of the `feedback`
  collection of the page's database. `about` names an entry of the data, as
  the editor does (`kind` "props", `id` "barrel"), so it keeps its meaning in
  later builds; walls, floors, corridors and what lies about by itself
  ("scenery") have kinds of their own. `where` has the seed, the hex, the room
  and the party, `build` the commit, `edits` the drafts in play. `picture` is
  the id of an asset: the view, with a ring round the place clicked. The
  artifact must declare the `db` capability, and `assets` for the pictures.
- **Answering:** set `status` to `"done"` and `answer` to a sentence for the
  player ("The lid is thicker now."). The page shows it under "Done", where the
  player can open the note again. Only the player deletes notes.
- **What a click is on:** `stage.pick` (`scene/pick.ts`) casts a ray at the
  place, whose meshes say what they are in `userData` (`PlacePart`), and
  `subjects.ts` turns it into choices, the likeliest first. Whatever new is
  added to a place needs a `PlacePart` to be picked.

## The data editor

"Edit game data" in the workshop (`apps/client/src/editor`) edits every
file of `packages/content/data`: jobs and skills as trees, the rest as lists,
all with one form.

- **It is built from the schemas.** `packages/content/src/shape.ts` turns the
  Zod schemas into plain data; `drafts.ts` cuts the files into collections of
  entries ("skills", "combat.moves"). A new field or a new file shows up in the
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
- **Companions:** the form plays each line that has a recording and marks those
  that do not (`voices.ts`, from the files in `public/audio`). A build that
  breaks the rules of the game (too many points, a missing prerequisite) is
  explained too; the game runs, but nobody can pick that companion.
- **Looks:** companions, presets and receptionists have a picture beside their form (`look.ts`), with sliders for a
  body of their own and, for a head made of the player's parts, a choice of face, hair and eyes. A body in
  `bodies` is shown as usual and with everything at either end of its limits.
- An entry's id never changes in the editor, since other data and voice files
  refer to it: change its name instead.
