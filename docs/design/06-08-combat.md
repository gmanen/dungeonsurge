# 6.8 Combat

**Fully action combat is the game's only combat [DECIDED D36, 23 Dec 2026].** The player's character answers at once; companions and monsters do few things in a short time, so that a fight stays readable. It is played in single fights and all through dungeon runs, by any party against any monster. The two modes before it (turn-based on a hex grid, and real time with pause) are gone, with what existed only for them: turns, action points, mana and job resources (Momentum, Devotion), hit rolls, orders given during a pause and the hex grid inside fights.

The criterion has not changed (Guillaume): the combat must make two things **impactful on gameplay**:

- **Crafting and gear complexity:** material-driven bonuses, hybrid items, upgrades.
- **Accumulated job trees:** a character keeps a tree from every job they have held, and each job should change how the character plays in its own specific way, not just add numbers.

## What these goals ask of combat

1. **Many distinct verbs per character.** A character with three accumulated jobs may have a dozen meaningful options. The model must let the player see and use them all.
2. **Readable interactions.** "My copper-and-iron spear reaches two hexes and applies bleed; my Thief tree makes bleeding targets take backstab damage" is only satisfying if the player can plan it and see it happen.
3. **Expression across four characters.** Companions also have jobs and crafted gear. The player does not direct them in a fight (D21), so their part of the build has to show through visible rules and combos with the player (6.2).
4. **Room for job-specific mechanics.** Each job should bring a signature rule (a resource, a reaction, a positional trick), and combining jobs should combine rules.

## How it plays

Every number is in the data (`combat.json`, `skills.json`, `statuses.json`, `terrains.json`, `monsters.json`, `rules.json`). The values are Claude's proposal, for playtesting.

**The player acts at once.** Free movement, no hexes. Each click is a blow, and blows in a row make a combo (a hit lands about 0.1 s after the press). Holding the button is a heavy attack, the right button (or F) the weapon's special one. Skills have cooldowns only, cut a plain blow short and may be pressed slightly early. A dodge gets out of anything and blows pass through it. A skill given up before it lands costs nothing.

**The weapon decides the blows** (D45). Each type of weapon (`weapons.json`) has its own: how fast, how far, how wide, how heavy. Gear also counts through damage, armor, stats, on-hit effects (affixes) and the skills it grants (a shield blocks half of a blow from the front, now and then).

| Type             | Click                                 | Hold                                                                                  | Right click                                                                                                                          |
| ---------------- | ------------------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Sword and shield | A cut, a back cut, a lunge            | Two crossing cuts that leave a bleeding wound                                         | Parry: a blow or shot in the next 0.35 s does nothing; whoever struck from close by is stunned for 1 s, an elite or a boss for 0.5 s |
| Bow              | An arrow                              | A drawn arrow, larger, through everybody in its way                                   | Arrows rain on the place pointed at, five times                                                                                      |
| Fire staff       | A bolt of fire                        | A fireball that goes off on the first body in its way                                 | A wall of fire across the way that keeps burning                                                                                     |
| Holy staff       | A bolt of light                       | A lance of light through everybody that leaves them Weak                              | A circle that heals the party members near by                                                                                        |
| Spear            | Two thrusts, a sweep                  | A long thrust, further than any other blow, through a row; it leaves a bleeding wound | A whirl that throws back everybody round                                                                                             |
| Mace             | A blow, a back blow, a crushing swing | One hard blow that leaves the enemy Exposed                                           | A slam on the ground that stuns everybody round for 1 s                                                                              |
| Daggers          | Two stabs, a twist                    | Three quick stabs, stronger from the side and from behind                             | A rush past the enemy, to their back, that leaves them bleeding                                                                      |
| Throwing knives  | A knife, a second, then two at once   | Five knives spread out                                                                | A knife that pins an enemy where they stand for 2 s                                                                                  |
| Ice staff        | An icicle that slows                  | Five shards side by side, through everybody                                           | Ice bursts out all round and the ground stays frozen                                                                                 |

The attacks of the sword, the bow, the fire staff and the ice staff are Guillaume's, the others are Claude's proposal. The numbers, and what can be parried, are Claude's proposal: blows, rushes, arrows and bolts can, what falls on a place or bursts all round cannot. The other types have only their combo so far, and holding the button strings it together. On a phone Strike is tapped or held, and the special attack has a button right above it.

