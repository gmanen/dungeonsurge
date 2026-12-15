# 6.2 Party and companions

*The original described this twice (8.1.0.6 to 8.1.0.7 and 8.2). Merged here.*

- **Roster:** the main character plus every recruited companion. The roster shares an inventory and treasury while in town.
- **Party size:** up to four on a run (main character plus three companions). The others stay in town, work their crafting orders and run their shops.
- **Recruiting:** three companions from the onboarding run; afterwards, lone adventurers are met randomly and relatively rarely in the dungeon, often after significant encounters or quests.
- **Companion jobs:** each companion has a crafting job and a dungeoneering job. Dungeoneering jobs are companion versions of the player's second jobs (Knight, Priest and so on) with their own skills. Companions do not use the player's job trees (D22). They gain XP and crafting XP.
- **Control in combat:** the player controls only their own character. Companions are support characters played by the AI (D21), as the original intended. The first sandbox let the player control all four, which the first playtest ruled out.

[CONFLICT] "Locked into their initial job" versus "can be transitioned into an advanced job". Reading: the branch is locked, progression along it is not. [GAP] Is there a roster size limit? Companions don't die permanently (D2); can they leave or be dismissed?

## Companions in combat: Guillaume's direction

Direction given by Guillaume after the first playtest of the sandbox (15 Dec 2026): D21 and D22. The design that follows from it is in the next section.

- **One character to play.** The player is the dungeon explorer, the specialist in combat and tactics, and plays only that character. Managing several characters is tedious.
- **Companions support the player.** The AI plays them. Support is not only healing and shielding: companions can deal damage, but their skills are built to synergize with the player's.
- **Companions have their own jobs.** A crafting job and a dungeoneering job, the second being a companion version of the player's second jobs. A support role also makes them easier to balance.
- **The AI has to be good.** A companion must never feel useless or in the player's way.
- **Balance changes.** Encounters are built for one player character plus companions, not for four characters the player builds and controls.

Guillaume's examples of companion skills:

| Companion | Skill | When | What it does |
| --- | --- | --- | --- |
| Melee | Exploit Weakness | An enemy has the Weak debuff, which the player can apply | Attacks it for heavy damage. The player sets up the combo and the companion finishes it. |
| Melee | Guard | The player is targeted by an attack and their own shield block is not available | Rushes to the player, becomes the target and uses its own shield block. |
| Ranged | Suppressing Fire | A ranged enemy has the player in range | Lowers that enemy's hit chance or damage. |
| Ranged | Leave Him Alone | The player is not a melee class and an enemy engages them in melee | Fires a knockback shot at that enemy. |

## Companion design

Agreed in its outline by Guillaume on 15 Dec 2026 (D23 to D27). The numbers, the job list and the skills are starting points to tune by playtest.

**Rules, not orders.** A companion's active skills are rules: a trigger ("when an enemy is Weak") and an action ("strike it for heavy damage"). Both are shown to the player in full (D23). On its turn a companion applies the first rule of its loadout whose trigger holds; the order of the loadout is the order of priority. With no rule to apply it does the default: it stays near the player's character and attacks the enemy that character attacked last. The player gives no orders during a fight (D26).

**Three families of rules.**

- _Follow-up:_ the trigger is a state the player put on an enemy (Weak, Bleeding, Poisoned, Slowed, Rooted, Stunned, or the ground it stands on). The player opens, the companion finishes.
- _Protection:_ the trigger is a threat to the player's character (it is struck, an enemy stands next to it, an archer has it in reach, its HP is low).
- _Pressure:_ what the companion does unprompted, in a small way, so it is never idle.

A companion is deliberately weak when none of its triggers holds and strong when one does, so the player's choices decide how much the companions bring.

**Combo states.** The states companions react to are ordinary statuses and terrains in the data. Each player job has skills that apply some of them (Charge leaves its target Weak), and gear affixes can add more. Only the player's character opens: no companion skill, and no gear on a preset companion, creates a state that a follow-up waits for. The table of who opens what is under "Combo states: who opens, who follows" below.

**Companion jobs.** One job per companion, outside the player's job tree, each the companion version of a second job (D22). Each has a small skill tree of six skills; the player spends the companion's points in town, one per level as for any character (D24). The four jobs of the sandbox (the names are placeholders):

