# 6.1 Characters and progression

## Jobs

- The main character starts as an **Adventurer** with basic skills.
- Characters change job by meeting a level requirement and completing a **job change quest**. Each job brings unique skills.
- Jobs form a **tree**: some jobs are prerequisites for advanced ones (for example Warrior, then Knight).
- **Retained perks:** characters keep perks from previous jobs, so versatility accumulates. Each job should change how the character plays in its own specific way (see the signature mechanics proposed in 6.8).

## Character creation

A new character begins at the desk of the adventurers' guild, seen through their own eyes (Guillaume, 26 December 2026).

1. One of the guild's receptionists, picked at random, sits at the desk (Guillaume, 28 December 2026). The receptionist explains the guild: it gives every adventurer a rank, F to start with, and pays for quests that are turned in.
2. They hand over papers to fill in: a name; female or male, hair, eyes and face shape; a first adventurer skill.
3. They take the papers back, sign and hand over the **adventurer card**. It is the character's information page in the game from then on.
4. The character walks out of the guild, and the player takes control. Behind the dungeon's door waits the [first run](06-07-runs.md#the-first-run).

Loading an existing party skips all this: it arrives in the square.

Whoever registered a character stays on their card for good. Later, receptionists may have different personalities, guide players differently and offer other kinds of conversation. In data (`receptionists.json`) each already has a look, a note on their manner and, where wanted, words of their own; Mirelle, Saffi, Tamsin and Odette are there so far.

As built, to confirm: the four skills to choose from are First Aid, Shoulder Barge, Stone Throw and Sand in the Eyes; everybody starts with a short sword and leather boots. Ranks and quests do nothing yet.

[GAP] Is the rank the character's own, or shared by the party?

## The Adventurer's skills

Reworked after Guillaume's playtest (29 December 2026): Shoulder Barge is good, Stone Throw was bad, and damage has to be consistent ([the rule](06-08-combat.md#how-it-plays)). The set and its numbers are Claude's proposal. Every skill works with any weapon.

| Skill                | What it is for                                                                                    | Needs            |
| -------------------- | ------------------------------------------------------------------------------------------------- | ---------------- |
| First Aid            | Heals yourself.                                                                                   |                  |
| Shoulder Barge       | A short rush that throws everyone in the way back. 60% more on a Slowed, Exposed or Marked enemy. |                  |
| Stone Throw          | One hard hit from afar that stops all but the heaviest blows. 60% more on a Weak or Marked enemy. |                  |
| Sand in the Eyes     | Those in front stumble and are left Weak.                                                         |                  |
| Leg Sweep            | Strikes everyone around and leaves them Slowed.                                                   | Shoulder Barge 2 |
| Fire Flask           | Bursts on a place and leaves burning ground.                                                      | Stone Throw 2    |
| Second Wind          | You hit harder for 8 seconds.                                                                     | First Aid 2      |
| Keen Eye (passive)   | You notice hidden things more often.                                                              |                  |
| Quick Feet (passive) | The next dodge comes sooner.                                                                      |                  |

Alone, an adventurer has two combos of their own: sand, then a stone; a leg sweep, then a barge. The tree holds 41 levels, against at most 15 points in the job, and seven active skills for five places, so two adventurers can play differently.

## Starting job tree (first draft)

| Base       | First job | Second jobs            |
| ---------- | --------- | ---------------------- |
| Adventurer | Warrior   | Knight, Master at Arms |
| Adventurer | Acolyte   | Priest, Monk           |
| Adventurer | Mage      | Wizard, Sage           |
| Adventurer | Thief     | Assassin, Rogue        |

Requirements for the tree:

- **Easy to edit.** The tree lives in data, not code: each job names its parent job(s), its requirements (level, job change quest) and its skill tree. Adding a job or moving it elsewhere in the tree is a data change, checked by a validation test (no orphans, no loops).
- **Secret jobs (later).** Some jobs are hidden: not shown in the tree and not available by default, unlocked by specific player actions. In data, a job can carry a hidden flag and an unlock condition.

[GAP] Can a job have more than one parent (a hybrid job needing two second jobs)? How many tiers after second jobs? What unlock actions can secret jobs use?

[GAP] The list of jobs, tree shape and number of tiers now have a first draft (starting job tree above). [GAP] What a "perk" is versus a skill: do all learned skills carry over, or only passives? [Q6]

[DECIDED D7] Everything carries over on a job change. Some skills **evolve**: a later job can offer an improved version that replaces the earlier skill, so the character ends up with one skill, not two. Example: Swipe learned as a Warrior evolves into Cleave as a Knight. In data, a skill can name the skill it replaces.

### The first job change

Asked for by Guillaume on 29 December 2026: a simple quest once a character has reached level 10 to 15, up to 15 points in the Adventurer, a choice among the first jobs, and if possible a suggestion from how the player has played. Only the first job change for now.

1. From **level 10** the adventurers' guild pins up "A trade of your own", beside its usual notices. A sign in the city leads there.
2. The quest: beat what waits at the end of the dungeon, and come back.
3. Handing it in opens the choice among the jobs that follow the character's own: Warrior, Acolyte, Mage, Thief. Each shows what it is about, the weapons it adds and its skills. The guild suggests one and says why.
4. The character keeps every skill and point. New points go into either job, up to 15 in each. The choice is for good.

**The suggestion** counts how the player's own character fights in runs: blows at arm's length, shots, spells, wounds mended, blows from the side or the back, blows dodged. Points in some skills count too. What speaks for which job, how much, and in which words is in `jobs.json` (`suits`). Before any fight has been counted, the weapon in hand decides.

With more than five active skills known, the skills page of the adventurer card lets the player choose which five go into a fight (D20).