**Who fights with what** (`weapons` in `jobs.json`). Guillaume chose the types of the Adventurer and of the first jobs (29 Dec 2026); the split over the second jobs is Claude's proposal, but for the flail, which Guillaume wants on one of them. Whoever takes a job keeps the types of the jobs before it.

| Job            | Types it adds                                                     | Still to come |
| -------------- | ----------------------------------------------------------------- | ------------- |
| Adventurer     | One-handed sword (with or without a shield), bow, fire staff      |               |
| Warrior        | Spear (with or without a shield)                                  |               |
| Acolyte        | One-handed mace, holy staff                                       |               |
| Mage           | Ice staff                                                         |               |
| Thief          | Daggers, throwing knives                                          |               |
| Knight         | Two-handed hammer                                                 |               |
| Master at Arms | Two-handed sword                                                  |               |
| Wizard         | Wand and arcane staff, for more complex attacks than fire and ice |               |

Later jobs share the rest of Guillaume's list: flails, halberds, fist weapons, axes, crossbow, scythe, blood staff, and the exotic whip and grimoire for later or secret jobs.

**Mastery of a weapon** (D45). Each type of weapon has a small tree of its own (skills in `skills.json` with a `weapon` instead of a `job`), paid for with the same points as the jobs' trees. What is in it is Claude's proposal: one mastery for the basic attacks, then one for the heavy and one for the special attack (three levels each), and at the end one that adds something new (one level, and it needs two levels in both). Points in a weapon do not count for a job, neither for its limit nor for the stats it brings. They work only with that weapon in hand, and only the types of weapon somebody's jobs allow can be learned. The two-handed sword, the hammer and the arcane staff have no tree yet, as they have no heavy and special attack.

**How hard a skill hits.** Damage is consistent for what a skill does (Guillaume, 29 Dec 2026): one that strikes a single enemy hits harder than one that strikes several. The numbers are Claude's proposal. At level 1, as a multiple of a weapon hit:

- one enemy: 1, and 0.15 more for each second of cooldown (5 seconds: 1.75);
- several enemies (a sweep, a rush, a burst): 60% of that;
- a quarter less when it also throws back, leaves a status or changes the ground.

A test holds the Adventurer's skills to within 10% of it. The first jobs' skills mostly fit; Smite and Judgment hit harder than the rule and wait for a look at the Acolyte. Skills count in weapon hits, so they serve every weapon and grow with it.

**The others act seldom.** Monsters take turns, with every kind of attack (webs, arrows and spells too): at most two blows are on their way to one character and three in all, and they fall on the same character at least 1.1 s apart, which is what a dodge needs to be ready again. Somebody who stands alone faces one blow at a time, 1.5 s apart (Guillaume, 26 Dec 2026: too many spiders attacked at the same time). Whoever has struck steps back and another takes its place; the rest circle. A group does not use the same skill on somebody twice within 6 s. Every enemy blow shows where it will land. It turns with its target only at first (the first third or so) and then goes where it was aimed, so stepping aside works (Guillaume, 29 Dec 2026: attacks followed the player until just before they fell, which got messy with several monsters). A monster may strike several times in a row, aiming each blow anew; there is always time to dodge between two of them. Shots stop at walls and at the first body in their way, so standing in front of somebody protects them.

**Companions weigh the situation.** A few times a second each companion scores what it could do and does what scores best, with some chance in it:

- take on enemies nobody holds, away from the player's own fight;
- stand by an ally with enemies on them;
- stand guard over an ally in a long spell;
- heal;
- begin a long spell when it would catch enough enemies and nobody is on the caster;
- when a big blow is coming: get out of its reach, get behind a shield if that is nearer, or hold the shield if others would have trouble getting out;
- drop everything and come back when the player's character is far away.

**Each kind of monster has moves of its own** (Guillaume, 29 Dec 2026: more kinds of attack, not every spider needs to crowd in; elites and bosses above all should do more). Which ones, and every number, are Claude's proposal:

**Each family fights in its own way** (D49). The difference is there from the first levels; harder tricks come in with the level of the dungeon, which on hard is higher than the player's. What each does and all the numbers are Claude's proposal (`families.json`, and `later` in `monsters.json`).

| Family                | How they fight from the start                                                                                                                                                                                                                                                                                                              | What comes in later                                                                                                                                       |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rats, a swarm         | Bite and dart out of reach, always on the move.                                                                                                                                                                                                                                                                                            | 4: when one falls, those near go wild for a moment; lean rats dart through people. 9: lean rats squeal for another; giant rats' bite festers and weakens. |
| Goblins, a troop      | Shields stand in front, archers behind them. When one falls the others run for a moment, once each, unless a boss or an elite of theirs stands; when that one falls, all run.                                                                                                                                                              | 4: bruisers rush with the shield. 5: archers throw iron spikes on the floor. 9: three pots of powder at once.                                             |
| Spiders, hunters      | Keep further away, scuttle and freeze, make for somebody's back, and go for whoever is slowed or held.                                                                                                                                                                                                                                     | 5: spinners drag somebody out of the party with a thread. 9: hurt ones run up the wall and drop, one at a time.                                           |
| Skeletons, relentless | Come on slowly, stand still while they wait, and are only thrown off by heavy blows. Struck down they are a heap that gets up after 4 s, once, unless it is broken or nobody of theirs stands. A priest mends a heap at once. Breaking one takes several blows, and companions leave it to the player: break it, or beat the others first. | 4: double cuts and long bones. 8: they get up with a blow all round.                                                                                      |

Bosses keep to ways of their own. In the first run only rats and goblins are met.

| Who       | What they do                                                                                                                                                                            |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rats      | Dart past somebody and back again.                                                                                                                                                      |
| Spiders   | Some bite and spring at somebody. Spinners keep away and throw webs at a place: little damage, but whoever stands or walks there is slow. Fire burns webs away.                         |
| Goblins   | Archers loose three arrows with room between them; shield bearers and bruisers rush; bruisers swing twice.                                                                              |
| Skeletons | Warriors cut twice; archers draw a long bone that goes through everybody; priests call hands out of the floor in three places.                                                          |
| Elites    | A firebrand sends fire over the floor three ways, a captain charges twice, a cold one throws three spears of ice, a leaper leaps three times, a broodmother covers the floor with webs. |

**Bosses change as they are hurt.**

- **The Weaver** leaps three times in a row, throws webs all round somebody and spits venom five ways. Once hurt she climbs to the roof while her young come down. Nothing strikes her there and only her shadow is seen; it follows somebody, stops, and she drops on it, sooner if her young are beaten.
- **The goblin chief** swings three times in a row and, at half his health, runs through everybody twice. **Grukk** whistles for a rat.
- **The Gatekeeper** sweeps all round and lunges, makes bones rain in many places and, at half his health, wakes two skeletons.
- **Hask** stays slow, for new players: two swings, and at half his health a blow that cracks the floor three ways.

All of it keeps to the turns above, shows where it lands, and leaves time to dodge between two blows of a row.

**Companions stay with the player** (Guillaume, 26 Dec 2026). Monsters that strike from afar still back away from whoever comes close, but no companion pursues them for long. Distances are walking steps from the player's character, round the walls. A companion takes on an enemy it can strike from within 6 steps (`takeOn`), lets it go once that would take it more than 8 away (`leash`, both in `combat.json`), and then waits near the player, striking whatever comes in reach. It takes that enemy on again when the enemy comes back or the player moves up. Rushes keep to the same limit; only getting out of a big blow's way may lead a few steps past it.

Each companion gives these its own weights, says what it takes on, and sees what the others are about. Nothing knows about "moments": they are only counted, in simulation. Companions fight with every skill they have learned (D30); when each one is used is in 6.2.

**Combos (D28, D35).** When the player lays a status a companion can use, a companion may follow up, at most once every 7 s. A companion opens an enemy for the player at most once every 20 s: the player's skill that pays off on it is ready at once and lights up for 6 s. The list of statuses and payoffs is in 6.2.

**Statuses** last seconds. Bleeding, Poisoned and Burning hurt every 1.5 s, armor or not. Slowed walk slower, Rooted stay where they are but still strike, Stunned do nothing, Weak hurt less, Exposed are hurt more, Provoked go for whoever provoked them, Hidden are not seen until they strike or are struck.