| Companion job | Version of | Part in the party | Follows up on | Protects the leader by |
| --- | --- | --- | --- | --- |
| Shieldbearer | Knight | Melee protector | Weak; Slowed, Rooted, Stunned | Guard (takes the strike), Challenge (pulls an enemy off the leader), Shield Wall |
| Marksman | Rogue | Ranged cover | Bleeding, Poisoned; Provoked, Slowed, Rooted, Stunned | Suppressing Fire (enemy archers), Leave Him Alone (knockback) |
| Chaplain | Priest | Healer and cleanser | Weak, Rooted, Stunned | Mend, Purify, Ward (and Succor for the other companions) |
| Evoker | Wizard | Ranged damage that reacts to states and ground | Burning, frozen and charged ground; Weak, Bleeding, Poisoned | Nothing: it is the damage companion |

The skills of each job are listed rule by rule under "The four jobs, rule by rule" below.

**Gear.** Companions wear gear in the same slots as the player's character, and they craft it (D27).

**What the player decides.** Before the fight: which companions come, their skill points, the order of their rules (the loadout) and their gear. During the fight: only their own character's actions, which set the triggers off.

**Losing.** The fight is lost when the player's character goes down (D25). Companions that go down are out of the fight.

**Balance targets (proposal).** The player's character does about half of the party's work. An encounter is tuned for one player character and three companions.

### The four jobs, rule by rule

Each rule is an active skill with a trigger. The "When" column is the trigger, and the skill's description in the game says the same in one sentence starting with "When". Numbers are at skill level 1, with the value at the skill's top level in brackets. "Needs" is the prerequisite in the tree. A rule goes on cooldown after use (cd 2: every other turn at best). The Shieldbearer and the Marksman pay nothing for their rules; the Chaplain and the Evoker pay mana.

**Shieldbearer** (version of the Knight; gains CON, then STR, then CON and DEX). Stands next to the leader, takes what is aimed at them and hits hard what the leader weakened.

| Skill | Kind, levels | Needs | When | What it does |
| --- | --- | --- | --- | --- |
| Guard | Reaction, 1 | | An enemy strikes at the leader and the leader has no block ready | From up to 2 hexes away, rushes to the leader's side and takes the strike instead, behind its own shield block if it carries a shield. Once per round. |
| Exploit Weakness | Rule, 5 | | An enemy is Weak | Melee strike at 160% of weapon damage (220%). cd 2. |
| Bulwark | Passive, 5 | | Always | +8 max HP (+24). |
| Shield Wall | Passive, 5 | Guard 1 | Always | Allies next to the Shieldbearer take 10% less damage from weapon strikes (20%). |
| Challenge | Rule, 1 | Bulwark 2 | An enemy stands next to the leader | From up to 3 hexes away: the enemy is Challenged for a turn and can attack nobody but the Shieldbearer. cd 3. |
| Shield Bash | Rule, 5 | Exploit Weakness 2 | An enemy is Slowed, Rooted or Stunned | Melee strike at 120% (160%); a hit shoves the enemy back a hex. cd 2. |

**Marksman** (version of the Rogue; gains DEX, then AGI, then AGI and CON). Every rule is a bow shot up to 5 hexes away. Keeps enemies off a leader who fights at range and shoots what the leader wounded or pinned.

| Skill | Kind, levels | Needs | When | What it does |
| --- | --- | --- | --- | --- |
| Suppressing Fire | Rule, 5 | | An enemy that attacks from range (reach 3 or more) has the leader in its reach | Shoots it at 50% of weapon damage (70%). Hit or miss, it is Suppressed for 2 turns: 20% less likely to hit (40%). cd 2. |
| Leave Him Alone | Rule, 3 | Suppressing Fire 1 | The leader fights at range and an enemy stands next to them | Shoots that enemy at 80% (100%); a hit knocks it back a hex (2 hexes). cd 2. |
| Wounded Prey | Rule, 5 | | An enemy is Bleeding or Poisoned | Shoots it at 150% (210%). cd 2. |
| Sitting Duck | Rule, 5 | Wounded Prey 2 | An enemy is Provoked, Slowed, Rooted or Stunned | Shoots it at 140% (180%). cd 2. |
| Crossfire | Passive, 3 | | Always | Shots deal 10% more from an enemy's flank and 20% more from behind (20% and 30%). |
| Finishing Shot | Rule, 3 | Crossfire 1 | An enemy has less than 30% of its HP left | Shoots it at 140% (180%). cd 2. Its pressure rule: no opening needed. |

