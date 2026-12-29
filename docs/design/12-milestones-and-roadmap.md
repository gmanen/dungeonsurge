# 12. Milestones and roadmap

_Updated 15 Dec 2026. Each milestone ends with something playable in the browser and one question it answers. Only the decisions a milestone needs have to be settled before it starts; the rest stays open._

| Milestone                                | Deliverable                                                                    | Question it answers                                          | Rough size   |
| ---------------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------ | ------------ |
| M0. Foundations                          | Repo, data schemas, CI, agent instructions                                     | Can agents work safely in this repo?                         | 1 week       |
| **M1. Combat sandbox (first prototype)** | One hex fight in the browser: party of 4 against a monster group               | Is the combat fun, and do jobs and gear change how you play? | 2 to 4 weeks |
| M2. One run                              | A 30-minute run through a generated layout, with loot and resource pressure    | Is a run fun from start to exit?                             | 3 to 5 weeks |
| M3. Town loop (vertical slice)           | Run, town, craft, level, run again, with saves                                 | Does the loop make you want another run?                     | 4 to 6 weeks |
| M4. Living dungeon                       | Global map, persistent paths, elites, cartography maps, surges (single-player) | Does the dungeon feel alive, and is cartography worth it?    | 6 to 8 weeks |
| M5. Async alpha                          | Small backend: map sharing, shared elites, workshop orders between players     | Do the async features add to the game?                       | 6+ weeks     |

Sizes assume part-time work with agents doing most of the coding; treat them as order of magnitude only.

## M0. Foundations

- TypeScript workspace (rules core, client, content data), Vitest, CI on every change (11.2).
- Data schemas and validation tests for the rule lists that M1 needs: jobs, skills, stats, gear slots, rarity, affixes, monsters.
- Design moved into the repo as short markdown files per system, plus the decisions log (D1 to D16) and an agent instructions file.

## M1. Combat sandbox: the recommended first prototype

Why first: combat is the riskiest and most central system. Gear, jobs and skill evolution all exist to make it interesting, so if it isn't fun nothing else matters. It is also the easiest thing for agents to build and test headlessly.

**In scope**

- Hex grid, turn-based, individual initiative, player controls all 4 characters (changed by D21 after playtest 1, and by D36: fully action combat).
- The 4 first jobs (Warrior, Acolyte, Mage, Thief), each with a signature mechanic and 3 or 4 skills with levels (D9, D10).
- One second job with one skill evolution (for example Knight, Swipe into Cleave) to test D7 and D10.
- Stats (Q14) and gear in slots (D11), including weapons that set basic actions, and a few affixes (D12).
- 5 or 6 monster types with simple AI; one elite with a name and an extra skill (to preview D14).
- A setup screen: pick jobs, spend points, equip gear, start a fight. Placeholder 2D visuals (PixiJS).
- Headless simulation: auto-played fights to check balance and catch broken combos.

**Out of scope:** exploration, loot, town, crafting, saves, 3D.

**Decisions needed before M1:** combat model (D17), stat set (D18) and affixes per rarity (D19) are settled. Loadout limit set to 5 skills (D20). Nothing blocks M1.

**Done when:** you can play a dozen different party builds against a few encounters, and different jobs and gear clearly lead to different tactics.

### Playtest 1 (15 Dec 2026)

Guillaume played the first build and found it fine as a sandbox for the combat system. Two key fixes shipped the same day: skill keys 1 to 5 work on AZERTY keyboards without Shift, and Space ends the turn.

The main finding is that the sandbox misses the intent of the game: the player should play one character, with AI companions in support (D21, D22).

### Companions pass (15 Dec 2026)

Built after Guillaume agreed the basis of the companion design (D23 to D27, 6.2). The sandbox now plays as intended: one character for the player, up to three companions played by the AI on rules the player can read.

- **Four companion jobs** with small trees: Shieldbearer, Marksman, Chaplain, Evoker (6.2 lists every rule and the choices to confirm).
- **Combos:** the player's skills put states on enemies (Weak, Bleeding, Slowed, burning ground...) and the companions' rules follow up on them.
- **Setup:** your character, then up to three companions; each companion's points, gear and the order of its rules are edited before the fight.
- **In the fight:** companions act on their own, the log says which rule they applied and why, and the fight is lost when your character goes down.
- **`pnpm sim`** reports the leader's share of the party's work and has a balance view.

The eight encounters were thinned for one character plus three companions, with the simulator (20 fights per pairing, the leader on autoplay too). Share of fights won, averaged over the parties of the encounter's level, and the range across them:

| Encounter       | Level | Monsters    | Won on autoplay | Range across parties |
| --------------- | ----- | ----------- | --------------- | -------------------- |
| Rat cellar      | 12    | 5           | 99%             | 95% to 100%          |
| Goblin camp     | 12    | 4 (was 5)   | 81%             | 40% to 100%          |
| Spider nest     | 12    | 7           | 58%             | 30% to 95%           |
| Crypt gate      | 12    | 6 (was 7)   | 31%             | 15% to 45%           |
| Goblin warband  | 20    | 7 (was 9)   | 70%             | 10% to 100%          |
| Bone gallery    | 20    | 8 (was 10)  | 63%             | 10% to 100%          |
| Ossuary         | 20    | 8 (was 10)  | 68%             | 40% to 100%          |
| Gnawer's warren | 20    | 14 (was 15) | 59%             | 5% to 100%           |

How to read it: these are rough numbers, not a balance. Autoplay plays the leader carelessly, and since the fight is lost when the leader falls (D25), parties led by a fragile character (mage, thief, assassin, greatsword) lose often on autoplay and parties led by a shielded Knight almost never. A person playing the leader should do better with the fragile ones. On autoplay the leader deals between a third and two thirds of the party's damage, around the "about half" target.

### Two-way setups pass (16 Dec 2026)

Guillaume played the companions pass and found it much more aligned with the vision. Built from his feedback: setups in both directions (D28), companions without a loadout limit (D30), and action points (D29, since removed).

### Fully action combat (22 to 23 Dec 2026)

After comparing turns, real time with pause and one fully action fight, Guillaume chose fully action combat for the whole game (D35, D36). Every job, weapon, monster and status was moved onto it, dungeon runs play it in place, and the other modes were removed. The win rates measured before then no longer mean anything; balance comes later.

## M2. One run

- One biome territory; rooms generated at run start, with forced rooms (a boss room).
- Exploration, surveying placeholder, rough auto-map.
- Several fights per run, limited heals, supplies and rest; exit out of combat anytime; flee penalty and injuries (D16).
- Loot: mostly white gear, materials; disassembly. XP, levels and job points.

**Decisions needed:** exploration mode (free movement or grid steps), what a "complete" run is, what a full wipe does. Proposed and built in the first M2 pass (6.7, "M2 proposal"), to confirm.

### M2 passes (18 to 19 Dec 2026)

Balance is out of scope for now. Fights were played in real time with pause (D32) until fully action combat replaced it (D36).

- **First pass (PR 15):** runs as a room-by-room map, fights in a separate arena. Guillaume: not what he had in mind.
- **Rework:** one contiguous dungeon explored in real time, in the "dungeon" biome (stone, wooden furniture, debris). Only what the party sees, by line of sight and light (torches, braziers, candles), is shown; seen areas stay on the map, dimmed. Monsters notice the party on sight and the fight is played in place. The run follows a main path of 2 or 3 legs with side paths; its legs are its shape for the global map (D14). Companions follow and react to props that match their interests ("Dorn picks a stick out of the pile of debris and swings it."). Kept from the first pass: supplies, camps, loot, equip and disassemble, XP, extraction, wipes. Data: `biomes.json`, `props.json`, `interests.json`, `rooms.json`, `territories.json`, `rules.run.explore`. Choices to confirm in 6.7.
- **`pnpm sim --run`** autoplays whole runs per party.

## M3. Town loop (vertical slice)

- Town as menus: roster, inventory, equip, level up, job change.
- Scripted onboarding: the stranded party becomes the first 3 companions.
- One or two crafting professions with an order queue on the run clock (D3), gold costs and repairs, the bank and trade goods.
- Injuries over runs, saves and loads.

**Decisions needed:** recipe structure, how materials pick affixes, durability rules.

## M4. Living dungeon

- Global map with 2 or 3 biome territories and gates.
- Persistent path shapes per player: continue or restart (D14).
- Elite progression to boss (single-player rules).
- Cartography: surveying, map items as playable instances (6.6).
- Surges on a real-day timer, with survival chances for mapped content (D15).
- Art test for the 3D look (Q9) can run in parallel from here; revisit the engine at the end of this milestone (11.3).

## M5. Async alpha

- Small Node backend reusing the rules core; accounts.
- Map sharing first (Q10), then shared elites and global quests, then workshop orders between players (D13).

## Prioritising the open questions

Every open question in this doc can be tagged with the first milestone that needs it. Anything tagged M3 or later can wait, which keeps the design work in step with what is being built.

## Working with agents

- Small tasks with acceptance criteria that tests can check ("a spear with iron pushes the target one hex on hit").
- Design docs and decisions live in the repo so every agent session starts from the same source of truth.
- You keep what agents can't do: playtesting for feel, taste on art, and design decisions.
