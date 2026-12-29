# 6.2 Party and companions

_The original described this twice (8.1.0.6 to 8.1.0.7 and 8.2). Merged here._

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

| Companion | Skill            | When                                                                            | What it does                                                                             |
| --------- | ---------------- | ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Melee     | Exploit Weakness | An enemy has the Weak debuff, which the player can apply                        | Attacks it for heavy damage. The player sets up the combo and the companion finishes it. |
| Melee     | Guard            | The player is targeted by an attack and their own shield block is not available | Rushes to the player, becomes the target and uses its own shield block.                  |
| Ranged    | Suppressing Fire | A ranged enemy has the player in range                                          | Lowers that enemy's hit chance or damage.                                                |
| Ranged    | Leave Him Alone  | The player is not a melee class and an enemy engages them in melee              | Fires a knockback shot at that enemy.                                                    |

## Companion design

Agreed in its outline by Guillaume on 15 Dec 2026 (D22 to D27), and carried over to fully action combat (6.8, D36). The numbers, the job list and the skills are starting points to tune by playtest.

**They play their own part.** Most of the time a companion does what its role says: holds enemies nobody holds, covers whoever is in trouble, heals, prepares a great spell. It weighs the situation a few times a second and says aloud what it takes on (6.8). The player gives no orders during a fight (D26).

**A skill says when it is used (D23).** Every active skill of a companion carries one condition, shown to the player in its description:

| Used                                                             | Skills                                                                                                           |
| ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| When the player lays a certain status (an answer)                | Exploit Weakness, Shield Bash, Wounded Prey, Sitting Duck, Condemn, Fan the Flames, Shatter, Overload, Aggravate |
| Now and then, to set up one of the player's payoffs (an opening) | Sunder, Gash, Mark Target, Crippling Shot, Chill, Bind                                                           |
| When an ally is hurt or ailing                                   | Mend, Succor, Purify                                                                                             |
| For an ally who is fighting                                      | Ward, Benediction, Exhort                                                                                        |
| When a big blow is coming                                        | Shield Wall                                                                                                      |
| When enemies stand together, and there is time                   | Cinderfall                                                                                                       |
| When an enemy crowds an ally                                     | Challenge, Leave Him Alone                                                                                       |
| In the course of the fight                                       | Suppressing Fire, Finishing Shot, Rebuke, Arcane Bolt                                                            |

A companion fights with every skill it has learned (D30): the limit of 5 is for the player's character only. The player spends its points, one per level, in a small tree (D24), and it wears gear in the same slots as the player's character, which companions craft (D27).

**What the player decides.** Before the fight: which companions come, their skill points and gear, and their own loadout, which also decides which openings the companions can make. During the fight: only their own character's actions.

**Losing.** The fight is lost when the player's character goes down (D25). Companions that go down are out of the fight.