**Chaplain** (version of the Priest; gains SPI, then CON, then SPI and INT). Keeps the leader standing first, the other companions second, and punishes the enemies the leader weakened when everyone is well.

| Skill | Kind, levels | Needs | When | What it does |
| --- | --- | --- | --- | --- |
| Mend | Rule, 5 | | The leader has less than half of their HP left | From up to 4 hexes away: heals them for 12 (28) plus half of SPI. 5 mana, cd 2. |
| Succor | Rule, 4 | Mend 2 | An ally has less than 40% of their HP left | From up to 3 hexes away: heals them for 8 (17) plus half of SPI. 4 mana, cd 2. |
| Purify | Rule, 3 | | The leader is Poisoned, Bleeding, Slowed, Rooted, Stunned or Weak | From up to 4 hexes away: lifts those ailments and heals 4 (8). 3 mana, cd 2. |
| Ward | Rule, 3 | Purify 1 | The leader has less than three quarters of their HP left | From up to 4 hexes away: the leader is Warded for 2 turns and takes 15% less damage (25%). 4 mana, cd 4. |
| Rebuke | Rule, 3 | | An enemy stands next to the leader | From up to 3 hexes away: 4 magic damage (8). 2 mana, cd 2. Its pressure rule. |
| Condemn | Rule, 5 | Rebuke 2 | An enemy is Weak, Rooted or Stunned | From up to 3 hexes away: 8 magic damage (20) plus half of SPI. 5 mana, cd 2. |

**Evoker** (version of the Wizard; gains INT, then CON, then INT and SPI). Every rule is a spell up to 4 hexes away. Does little alone; turns the ground and the ailments the leader leaves into heavy damage.

| Skill | Kind, levels | Needs | When | What it does |
| --- | --- | --- | --- | --- |
| Arcane Bolt | Rule, 3 | | An enemy is the one the leader attacked last | 5 magic damage (9). 2 mana, cd 2. Its pressure rule. |
| Resonance | Passive, 3 | | Always | Its spells deal 10% more (30%) to anyone standing on burning, frozen or charged ground. |
| Fan the Flames | Rule, 5 | Resonance 1 | An enemy stands on burning ground | 8 magic damage (20) plus half of INT. 5 mana, cd 2. |
| Shatter | Rule, 5 | Resonance 1 | An enemy stands on frozen ground | 6 magic damage (14) plus half of INT to it and to the enemies next to it. 6 mana, cd 3. |
| Overload | Rule, 4 | Fan the Flames 2 | An enemy stands on charged ground | 12 magic damage (24) plus half of INT. 7 mana, cd 3. |
| Aggravate | Rule, 5 | Arcane Bolt 2 | An enemy is Weak, Bleeding or Poisoned | 6 magic damage (16) plus half of INT. 4 mana, cd 2. |

Three statuses were added for these rules, all built from status rules that existed: **Suppressed** (hits less often), **Challenged** (can only attack the companion that challenged it) and **Warded** (takes less damage).

### Combo states: who opens, who follows

| State | The player opens it with | Companions follow with |
| --- | --- | --- |
| Weak | Charge (Warrior), Smite (Acolyte), a Sapping weapon | Exploit Weakness, Condemn, Aggravate |
| Provoked | Provoke (Warrior) | Sitting Duck |
| Slowed | Smite (Acolyte), Frost Nova (Mage), a Chilling weapon | Shield Bash, Sitting Duck |
| Bleeding | Backstab (Thief), a Barbed weapon | Wounded Prey, Aggravate |
| Poisoned | Poison Blade (Thief), a Venomous weapon | Wounded Prey, Aggravate |
| Rooted | A Snaring weapon | Shield Bash, Sitting Duck, Condemn |
| Stunned | Charged ground: Spark Line (Mage), a Storm-charged weapon | Shield Bash, Sitting Duck, Condemn |
| Burning ground | Firebolt (Mage), a Smouldering weapon | Fan the Flames, Resonance |
| Frozen ground | Frost Nova (Mage), a Frostbound weapon | Shatter, Resonance |
| Charged ground | Spark Line (Mage), a Storm-charged weapon | Overload, Resonance |

