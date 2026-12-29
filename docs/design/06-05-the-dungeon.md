# 6.5 The dungeon

## Structure and generation

- One dungeon, procedurally generated at the start of the game, with several depths and biomes (caves, crypts, forests, lava pits), each with its own resources and challenges.
- Made of rooms and corridors with traps, monsters, chests and hidden passages. Generation is procedural, but can include "forced" authored rooms that the generator must place (boss rooms, onboarding set pieces, story moments). How much is authored is settled after playtesting.

### Traps, secrets and events (D40)

Guillaume, 28 Dec 2026: traps, secret passages, hidden treasure rooms, random events, and areas that only a companion with the right craft can open.

Guillaume, 28 Dec 2026, after playing: secret doors and traps work well but are maybe too obvious. Exploring matters, for it is an adventurer's job: they should be more varied, some harder to find than others, and some secret doors could need a puzzle.

Guillaume, 29 Dec 2026, after playing the second set (D44): no searching, for it makes one stop every few steps. The surroundings hint at secret doors and traps, not in an obvious way, so that one sometimes enters a place, thinks it perfect for a trap, and is right.

_As built, to react to:_

- **Nothing of it is needed.** A run can always be finished without finding or opening any of it. The first run has none.
- **Hidden rooms** lie behind a wall that looks like any other. Once it is found, anybody can open it. Behind it is a treasure room. Four kinds: a cracked wall, a doorway that was plastered over, a hinged bookcase, and a wall that turns when a worn stone is pressed.
- **The place hints at what it hides, always and never loudly.** Near every trap and every hidden door lies something that belongs to it: footprints that end at a wall, a candle whose flame leans where there is no window, coins somebody dropped, rusty needles, a scorched patch, a scratch as straight as a ruler, dead rats without a bite on them. Now and then the signs of a trap lie where there is none, so that they make one careful and not certain.
- **Traps lie where somebody would put one**: in a doorway, before a chest, in the gap between two things, along a straight stretch, at the end of a way that leads nowhere. Hidden doors are mostly in quiet rooms that lead nowhere else, in a bare stretch of wall.
- **Finding a hidden door**: the player walks straight against the wall for a moment, or taps it. There is nothing to press and nothing to wait for. A companion of the right craft sometimes sees one by themselves.
- **Finding a trap**: anybody may see one in time while walking, some more easily than others, and a companion of the right craft best of all.
- **Companions wonder aloud**: once in a while one of them stops at such a sign and says something about it ("Finch counts the dead rats. Not a bite on any of them."), never what it means or where.
- **Doors with a puzzle** stand in plain sight, and a treasure room lies behind. Three kinds: stone beasts to wake in the order of a riddle; fire bowls on one chain, where touching one also turns those next to it; and a door with dials, whose signs are carved in stones in rooms near by. The pieces and the answer are drawn anew for every run, and a mistake costs nothing but time.
- **An outline of the walkable floor** (Guillaume, 29 Dec 2026, to be tried): a line shows where one can walk, on floor the party has seen. It gives nothing hidden away: a closed secret door can't be walked through and has the outline of a wall, noticed or not, until it is opened. Hidden traps have no mark.
- The end of a run says how many of its hidden things were found.
- **Craft doors** can be seen by everybody, and each is opened by one craft: an iron-bound door (blacksmith), a crusted one (alchemist), a knotted curtain (tailor), a gem lock (jeweler), a hide-bound door (leatherworker). Behind it are materials for that craft. Most of them suit somebody in the party.
- **Traps**: needle darts, floor spikes, a fire grate, falling stones, a blade that runs along a slit (step aside, not along it) and gas that hangs in the air for a while. Only the player's character sets them off, noticed or not, and has about a second to get out of the red circle. They wear the party down but never fell anybody. A companion of the right craft takes a noticed one apart and keeps the parts.
- **Events**: a thing in a room, a few words and a choice, once each (a knocking sarcophagus, a well with coins, a small shrine, an unfinished map, a trapmaker's bench, a goblin stash). Some choices need a craft or a supply, some end in a fight. Time stands still while the player chooses, and they can always walk on.
- A survey finds everything hidden in its room.
- How many a run holds: `secrets` in `territories.json`. Upper warrens: 2 to 3 hidden rooms, 1 to 2 craft doors, 1 to 2 doors with a puzzle, 3 to 5 traps, 1 to 2 events.

## The two levels

Direction (Guillaume, not final) [Q7]: a two-level dungeon.

- **Global map (persistent, shared in async):** a loose map of biome territories, with the gates and stairs that connect one biome to the next. This is the layer that evolves, and that surges reshape (moving borders and gates, changing a territory).
- **Local map (per run):** rooms and paths are generated only when a run starts in a territory. What the party walks through is roughly mapped by default.
- **Cartography adds detail:** surveying records extra information such as treasure or monster locations, which then appears on the otherwise rough local map (to be detailed further in 6.6).

What follows from this:

- A run's exact room layout isn't kept, only its shape (see below), so a map made with cartography is the only way to go back to an exact layout. This strongly supports maps as playable instances (6.6, Q13).
- Shared state stays small: only the global map, plus per-territory counters (traffic, monster evolution) that surges and "high-traffic areas" can use.
- Shortcuts and entrances live on the global map, as known gates or stairs into deeper territories.
- [GAP] What persists between runs in a territory beyond the global map: cleared bosses, opened shortcuts, evolved monsters?

## Persistence: the intent (D14)

_Guillaume's examples of the interactions the system is aiming for. Build small first, but keep these as the goal._

**The shape of the dungeon is permanent, per player.**

- Example: a first run goes north for some rooms, then east, fights a boss and ends. The player's dungeon map now shows that path (north, then an elbow to the east).
- Next time, the player can **continue from where the path ended** (start eastward), or **start from the beginning**. Starting over regenerates the rooms along a similar shape, not necessarily identical.
- The shape is stored locally for each player; the exact rooms are not (that's what cartography maps are for, 6.6).

**Monsters that win become elites, then bosses, and are shared globally.**

- If the party dies or flees during an encounter, one monster from that encounter can become an **elite** in later runs, and for other players exploring the same area (async).
- Each further win "levels it up", until it becomes a **boss** in its own right.
- These monsters are somewhat permanent globally: once one has been killed a set number of times across all players, it disappears.
- A boss that kills several players can become the target of a **global quest** and get mentioned by townsfolk. When it dies it disappears for everyone, and townsfolk talk about the feat, crediting the player who got the kill.

Starting small: the shape memory and local elites work in single-player. Global elites, quests and credits come with async (D1).

[GAP] Is the "area" that shares elites a territory of the global map? How many global kills remove an elite? What gives an elite its identity (name, look, a trait from what it beat)?

First rules for elites (Guillaume):

- The area that shares elites is a **territory of the global map**.
- **Removal:** in single-player, one kill removes an elite. In async, the number of global kills will need tuning.
- **Identity:** an elite has a **name** and a **visual mark** that sets it apart from normal monsters.

| Victories against players | Result                              |
| ------------------------- | ----------------------------------- |
| 1st                       | Becomes an elite, gains a skill     |
| 3rd                       | Gains another skill                 |
| 5th                       | Becomes a boss, gains another skill |

These thresholds live in data, like every other rule list. [GAP] Where do the gained skills come from (a pool per monster type, or something tied to how it won, such as the party's weakness)?

**Note:** monsters that remember beating players and grow into named enemies, including across players, are close to Warner Bros' patented "Nemesis System" (Shadow of Mordor). It's worth a quick check of that patent's scope before a commercial release. Designing our own rules (shared elites tied to dungeon areas, global quests) is likely fine, but it should be checked, not assumed.

## Evolution

- Player actions alter the dungeon: killing monsters, triggering traps, discovering hidden areas.
- Over time new passages open, traps appear, monsters evolve. Monsters that defeat several adventurers grow stronger and can become bosses.

## Dungeon Surges

- Periodic, announced in advance. Reshape layouts, traps and monsters, often in high-traffic areas, making existing maps obsolete.
- Freshly changed or unmapped areas hold exclusive rewards and events, which pulls players into new territory.

[GAP] Surges are the title mechanic but are the thinnest system: frequency (with D3, probably every N runs or N elapsed days), scope (one region? a whole depth?), and what "announced" looks like in-game are undefined. [Q7]

[DECIDED D15, tuning by playtest] Surges are the game's take on **seasons and horizontal progression**: they shake up the world to keep exploration fresh.

- **Timing:** every N real-world days. This is the one deliberate exception to the run-based clock (D3).
- **Scope:** a surge affects everything in the dungeon.
- **What survives:** a share of the areas and entities that were actually mapped with cartography carries over. In single-player, each mapped thing can have a simple percentage chance to stay. In async, eligibility could be stricter, for example only things mapped by several players.

[GAP] What players keep across a surge (characters, gear and companions presumably stay)? Do per-player path shapes (D14) reset? What happens to elites and bosses? How far ahead is a surge announced, and what does that look like in town?

Answered (Guillaume): **player progression stays** across a surge (characters, gear, companions). **Per-player path shapes reset**, except the share of mapped paths that survives. **Elites and bosses reset** with the surge. A surge is **announced a few days ahead**. Crafted map items made before a surge get a mention saying so, marking them as mostly obsolete.

**In town:** the town itself is not affected by a surge. Townsfolk mention it, before it and in the days after, and urge the player to restock on supplies.

## Entrances and shortcuts

Players unlock extra entrances (varied starts) and shortcuts (start deeper or bypass sections).