**Ground.** Fire burns enemies who stand in it, ice slows them, charged ground stuns the first to step on it. Fire and ice put each other out. None of it harms the party.

**Losing (D25).** The fight is lost when the player's character goes down, whoever still stands.

**Heard, not watched.** Companions speak their lines aloud, each in a voice of their own and from where they stand, so that the player can follow them without looking: what they take on, whom they help, that a shield is up, that a spell needs time. They also call out when they are in trouble (below 35% health, once until they recover) and when somebody goes down. Besides voices, only skills make a sound (Guillaume, 23 Dec 2026): sword slashes and spells, realistic and in a fantasy anime style, never cartoonish. Ordinary attacks of companions and monsters, dodges, hits taken and signals are silent. The first sounds, for the sword, the shield, the bow, healing and Cinderfall, are to be judged by Guillaume and then set the style for the rest. The player's own are the loudest, and all of them step back while somebody speaks. Voices and effects have a volume each. No line names a party member, since who is in the party depends on the run (Guillaume, 23 Dec 2026); lines that do are for companions who are related, and would be written as such.

**In a dungeon run** the fight happens where the party was seen, on the dungeon's own floor, and may move from room to corridor. Another group that sees the fight joins it. Getting away means breaking sight for 6 s, or getting far from every monster (6.7).

**What the simulation says** (`pnpm sim`, autoplay): the party moments (a spell guarded, a second front, a huddle behind a shield) come out of the companions' general behaviour, not out of scripts, and are counted there. Autoplay is no measure of difficulty for a person, and balance is not addressed yet.

## Design rules proposed to make gear and jobs matter

- **Each job has a signature mechanic.** Examples to react to: Warrior builds momentum by moving and spends it on attacks; Knight creates guard zones and reacts when allies are hit; Mage leaves elemental terrain; Thief gets backstab bonuses from facing and flanking. Accumulating jobs means combining signatures.
- **Loadout limit.** Characters equip a limited number of active skills from any of their trees (for example 6 slots), plus passives. Keeps choices meaningful and turns readable. Since everything carries over (D7), this limits what is equipped for a run, not what is learned. Decided: 5 active skills for now (D20). Since D30 the limit is for the player's character only: a companion fights with every active skill it has learned (6.2).
- **Gear grants verbs, not just numbers.** Weapon type sets the chain of blows (a spear reaches further, a shield blocks, a bow needs a clear shot). Materials add effects that interact with job mechanics (copper adds bleed, iron adds push, a fire material leaves burning ground).
- **Synergies across characters** (from the original): one character's effects set up another's (burning ground exploited by the Warrior). Decided since: the player sets up the companions and the companions set up the player (D28). The setups, the payoffs and who serves whom are in 6.2, "Setups in both directions".
- **Reactions and cooldowns** (from the original) stay.
- **Environment** (from the original): destructible cover, traps, interactive objects.

[GAP] Stats, damage formula, status effects and crowd control types, enemy AI and boss design are undefined. [GAP] Simultaneous planning versus initiative: with model A, use individual initiative for the prototype.

## How we got here

| When         | What                                                                                                        | Verdict                                                                                     |
| ------------ | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| 15 Dec 2026  | Turn-based on a hex grid (D17), chosen among five models because it was the easiest to read, build and test | "Kind of a slog"                                                                            |
| 16 Dec       | Action points instead of one action per turn (D29); setups in both directions (D28)                         | The setups stay                                                                             |
| 17 to 18 Dec | Real time with pause next to it, compared over four playtests                                               | Preferred to turns (D32), but skills did not answer fast enough and combos were hard to see |
| 22 Dec       | One fight in the fully action direction, "Openings" (D35)                                                   | "A lot more responsive, it plays good now"                                                  |
| 23 Dec       | Companions speak                                                                                            | "The voices do help"                                                                        |
| 23 Dec       | Fully action combat everywhere, the rest removed (D36)                                                      |                                                                                             |

**For later** (Guillaume, 23 Dec 2026), once the skill trees take shape: skills need icons, also used to mark enemies who are primed for the matching skill, and a special animation that makes a priming skill pop.