Every first job opens at least two states, and what it opens is followed by at least two companion jobs: Warrior (Weak, Provoked), Acolyte (Weak, Slowed), Mage (Slowed, burning, frozen and charged ground), Thief (Bleeding, Poisoned). The Knight, the only second job with skills so far, has no opener of its own and uses the Warrior's, which carry over (D7).

Two player skills changed to make this true: **Smite** now also leaves its target Weak and Slowed for 2 turns (the Acolyte had no state on enemies), and a **Backstab** that hits leaves its target Bleeding for 2 turns (the Thief had only Poison Blade). One affix was added: **Sapping** (main hand, 30% on hit: Weak for 2 turns).

### Preset companions and parties

Two presets per job: a recruit at level 12 and a veteran at level 20, each with all its points spent and its rules in priority order.

| Preset | Level | Rules, in priority order | Always on |
| --- | --- | --- | --- |
| Dorn, Shieldbearer recruit | 12 | Challenge, Exploit Weakness, Shield Bash | Guard, Bulwark, Shield Wall |
| Hale, Shieldbearer veteran | 20 | Exploit Weakness, Shield Bash, Challenge | Guard, Bulwark, Shield Wall |
| Finch, Marksman recruit | 12 | Leave Him Alone, Suppressing Fire, Wounded Prey, Sitting Duck | Crossfire |
| Rhosyn, Marksman veteran | 20 | Leave Him Alone, Suppressing Fire, Wounded Prey, Sitting Duck, Finishing Shot | Crossfire |
| Odo, Chaplain recruit | 12 | Mend, Purify, Succor, Condemn, Rebuke | |
| Maren, Chaplain veteran | 20 | Mend, Purify, Ward, Succor, Condemn | |
| Quill, Evoker recruit | 12 | Fan the Flames, Shatter, Aggravate, Arcane Bolt | Resonance |
| Thessaly, Evoker veteran | 20 | Overload, Fan the Flames, Shatter, Aggravate, Arcane Bolt | Resonance |

Nine preset parties, each one leader and three companions of the leader's level:

| Party | Leader | Companions | Tactic |
| --- | --- | --- | --- |
| Starter party | Brakk, Warrior (12) | Shieldbearer, Marksman, Chaplain | Charge leaves an enemy Weak, Provoke pins the pack: the companions hit the Weak and the Provoked. |
| Shield wall | Brother Tomas, Acolyte (12) | Shieldbearer, Chaplain, Evoker | A Sapping mace and Smite leave enemies Weak for all three. |
| Ranged line | Wren, Thief archer (12) | Shieldbearer, Marksman, Evoker | Poison and slow from range; the Marksman knocks back whoever reaches her. |
| Glass cannons | Rurik, Warrior (12) | Marksman, Chaplain, Evoker | Weak and Bleeding from a greatsword; no Shieldbearer, the Chaplain keeps him up. |
| Frozen ground | Isolde, Mage (12) | Shieldbearer, Marksman, Evoker | Frozen and burning ground for the Evoker, Slowed enemies for the other two. |
| Knights' vanguard | Ser Aldric, Knight (20) | Shieldbearer, Marksman, Chaplain | Charge and Provoke from the middle of the line. |
| Veteran strike team | Veska, Master-at-Arms (20) | Marksman, Chaplain, Evoker | Poison, Weak and Provoked from three hexes away. |
| Storm front | Magister Corvin, Wizard (20) | Shieldbearer, Marksman, Evoker | All three kinds of ground, and the Stunned that charged ground leaves. |
| Knives in the dark | Shade, Assassin (20) | Shieldbearer, Marksman, Evoker | Challenge turns enemies away so the leader can get behind them; every stab bleeds and poisons. |

### In the sandbox

The companions pass replaces the party of four player-controlled characters: the setup screen picks one character and up to three companions, the companions' trees and gear are edited like the character's, companions play themselves by their rules, and the encounters are rebalanced for it.

## Choices to confirm

Made while writing the data for the companions pass (D22 to D27). None of them is a decision yet: each is a starting point for Guillaume to keep, change or drop.

**Jobs and trees**

