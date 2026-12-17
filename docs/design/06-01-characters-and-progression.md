# 6.1 Characters and progression

## Jobs

- The main character starts as an **Adventurer** with basic skills.
- Characters change job by meeting a level requirement and completing a **job change quest**. Each job brings unique skills.
- Jobs form a **tree**: some jobs are prerequisites for advanced ones (for example Warrior, then Knight).
- **Retained perks:** characters keep perks from previous jobs, so versatility accumulates. Each job should change how the character plays in its own specific way (see the signature mechanics proposed in 6.8).

## Starting job tree (first draft)

| Base | First job | Second jobs |
| --- | --- | --- |
| Adventurer | Warrior | Knight, Master at Arms |
| Adventurer | Acolyte | Priest, Monk |
| Adventurer | Mage | Wizard, Sage |
| Adventurer | Thief | Assassin, Rogue |

Requirements for the tree:

- **Easy to edit.** The tree lives in data, not code: each job names its parent job(s), its requirements (level, job change quest) and its skill tree. Adding a job or moving it elsewhere in the tree is a data change, checked by a validation test (no orphans, no loops).
- **Secret jobs (later).** Some jobs are hidden: not shown in the tree and not available by default, unlocked by specific player actions. In data, a job can carry a hidden flag and an unlock condition.

[GAP] Can a job have more than one parent (a hybrid job needing two second jobs)? How many tiers after second jobs? What unlock actions can secret jobs use?

[GAP] The list of jobs, tree shape and number of tiers now have a first draft (starting job tree above). [GAP] What a "perk" is versus a skill: do all learned skills carry over, or only passives? [Q6]

[DECIDED D7] Everything carries over on a job change. Some skills **evolve**: a later job can offer an improved version that replaces the earlier skill, so the character ends up with one skill, not two. Example: Swipe learned as a Warrior evolves into Cleave as a Knight. In data, a skill can name the skill it replaces.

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

**Stat set (accepted for now, D18).** Six stats, each tied to a clear combat rule on the hex grid:

| Stat | What it does |
| --- | --- |
| STR (Strength) | Melee and thrown damage, push distance, heavy gear requirements |
| DEX (Dexterity) | Accuracy, critical chance, ranged damage, trap disarming |
| AGI (Agility) | Initiative, movement range, evasion |
| CON (Constitution) | Max HP, physical resistance, injury recovery |
| INT (Intelligence) | Spell power, area size, mana |
| SPI (Spirit) | Healing power, status resistance, mana regeneration |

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

| Skill | Effect | What its levels raise |
| --- | --- | --- |
| Swipe (Warrior) | Hits a target; half the base damage spreads to adjacent enemies | Damage of the main hit |
| Cleave (Knight, evolves Swipe) | Full damage to the first target, then half to an adjacent enemy, then half again to another adjacent enemy not already hit | Percentage of damage passed to the extra targets |

Points in Swipe still raise Cleave's first-hit damage after the evolution. In data, an evolved skill references its base skill and adds or overrides attributes, each with its own per-level scaling.

[GAP] Can points be reset (respec)?

## Skill trees

Each job has its own tree of active skills (used in combat) and passive bonuses. Players choose which to develop by spending points on them (D9).

Since D28 and D29 an active skill carries two more things:

- **A cost in action points**, from 1 to 6, next to its mana cost and its cooldown. The cost says what the skill is: 1 or 2 for a setup, 3 for a normal attack skill, 4 for a strong one, 5 or 6 for a heavy finisher. The rules and the table of costs are in 6.8, "Action points".
- **Sometimes a payoff:** a bonus the skill gets when its target carries a given debuff, or its user a given buff. Companions lay those statuses for a player whose loadout can use them. The list of payoffs is in 6.2, "Setups in both directions".

**Four skills added with the payoffs** (proposed by Claude, to confirm). Each first job got one new active skill, so that every first job has a heavy skill and at least two skills with a payoff. Numbers are at skill level 1, with the value at the top level in brackets.

| Skill | Job | Levels | Needs | Cost | What it does | Payoff |
| --- | --- | --- | --- | --- | --- | --- |
| Crushing Blow | Warrior | 5 | Charge 2 | 5 AP, cooldown 3 | A slow, heavy melee strike on one enemy: 180% of weapon damage (220%). | Half again as much damage to a Weak or Exposed enemy. |
| Judgment | Acolyte | 5 | Smite 2 | 5 AP, 8 mana, cooldown 3 | Holy damage on one enemy up to 3 hexes away: 14 (30) plus half of SPI. Needs no devotion. | Half again as much damage to a Weak or Slowed enemy. |
| Frostbite | Mage | 3 | Frost Nova 1 | 2 AP, 3 mana, cooldown 2 | No damage: one enemy up to 4 hexes away is Slowed for 2 turns (4) and moves 1 hex less. | While the Mage is Blessed or Inspired, the enemy is also Rooted for 1 turn. |
| Eviscerate | Thief | 5 | Backstab 3 | 5 AP, cooldown 3 | A slow, deep melee cut on one enemy: 240% of weapon damage (300%). | Half again as much damage to a Bleeding or Poisoned enemy. The wound is used up. |

The Warrior, the Acolyte and the Thief had no heavy skill and got one. The Mage already had Spark Line (5 AP) and got a cheap setup of its own instead: Frostbite then Frost Nova fits in one turn of 6 action points. The Knight got no new skill: Cleave carries Swipe's payoff (half again as much damage to a Marked enemy, and the mark is used up).

Ten existing skills gained a payoff and kept everything else: Swipe, Charge, Provoke, Cleave, Heal, Smite, Frost Nova, Spark Line, Backstab and Poison Blade. Firebolt, Blessing, Hide and First Aid have none.

## Equipment

Gear is looted or crafted by companions, and can be upgraded with dungeon materials. Gear should change how you play, not only raise numbers (pillar 3). [GAP] Equipment slots and item rarity aren't defined.

[DECIDED D11] Starting point for slots and rarity, all defined in data so slots and rarity levels can be added, removed or renamed:

- **Slots:** main hand, off hand, head, body, hands, legs, feet, neck, 2 rings. Some items cover several slots (a robe covers body and legs; a two-handed weapon takes main hand and off hand).
- **Rarity:** common (white), uncommon (green), rare (blue), epic (purple), legendary (orange).

[GAP] Weapon and shield slots (main hand, off hand, two-handed) are now included (main hand, off hand, two-handed weapons use both). Weapon type sets a character's basic actions (6.8). [GAP] What rarity changes: number of material bonuses, special effects, upgrade potential? How rarity relates to crafting quality (6.3).

[DECIDED D12] Rarity sets the number of **affixes**, each adding one effect to the item. Common (white) items have no affix, only the item's own effect (damage for weapons, armour for armour pieces, and so on). Crafting an item of a higher rarity needs materials of the matching higher rarity.

[GAP] Affixes per tier: 0, 1, 2, 3, 4 from common to legendary (D19). For crafted items, does the crafter choose affixes through the materials used (6.3), or are they rolled? Are loot affixes random?