**A list of companions (Guillaume's leaning, 23 Dec 2026).** Companions are not generated: they come from a predefined list (`companions.json`), so that each has a coherent look, personality and voice, and something special. No line names another character, except between companions who are related (`bonds`). Still to come: meeting one at random in the dungeon, and what is special about each.

### The four jobs

**Shieldbearer** (version of the Knight; gains CON, then STR, then CON and DEX). Holds a front alone and shelters the party from big blows.

| Skill             | Levels | Needs              | What it does                                                                               |
| ----------------- | ------ | ------------------ | ------------------------------------------------------------------------------------------ |
| Guard (passive)   | 1      |                    | Allies up to 2 hexes away take 10% less damage.                                            |
| Exploit Weakness  | 5      |                    | When you leave an enemy Weak, rushes in and strikes it hard.                               |
| Bulwark (passive) | 5      |                    | More health: 8, and 4 more per level.                                                      |
| Shield Wall       | 5      | Guard 1            | When a big blow is coming, raises the shield: whoever stands behind it is nearly unharmed. |
| Challenge         | 1      | Bulwark 2          | When an enemy crowds an ally, draws it away for 5 seconds.                                 |
| Shield Bash       | 5      | Exploit Weakness 2 | When you Slow, Root or Stun an enemy, knocks it down and back.                             |
| Sunder            | 3      | Guard 1            | Now and then cracks an enemy's armor when you have a skill for it: it is Exposed.          |
| Gash              | 3      | Exploit Weakness 1 | Now and then opens a wound when you have a skill for it: the enemy Bleeds.                 |

**Marksman** (version of the Rogue; gains DEX, then AGI, then AGI and CON). Covers whoever is in trouble and finishes the wounded, from a distance.

| Skill               | Levels | Needs              | What it does                                                                 |
| ------------------- | ------ | ------------------ | ---------------------------------------------------------------------------- |
| Suppressing Fire    | 5      |                    | Pins an enemy down now and then: it deals less damage for a while.           |
| Leave Him Alone     | 3      | Suppressing Fire 1 | When an enemy crowds an ally, shoots it back.                                |
| Wounded Prey        | 5      |                    | When you make an enemy Bleed or poison it, shoots it hard.                   |
| Sitting Duck        | 5      | Wounded Prey 2     | When you Provoke, Slow, Root or Stun an enemy, shoots it hard.               |
| Crossfire (passive) | 3      |                    | More damage on an enemy's flank (10%) or back (20%), 5% more per level.      |
| Finishing Shot      | 3      | Crossfire 1        | Finishes an enemy that has less than 30% of its health left.                 |
| Mark Target         | 1      |                    | Now and then points an enemy out when you have a skill for it: it is Marked. |
| Crippling Shot      | 2      | Suppressing Fire 1 | Now and then leaves an enemy Weak when you have a skill for it.              |

**Chaplain** (version of the Priest; gains SPI, then CON, then SPI and INT). Stays close to whoever is hurt.

| Skill       | Levels | Needs         | What it does                                                                            |
| ----------- | ------ | ------------- | --------------------------------------------------------------------------------------- |
| Mend        | 5      |               | Heals an ally who has less than 70% of their health.                                    |
| Succor      | 4      | Mend 2        | A quick heal for an ally in real danger, below 40% of their health.                     |
| Purify      | 3      |               | Takes poison, bleeding and everything that holds an ally back away, and heals a little. |
| Ward        | 3      | Purify 1      | Wards an ally in the thick of the fight: they take less damage.                         |
| Rebuke      | 3      |               | Strikes with light from a distance.                                                     |
| Condemn     | 5      | Rebuke 2      | When you leave an enemy Weak, Rooted or Stunned, strikes it with light.                 |
| Benediction | 3      |               | Blesses an ally who is fighting: they deal more damage.                                 |
| Exhort      | 2      | Benediction 1 | Spurs an ally who is fighting on: their skills come back faster.                        |

**Evoker** (version of the Wizard; gains INT, then CON, then INT and SPI). Prepares a huge, slow spell and makes the player's ailments worse.

| Skill               | Levels | Needs            | What it does                                                                                      |
| ------------------- | ------ | ---------------- | ------------------------------------------------------------------------------------------------- |
| Arcane Bolt         | 3      |                  | Strikes with a bolt from a distance.                                                              |
| Cinderfall          | 1      |                  | Now and then attempts a huge, slow spell when enemies stand together. It needs time to finish it. |
| Resonance (passive) | 3      |                  | More damage to enemies on burning, frozen or charged ground: 10%, and 10% more per level.         |
| Fan the Flames      | 5      | Resonance 1      | When you set an enemy burning, makes the fire flare up.                                           |
| Shatter             | 5      | Resonance 1      | When you Slow an enemy with cold, breaks the ice around it.                                       |
| Overload            | 4      | Fan the Flames 2 | When you Stun an enemy, sends lightning through it.                                               |
| Aggravate           | 5      | Arcane Bolt 2    | When you leave an enemy Weak, Bleeding or Poisoned, makes it worse.                               |
| Chill               | 2      | Arcane Bolt 1    | Now and then Slows an enemy when you have a skill for it.                                         |
| Bind                | 1      | Chill 1          | Now and then holds an enemy in place when you have a skill for it.                                |

### Combos: setups in both directions (D28)

A **setup** is a status laid on an enemy. A **payoff** is a bonus written on a skill of the player's, for a target that carries the right status: more damage, a further effect, or the skill ready again at once. Who laid the status does not matter: a companion, an earlier skill of the player's own, a weapon affix.

Combos are mostly started by the player and only sometimes by a companion, never a constant loop of prompts (D35): one companion at a time answers, at most every 7 s, and openings come at most every 20 s, only for a payoff the player has equipped.

| Player's payoff | Job        | On an enemy that is       | What it gives                                                             | Companions can set it up with |
| --------------- | ---------- | ------------------------- | ------------------------------------------------------------------------- | ----------------------------- |
| Shoulder Barge  | Adventurer | Slowed, Exposed or Marked | 60% more damage to a Slowed, Exposed or Marked enemy.                     | Sunder, Mark Target, Chill    |
| Stone Throw     | Adventurer | Weak or Marked            | 60% more damage to a Weak or Marked enemy.                                | Crippling Shot, Mark Target   |
| Swipe           | Warrior    | Marked                    | 50% more damage to a Marked enemy, which uses the mark up.                | Mark Target                   |
| Charge          | Warrior    | Slowed or Rooted          | Ready again at once when it catches a Slowed or Rooted enemy.             | Chill, Bind                   |
| Crushing Blow   | Warrior    | Weak or Exposed           | 70% more damage to a Weak or Exposed enemy.                               | Sunder, Crippling Shot        |
| Cleave          | Knight     | Marked                    | 50% more damage to a Marked enemy, which uses the mark up.                | Mark Target                   |
| Smite           | Acolyte    | Marked or Exposed         | 60% more damage to a Marked or Exposed enemy.                             | Sunder, Mark Target           |
| Judgment        | Acolyte    | Weak or Slowed            | 70% more damage to a Weak or Slowed enemy.                                | Crippling Shot, Chill         |
| Frost Nova      | Mage       | Slowed or Rooted          | A Slowed or Rooted enemy is Stunned.                                      | Chill, Bind                   |
| Spark Line      | Mage       | Marked or Exposed         | 60% more damage to a Marked or Exposed enemy.                             | Sunder, Mark Target           |
| Backstab        | Thief      | Marked or Slowed          | Ready again at once on a Marked or Slowed enemy.                          | Mark Target, Chill            |
| Eviscerate      | Thief      | Bleeding or Poisoned      | 80% more damage to a Bleeding or Poisoned enemy, which uses the wound up. | Gash                          |

The player's own statuses, and who answers them:

| Status   | The player lays it with                 | Companions answer with                       |
| -------- | --------------------------------------- | -------------------------------------------- |
| Weak     | Sand in the Eyes, Charge, Smite         | Exploit Weakness, Condemn, Aggravate         |
| Slowed   | Leg Sweep, Smite, Frost Nova, Frostbite | Shield Bash, Sitting Duck, Shatter           |
| Rooted   | Frostbite                               | Shield Bash, Sitting Duck, Condemn           |
| Stunned  | Frost Nova, Spark Line                  | Shield Bash, Sitting Duck, Condemn, Overload |
| Bleeding | Backstab                                | Wounded Prey, Aggravate                      |
| Poisoned | Poison Blade                            | Wounded Prey, Aggravate                      |
| Provoked | Provoke                                 | Sitting Duck                                 |
| Burning  | Fire Flask, Firebolt                    | Fan the Flames                               |

Weapon affixes lay statuses too (Barbed, Venomous, Chilling, Sapping, Snaring and so on), so gear can open a combo as well. Every companion job answers something and, except the Chaplain, opens something; the Chaplain blesses, wards and spurs on instead.

### Companions and preset parties

Two companions per job so far: one at level 12 and one at level 20, each with all its points spent.

| Job          | Level 12 | Level 20 |
| ------------ | -------- | -------- |
| Shieldbearer | Dorn     | Hale     |
| Marksman     | Finch    | Rhosyn   |
| Chaplain     | Odo      | Maren    |
| Evoker       | Quill    | Thessaly |

Everybody in the cast is a man or a woman, and texts say "he" or "she" accordingly. A new character is made as one of the two from the start: model, texts and voice.

|     | Companions                     | Preset leaders                                                                 |
| --- | ------------------------------ | ------------------------------------------------------------------------------ |
| She | Maren, Quill, Rhosyn, Thessaly | Dame Ysolt, Ilse, Isolde, Mother Anselma, Pim, Shade, Sister Elin, Veska, Wren |
| He  | Dorn, Finch, Hale, Odo         | Brakk, Brother Tomas, Magister Corvin, Orwen, Rurik, Ser Aldric                |

Nine preset parties, each one leader and three companions of the leader's level. Every party has combos in both directions: "Opens" is what the leader sets up for the companions, "Is set up by" is what the companions lay for the leader's payoffs.

| Party               | Leader                       | Companions                       | Opens                                                                                             | Is set up by                                                                                                       |
| ------------------- | ---------------------------- | -------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Starter party       | Brakk, Warrior (12)          | Shieldbearer, Marksman, Chaplain | Charge leaves an enemy Weak, Provoke pins the pack: the companions hit the Weak and the Provoked. | Sunder and Crippling Shot for Crushing Blow, Mark Target for Swipe. The Chaplain blesses and spurs the leader on.  |
| Shield wall         | Brother Tomas, Acolyte (12)  | Shieldbearer, Chaplain, Evoker   | A Sapping mace and Smite leave enemies Weak for all three.                                        | Sunder for Smite, Chill for Judgment. The Chaplain blesses and spurs the leader on.                                |
| Ranged line         | Wren, Thief archer (12)      | Shieldbearer, Marksman, Evoker   | Poison and slow from range; the Marksman knocks back whoever reaches her.                         | Mark Target and Chill for Backstab, for what reaches her. The Shieldbearer has no setup she can use.               |
| Glass cannons       | Rurik, Warrior (12)          | Marksman, Chaplain, Evoker       | Weak and Bleeding from a sword without a shield; no Shieldbearer, the Chaplain keeps him up.      | Mark Target for Swipe, Crippling Shot for Crushing Blow, Chill and Bind for Charge.                                |
| Frozen ground       | Isolde, Mage (12)            | Shieldbearer, Marksman, Evoker   | Frozen and burning ground for the Evoker, Slowed enemies for the other two.                       | Chill and Bind for Frost Nova, Sunder and Mark Target for Spark Line.                                              |
| Knights' vanguard   | Ser Aldric, Knight (20)      | Shieldbearer, Marksman, Chaplain | Charge and Provoke from the middle of the line.                                                   | Sunder and Crippling Shot for Crushing Blow, Mark Target for Cleave. The Chaplain blesses and spurs the leader on. |
| Veteran strike team | Veska, Master-at-Arms (20)   | Marksman, Chaplain, Evoker       | Poison, Weak and Provoked from a spear's length.                                                  | Mark Target for Swipe, Chill and Bind for Charge. The Chaplain blesses and spurs the leader on.                    |
| Storm front         | Magister Corvin, Wizard (20) | Shieldbearer, Marksman, Evoker   | All three kinds of ground, and the Stunned that charged ground leaves.                            | Sunder and Mark Target for Spark Line, Chill and Bind for Frost Nova.                                              |
| Knives in the dark  | Shade, Assassin (20)         | Shieldbearer, Marksman, Evoker   | Challenge turns enemies away so the leader can get behind them; every stab bleeds and poisons.    | Gash for Eviscerate, Mark Target and Chill for Backstab.                                                           |