1. Six skills per companion job, with levels enough to absorb the 20 points of a veteran (22 to 25 levels per tree), so a level 20 companion owns most of its tree and the choice is where the first points go.
2. Stat gains per points spent: Shieldbearer CON / STR / CON+DEX, Marksman DEX / AGI / AGI+CON, Chaplain SPI / CON / SPI+INT, Evoker INT / CON / INT+SPI.
3. The Shieldbearer and the Marksman pay nothing for their rules (cooldowns only); the Chaplain and the Evoker pay mana.
4. Every rule has a cooldown of 2 turns or more, so a companion uses a given rule every other turn at best, and fills the turns between with another rule or a plain attack.
5. The Evoker has no protection rule: it is the damage companion. The Chaplain has a single follow-up (Condemn): it is the protection companion.
6. The job names (Shieldbearer, Marksman, Chaplain, Evoker) and the companions' first names (Dorn, Hale, Finch, Rhosyn, Odo, Maren, Quill, Thessaly) are placeholders.

**Guillaume's four skills, as written in the data**

7. Guard is unchanged from the foundation: a reaction, once per round, from up to 2 hexes.
8. Suppressing Fire gives a hit penalty (not a damage penalty), applies it whether the shot hits or misses, and counts as "ranged" any enemy whose attack reaches 3 hexes or more.
9. Leave Him Alone reads "the player is not a melee class" as "the leader's weapon reaches 3 hexes or more" (`rules.companions.rangedReach`). A mage with a staff counts as melee, and a Warrior with a Long spear counts as ranged.
10. Its knockback pushes the enemy away from the Marksman, not away from the leader: the engine pushes away from the one who strikes.

**New rules and statuses**

11. Three new statuses: Suppressed, Challenged, Warded.
12. Challenged is a second taunt, separate from Provoked, so that a Shieldbearer's Challenge does not set off the Marksman's Sitting Duck: only the player opens combos.
13. That principle holds everywhere: no companion skill and no gear on a preset companion creates a state that a follow-up waits for. A test enforces it.
14. Provoked counts as a combo state (Sitting Duck), which gives the Warrior a second opener without changing its skills.
15. Shatter needs frozen ground under the enemy and leaves the ground as it is. Overload needs charged ground under the enemy: that is an enemy standing where a Spark Line just passed (or hit by a Storm-charged weapon), since stepping onto charged ground uses it up and leaves the enemy Stunned instead, which the other three jobs follow.
16. Purify lifts six ailments at once and only from the leader; the other companions get Succor (heal) but no cleanse.
17. The HP thresholds: Mend under 50%, Succor under 40%, Ward under 75%, Finishing Shot under 30%. They do not grow with the skill's level.
18. The pressure rules need no opener: Finishing Shot (an enemy under 30% HP), Rebuke (an enemy next to the leader), Arcane Bolt (the enemy the leader attacked last). They are kept weak or late in the loadout.

**Openers on the player's side**

19. Smite leaves its target Weak and Slowed for 2 turns. Both of the Acolyte's openers sit on one skill that needs devotion, so an Acolyte opens less often than the other first jobs.
20. A Backstab that hits leaves its target Bleeding for 2 turns (1 HP a turn, 3 at level 5), from any side.
21. The Knight has no opener of its own and relies on the Warrior's Charge and Provoke. Cleave is unchanged.
22. Rooted has no skill that opens it, only the Snaring affix; Stunned comes only from charged ground.
23. New affix Sapping (main hand, 30% on hit: Weak for 2 turns). Brother Tomas's mace carries it (now a rare mace, Crushing and Sapping), so the Acolyte has an opener that does not wait for devotion.

**Presets and parties**

24. Loadout order of each preset (table above): protection rules come before follow-ups and pressure rules come last, except for the veteran Shieldbearer, who strikes first and challenges last.
25. Companion gear is plainer than the player's: common and uncommon pieces, at most one affix each, and never an on-hit affix. This is to keep the leader near half of the party's work; veteran gear was trimmed after a first simulation in which the veteran Marksman dealt nearly as much damage as her leader.
26. Nine parties, five at level 12 and four at level 20, every leader different. Three ids are new: `frozen-ground`, `storm-front`, `knives-in-the-dark`.
27. Every companion in a party has a different job. Nothing in the rules forbids two companions of the same job.

**Known rough edges**

28. Provoked and Stunned last one turn, so whether a companion still finds the state on its turn depends on the turn order. Longer states, or companions acting right after the leader, would make these combos reliable.
29. A challenged enemy that attacks someone else is refused with the Provoke sentence ("is provoked and can only attack..."): the engine has one message for both taunts.