Guillaume confirmed level 10 and that the choice is permanent (29 December 2026). As built, to confirm: the quest and its words.

[GAP] Second jobs open at level 15 in the workshop, which is early now that a character may put 15 points into the Adventurer and 15 into the first job. Their quests aren't written, so the story doesn't offer them yet.

## Levels and job points

- XP comes from defeating monsters, disarming traps and opening chests.
- [DECIDED D8] There is one character level. Each level grants one point to put into a job the character holds.
- Each job may have a cap on points, which pushes job changes (from the original; to confirm under D8).

[GAP] Is there a character level separate from job level (as in Ragnarok Online's base and job levels)? [GAP] Base stats (strength, dexterity, and so on) are referenced by crafting but never listed.

## Stats (open, Q14)

Where stats come from (Guillaume's options):

- **Mainly from gear**, which fits the crafting focus, or
- **From job points:** each point spent in a job grants that job's stat bonuses in a set pattern. Example for Warrior: 1 point gives +1 STR, 2 points give +1 STR and +1 DEX, 3 points give +2 CON, and so on. Like the job tree, these patterns live in data.

The two can combine: jobs give a modest base and gear gives the bulk and the specialisation.

**Stat set (accepted for now, D18).** Six stats. What each does in fully action combat (D36), as built:

| Stat               | What it does                                      |
| ------------------ | ------------------------------------------------- |
| STR (Strength)     | Damage of swords, heavy weapons, spears and maces |
| DEX (Dexterity)    | Damage of bows and daggers                        |
| AGI (Agility)      | Walking speed                                     |
| CON (Constitution) | Health                                            |
| INT (Intelligence) | Damage of spells                                  |
| SPI (Spirit)       | Healing, holy damage                              |

Hit chance, critical hits, initiative, mana and push distance went with turn-based combat, so DEX and AGI do less than planned. What else they should do is open.

[GAP] Does a point spent in a job also unlock or rank up skills in that job's tree, or are skills unlocked another way? How do skill evolutions (D7) tie into job points?

[DECIDED D9] Points are spent on skills, Ragnarok Online style:

- In a job's skill tree, **one point in an active skill unlocks it**; further points level it up.
- **Evolving a skill** (D7) works the same way: one point in the evolved skill from the later job turns the old skill into its new form, and further points level the new form up.
- A point spent in a job's tree counts as a point in that job, so per-job stat bonuses (if kept, Q14) follow from the points spent in that job.

[GAP] Do skills have prerequisites inside a tree (skill A at level 3 to unlock skill B)? Maximum level per skill? Does an evolved skill keep the old skill's levels? Can points be reset (respec)?

[DECIDED D10] Skill rules:

- **Prerequisites:** skills can require other skills inside a tree.
- **Max level per skill:** set skill by skill. Typical shapes are a 1-point skill or a skill of about 5 levels.
- **Evolved skills stack on their base:** the base skill's levels keep improving the attributes the base skill defines, and the evolved skill's levels improve the attributes the evolution adds.

Worked example (Warrior to Knight):

| Skill                          | Effect                                                                                                                     | What its levels raise                            |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| Swipe (Warrior)                | Hits a target; half the base damage spreads to adjacent enemies                                                            | Damage of the main hit                           |
| Cleave (Knight, evolves Swipe) | Full damage to the first target, then half to an adjacent enemy, then half again to another adjacent enemy not already hit | Percentage of damage passed to the extra targets |

Points in Swipe still raise Cleave's first-hit damage after the evolution. In data, an evolved skill references its base skill and adds or overrides attributes, each with its own per-level scaling.

[GAP] Can points be reset (respec)?

## Skill trees

Each job has its own tree of active skills (used in combat) and passive bonuses. Players choose which to develop by spending points on them (D9).

An active skill has a cooldown in seconds and no other cost. Some carry a **payoff**: a bonus when the target has a given status, which companions sometimes lay for the player (D28). The list is in 6.2.

Each first job has a heavy skill of its own (Crushing Blow, Judgment, Spark Line, Eviscerate) and at least two skills with a payoff.

## Equipment

[DECIDED D48] The adventurer card has a page for equipment: what is worn, what is on hand, and changing it. Worn gear can only be changed outside the dungeon, except in special cases such as the sword given in the first run.

Gear is looted or crafted by companions, and can be upgraded with dungeon materials. Gear should change how you play, not only raise numbers (pillar 3). [GAP] Equipment slots and item rarity aren't defined.

[DECIDED D11] Starting point for slots and rarity, all defined in data so slots and rarity levels can be added, removed or renamed:

- **Slots:** main hand, off hand, head, body, hands, legs, feet, neck, 2 rings. Some items cover several slots (a robe covers body and legs; a two-handed weapon takes main hand and off hand). Which weapons somebody may fight with depends on their jobs (D45, 6.8).
- **Rarity:** common (white), uncommon (green), rare (blue), epic (purple), legendary (orange).

[GAP] Weapon and shield slots (main hand, off hand, two-handed) are now included (main hand, off hand, two-handed weapons use both). Weapon type sets a character's basic actions (6.8). [GAP] What rarity changes: number of material bonuses, special effects, upgrade potential? How rarity relates to crafting quality (6.3).

[DECIDED D12] Rarity sets the number of **affixes**, each adding one effect to the item. Common (white) items have no affix, only the item's own effect (damage for weapons, armour for armour pieces, and so on). Crafting an item of a higher rarity needs materials of the matching higher rarity.

[GAP] Affixes per tier: 0, 1, 2, 3, 4 from common to legendary (D19). For crafted items, does the crafter choose affixes through the materials used (6.3), or are they rolled? Are loot affixes random?
