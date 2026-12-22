# 0. Decisions log

| # | Decision | Date |
| --- | --- | --- |
| D1 | Early prototypes, and possibly the first version, are single-player. Asynchronous multiplayer features are important and are added as soon as possible after that. The architecture is async-ready from day one. | 11 Dec 2026 |
| D2 | Runs are extraction-style: loot is at risk until the party leaves the dungeon. A party wipe loses unbanked loot. Downed characters are injured and unavailable for some runs. No permadeath. | 11 Dec 2026 |
| D3 | The game clock is run-based: crafting orders and other town progress advance per completed run, scaled by the run's length and difficulty (runs are not all equal). | 11 Dec 2026 |
| D4 | The main character is an adventurer whose own craft is cartography. Companions handle all other professions. Cartography is the game's signature system and is designed in its own section (6.6). | 11 Dec 2026 |
| D5 | Early prototypes use a web stack (TypeScript). The engine choice is revisited after prototyping. | 11 Dec 2026 |
| D6 | The living dungeon (evolution, surges, maps going out of date) is a core pillar of the game, alongside tactical combat, teamwork and customization. | 11 Dec 2026 |
| D7 | All skills and perks carry over on a job change. Some skills evolve into an improved version from a later job and replace the earlier one (Swipe as a Warrior becomes Cleave as a Knight). | 15 Dec 2026 |
| D8 | One character level. Each level gives one point to put into a job. Stats come from gear and/or per-job bonuses earned with job points (open, Q14). | 15 Dec 2026 |
| D9 | Skill points work like Ragnarok Online: one point in a skill of a job's tree unlocks it, more points level it up. Evolving a skill from a later job also costs one point, then more points level up the new form. | 15 Dec 2026 |
| D10 | Skills have prerequisites inside a tree; max level is per skill (typically 1 or about 5); an evolved skill stacks on its base, with base levels improving base attributes and evolved levels improving the new ones (Swipe and Cleave example in 6.1). | 15 Dec 2026 |
| D11 | Gear slots: main hand, off hand, head, body, hands, legs, feet, neck, 2 rings, with multi-slot items (robe = body + legs, two-handed weapon = both hands). Rarity: common/white, uncommon/green, rare/blue, epic/purple, legendary/orange. Both easy to modify in data. | 15 Dec 2026 |
| D12 | Rarity sets the number of affixes (one effect each); common items have none. Crafting a higher-rarity item needs materials of the matching rarity. | 15 Dec 2026 |
| D13 | First direction: gear drops as loot (mostly white, rarely higher). Looted gear can be equipped or disassembled, not sold. Players sell their craftsmen's services: the buyer supplies materials and pays a gold fee, minus a tax. | 15 Dec 2026 |
| D14 | Intent for persistence: the dungeon's path shape is permanent per player (continue from the end of the path, or restart and get regenerated rooms along a similar shape). Monsters that defeat players become elites, then bosses, shared globally, with global quests and townsfolk crediting the killer. Start small. | 15 Dec 2026 |
| D15 | Surges are periodic every N real-world days (an exception to the run clock), affect the whole dungeon, and act as seasons. A share of what was mapped with cartography survives (single-player: a chance per item; async: e.g. only things mapped by several players). Tuned by playtest. | 15 Dec 2026 |
| D16 | Runs: about 30 minutes baseline, varying; limited heals, supplies and rest; exit any time out of combat with no penalty; fleeing a fight loses part of the loot and injures downed characters; injuries last 1 to 3 runs. | 15 Dec 2026 |
| D17 | Combat is turn-based on a hex grid for now; may change after playtesting (an action-combat comparison is possible, see 6.8). | 15 Dec 2026 |
| D18 | Stats: STR, DEX, AGI, CON, INT, SPI as proposed in 6.1. | 15 Dec 2026 |
| D19 | Affixes per rarity: common 0, uncommon 1, rare 2, epic 3, legendary 4. | 15 Dec 2026 |
| D20 | Loadout limit: 5 active skills equipped per character for a run, chosen from every skill learned. Value kept in data, to tune. | 15 Dec 2026 |
| D21 | In combat the player controls only their own character. Companions are support characters played by the AI, and encounters are balanced for that. The companion AI must be good enough that companions never feel useless or in the way. | 15 Dec 2026 |
| D22 | Direction: companions do not use the player's jobs. Each has a crafting job and a dungeoneering job, which is a companion version of the player's second jobs (Knight, Priest and so on). Their skills synergize with the player's. Support includes dealing damage, not only heals and shields. How companions work in detail is not settled (6.2). | 15 Dec 2026 |
| D23 | Companion skills are trigger-based rules ("when this happens, I do that"). The trigger and the action are both explicit to the player. | 15 Dec 2026 |
| D24 | Companion jobs have small skill trees. The player assigns their points in town, never during a fight. | 15 Dec 2026 |
| D25 | A fight is lost when the player's own character is downed, whatever the companions still do. | 15 Dec 2026 |
| D26 | No orders to companions during a fight for now. This may come later, as part of jobs with a leadership theme. | 15 Dec 2026 |
| D27 | Companions wear gear, and they are the ones who craft it. The player's character crafts no gear (its craft is cartography). | 15 Dec 2026 |
| D28 | Setups go both ways. The player sets things up for the companions, and the companions set things up for the player: player skills benefit from the debuffs and buffs companions give, and companions provide the ones that fit the skills the player took in their loadout. | 16 Dec 2026 |
| D29 | An action point system replaces the single action per turn. Stronger skills cost more action points; setup skills cost fewer, so putting a debuff on does not feel like giving up the turn. | 16 Dec 2026 |
| D30 | Companions have no loadout limit: they keep all their skills and use them depending on the player's loadout. The limit of 5 (D20) applies to the player's character only. | 16 Dec 2026 |
| D31 | Movement stays a separate budget from action points: a unit walks its movement before, between or after its actions, and walking costs no action points. | 17 Dec 2026 |
| D32 | After the action combat A/B (four playtest passes): Guillaume prefers real-time-with-pause combat, since plain turn-based can be tedious. Best of all would be a setting that lets the player choose between the two, if both can be balanced. The A/B is closed. | 18 Dec 2026 |
| D33 | Allies can walk past each other but never stand on the same hex, and corridors between rooms are two hexes wide. (A party of three, also decided on 19 Dec, was reversed on 22 Dec: a party is back to four, the player's character and three companions, with the encounters sized for four.) | 19 Dec 2026, party size reversed 22 Dec 2026 |
| D34 | The game is shown in an isometric 3D view, with animated characters and a more detailed environment, built with three.js. How it looks is still to be judged from the first prototype. | 22 Dec 2026 |
| D35 | Combat goes fully action (replacing D32: real time with pause as the main mode, and the switch between two modes), as long as the combos between the player's character and the companions keep working. Direction: "Openings", with combos mostly started by the player and only sometimes by a companion, never a constant loop of prompts. The rest of the time companions play their own role. Party moments (guarding a mage through a long spell, a second front, a huddle behind a shield) should come out of the companions' general behaviour, not out of scripts. To be confirmed by playing one test fight next to the current combat. | 22 Dec 2026 |
| Open | Combat model: the hybrid system is no longer assumed. To be chosen by which model best supports impactful crafting, gear and accumulated job trees. See 6.8 and Q2. |  |
