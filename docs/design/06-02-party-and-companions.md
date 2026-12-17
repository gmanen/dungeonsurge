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

**Rules, not orders.** A companion's active skills are rules: a trigger ("when an enemy is Weak") and an action ("strike it for heavy damage"). Both are shown to the player in full (D23). A companion fights with every rule it has learned, in the order the player gave them: the limit of 5 skills is for the player's character only (D30). On its turn it applies the first rule of the list whose trigger holds and that it can pay for, then looks again, until its action points run out (D29, see 6.8). The order of the list is the order of priority. With no rule to apply it does the default: it stays near the player's character and attacks the enemy that character attacked last. The player gives no orders during a fight (D26).

**Four families of rules.**

- _Follow-up:_ the trigger is a state on an enemy (Weak, Bleeding, Poisoned, Slowed, Rooted, Stunned, or the ground it stands on). The player's skills put it there, or a setup rule that the player's loadout switched on. The player opens, the companion finishes.
- _Protection:_ the trigger is a threat to the player's character (it is struck, an enemy stands next to it, an archer has it in reach, its HP is low).
- _Pressure:_ what the companion does unprompted, in a small way, so it is never idle.
- _Setup:_ the trigger is the leader's loadout: one of its skills pays off on the status the rule gives (D28). The companion opens, the player finishes. See "Setups in both directions" below.

A companion is deliberately weak when none of its triggers holds and strong when one does, so the player's choices decide how much the companions bring.

**Combo states.** The states companions react to are ordinary statuses and terrains in the data. Each player job has skills that apply some of them (Charge leaves its target Weak), and gear affixes can add more. The player's loadout decides what opens: a companion skill may bring about a state that a follow-up waits for only when the leader has a skill that pays off on that state (D28), and no gear on a preset companion creates one. Before D28 the rule was stricter: only the player's character opened. The table of who opens what is under "Combo states: who opens, who follows" below.

**Companion jobs.** One job per companion, outside the player's job tree, each the companion version of a second job (D22). Each has a small skill tree of eight skills: six from the companions pass and two setup rules (D28). The player spends the companion's points in town, one per level as for any character (D24). The four jobs of the sandbox (the names are placeholders):

| Companion job | Version of | Part in the party | Follows up on | Sets the leader up with | Protects the leader by |
| --- | --- | --- | --- | --- | --- |
| Shieldbearer | Knight | Melee protector | Weak; Slowed, Rooted, Stunned | Exposed (Sunder), Bleeding (Gash) | Guard (takes the strike), Challenge (pulls an enemy off the leader), Shield Wall |
| Marksman | Rogue | Ranged cover | Bleeding, Poisoned; Provoked, Slowed, Rooted, Stunned | Marked (Mark Target), Weak (Crippling Shot) | Suppressing Fire (enemy archers), Leave Him Alone (knockback) |
| Chaplain | Priest | Healer and cleanser | Weak, Rooted, Stunned | Blessed (Benediction), Inspired (Exhort) | Mend, Purify, Ward (and Succor for the other companions) |
| Evoker | Wizard | Ranged damage that reacts to states and ground | Burning, frozen and charged ground; Weak, Bleeding, Poisoned | Slowed (Chill), Rooted (Bind) | Nothing: it is the damage companion |

The skills of each job are listed rule by rule under "The four jobs, rule by rule" below.

**Gear.** Companions wear gear in the same slots as the player's character, and they craft it (D27).

**What the player decides.** Before the fight: which companions come, their skill points, the order of their rules and their gear, and their own loadout, which also decides which setups the companions lay (D28). During the fight: only their own character's actions, which set the triggers off and cash the setups in.

**Losing.** The fight is lost when the player's character goes down (D25). Companions that go down are out of the fight.

**Balance targets (proposal).** The player's character does about half of the party's work. An encounter is tuned for one player character and three companions.

### The four jobs, rule by rule

Each rule is an active skill with a trigger. The "When" column is the trigger, and the skill's description in the game says the same in one sentence starting with "When". Numbers are at skill level 1, with the value at the skill's top level in brackets. "Needs" is the prerequisite in the tree. Every rule costs action points (AP, D29): a companion has 6 per turn like any character, and a plain attack costs 3. A rule goes on cooldown after use (cd 2: every other turn at best). The Shieldbearer and the Marksman pay no mana for their rules; the Chaplain and the Evoker do. A "Setup" is a rule that lays a status for the leader's payoffs (D28): it deals no damage and is used only for a leader whose loadout can exploit it.

**Shieldbearer** (version of the Knight; gains CON, then STR, then CON and DEX). Stands next to the leader, takes what is aimed at them and hits hard what the leader weakened.

| Skill | Kind, levels | Needs | When | What it does |
| --- | --- | --- | --- | --- |
| Guard | Reaction, 1 | | An enemy strikes at the leader and the leader has no block ready | From up to 2 hexes away, rushes to the leader's side and takes the strike instead, behind its own shield block if it carries a shield. Once per round. |
| Exploit Weakness | Rule, 5 | | An enemy is Weak | Melee strike at 160% of weapon damage (220%). 3 AP, cd 2. |
| Bulwark | Passive, 5 | | Always | +8 max HP (+24). |
| Shield Wall | Passive, 5 | Guard 1 | Always | Allies next to the Shieldbearer take 10% less damage from weapon strikes (20%). |
| Challenge | Rule, 1 | Bulwark 2 | An enemy stands next to the leader | From up to 3 hexes away: the enemy is Challenged for a turn and can attack nobody but the Shieldbearer. 2 AP, cd 3. |
| Shield Bash | Rule, 5 | Exploit Weakness 2 | An enemy is Slowed, Rooted or Stunned | Melee strike at 120% (160%); a hit shoves the enemy back a hex. 3 AP, cd 2. |
| Sunder | Setup, 3 | Guard 1 | The leader has a skill that pays off on an Exposed enemy, and an enemy in its reach is not Exposed | Melee, no damage: the enemy is Exposed for 3 turns and takes 10% more damage (20%). 2 AP, cd 3. |
| Gash | Setup, 3 | Exploit Weakness 1 | The leader has a skill that pays off on a Bleeding enemy, and an enemy in its reach is not Bleeding | Melee, no damage at once: the enemy is Bleeding for 3 turns and loses 2 HP at the start of each of its turns (4). 2 AP, cd 3. |

**Marksman** (version of the Rogue; gains DEX, then AGI, then AGI and CON). Every rule is a bow shot up to 5 hexes away. Keeps enemies off a leader who fights at range, shoots what the leader wounded or pinned, and points out the leader's target.

| Skill | Kind, levels | Needs | When | What it does |
| --- | --- | --- | --- | --- |
| Suppressing Fire | Rule, 5 | | An enemy that attacks from range (reach 3 or more) has the leader in its reach | Shoots it at 50% of weapon damage (70%). Hit or miss, it is Suppressed for 2 turns: 20% less likely to hit (40%). 3 AP, cd 2. |
| Leave Him Alone | Rule, 3 | Suppressing Fire 1 | The leader fights at range and an enemy stands next to them | Shoots that enemy at 80% (100%); a hit knocks it back a hex (2 hexes). 3 AP, cd 2. |
| Wounded Prey | Rule, 5 | | An enemy is Bleeding or Poisoned | Shoots it at 150% (210%). 3 AP, cd 2. |
| Sitting Duck | Rule, 5 | Wounded Prey 2 | An enemy is Provoked, Slowed, Rooted or Stunned | Shoots it at 140% (180%). 3 AP, cd 2. |
| Crossfire | Passive, 3 | | Always | Shots deal 10% more from an enemy's flank and 20% more from behind (20% and 30%). |
| Finishing Shot | Rule, 3 | Crossfire 1 | An enemy has less than 30% of its HP left | Shoots it at 140% (180%). 4 AP, cd 2. Its pressure rule: no opening needed. |
| Mark Target | Setup, 1 | | The leader has a skill that pays off on a Marked enemy, and an enemy in range is not Marked | No damage: the enemy is Marked for 3 turns. 1 AP, cd 2. |
| Crippling Shot | Setup, 2 | Suppressing Fire 1 | The leader has a skill that pays off on a Weak enemy, and an enemy in range is not Weak | No damage: the enemy is Weak for 2 turns (3) and deals a quarter less damage. 2 AP, cd 4. |

**Chaplain** (version of the Priest; gains SPI, then CON, then SPI and INT). Keeps the leader standing first, the other companions second, blesses and urges on a leader who can use it, and punishes the enemies the leader weakened when everyone is well.

| Skill | Kind, levels | Needs | When | What it does |
| --- | --- | --- | --- | --- |
| Mend | Rule, 5 | | The leader has less than half of their HP left | From up to 4 hexes away: heals them for 12 (28) plus half of SPI. 3 AP, 5 mana, cd 2. |
| Succor | Rule, 4 | Mend 2 | An ally has less than 40% of their HP left | From up to 3 hexes away: heals them for 8 (17) plus half of SPI. 3 AP, 4 mana, cd 2. |
| Purify | Rule, 3 | | The leader is Poisoned, Bleeding, Slowed, Rooted, Stunned or Weak | From up to 4 hexes away: lifts those ailments and heals 4 (8). 2 AP, 3 mana, cd 2. |
| Ward | Rule, 3 | Purify 1 | The leader has less than three quarters of their HP left | From up to 4 hexes away: the leader is Warded for 2 turns and takes 15% less damage (25%). 2 AP, 4 mana, cd 4. |
| Rebuke | Rule, 3 | | An enemy stands next to the leader | From up to 3 hexes away: 4 magic damage (8). 2 AP, 2 mana, cd 2. Its pressure rule. |
| Condemn | Rule, 5 | Rebuke 2 | An enemy is Weak, Rooted or Stunned | From up to 3 hexes away: 8 magic damage (20) plus half of SPI. 3 AP, 5 mana, cd 2. |
| Benediction | Setup, 3 | | The leader has a skill that pays off while Blessed, and is not Blessed | From up to 4 hexes away: the leader is Blessed for 2 turns and deals 10% more damage and hits 10% more often (20%). 2 AP, 4 mana, cd 4. |
| Exhort | Setup, 2 | Benediction 1 | The leader has a skill that pays off while Inspired, and is not Inspired | From up to 4 hexes away: the leader is Inspired and has 1 more action point on their next turn (2). 2 AP, 3 mana, cd 3. |

**Evoker** (version of the Wizard; gains INT, then CON, then INT and SPI). Every rule is a spell up to 4 hexes away. Does little alone; turns the ground and the ailments the leader leaves into heavy damage, and pins the leader's target when the leader can use it.

| Skill | Kind, levels | Needs | When | What it does |
| --- | --- | --- | --- | --- |
| Arcane Bolt | Rule, 3 | | An enemy is the one the leader attacked last | 5 magic damage (9). 2 AP, 2 mana, cd 2. Its pressure rule. |
| Resonance | Passive, 3 | | Always | Its spells deal 10% more (30%) to anyone standing on burning, frozen or charged ground. |
| Fan the Flames | Rule, 5 | Resonance 1 | An enemy stands on burning ground | 8 magic damage (20) plus half of INT. 3 AP, 5 mana, cd 2. |
| Shatter | Rule, 5 | Resonance 1 | An enemy stands on frozen ground | 6 magic damage (14) plus half of INT to it and to the enemies next to it. 4 AP, 6 mana, cd 3. |
| Overload | Rule, 4 | Fan the Flames 2 | An enemy stands on charged ground | 12 magic damage (24) plus half of INT. 4 AP, 7 mana, cd 3. |
| Aggravate | Rule, 5 | Arcane Bolt 2 | An enemy is Weak, Bleeding or Poisoned | 6 magic damage (16) plus half of INT. 3 AP, 4 mana, cd 2. |
| Chill | Setup, 2 | Arcane Bolt 1 | The leader has a skill that pays off on a Slowed enemy, and an enemy in range is neither Slowed nor Rooted | No damage: the enemy is Slowed for 3 turns and moves 1 hex less (2). 2 AP, 3 mana, cd 3. |
| Bind | Setup, 1 | Chill 1 | The leader has a skill that pays off on a Rooted enemy, and an enemy in range is neither Slowed nor Rooted | No damage: the enemy is Rooted for 2 turns. 2 AP, 4 mana, cd 5. |

Three statuses were added for these rules, all built from status rules that existed: **Suppressed** (hits less often), **Challenged** (can only attack the companion that challenged it) and **Warded** (takes less damage). Three more came with the setup rules (D28): **Marked** (does nothing by itself), **Exposed** (takes more damage) and **Inspired** (has more action points). They are described under "Setups in both directions".

### Combo states: who opens, who follows

| State | The player opens it with | Companions follow with | Companions open it with, for a leader who can exploit it | The player's payoffs on it |
| --- | --- | --- | --- | --- |
| Weak | Charge (Warrior), Smite (Acolyte), a Sapping weapon | Exploit Weakness, Condemn, Aggravate | Crippling Shot (Marksman) | Crushing Blow (Warrior), Judgment (Acolyte) |
| Provoked | Provoke (Warrior) | Sitting Duck | | |
| Slowed | Smite (Acolyte), Frost Nova and Frostbite (Mage), a Chilling weapon | Shield Bash, Sitting Duck | Chill (Evoker) | Charge (Warrior), Judgment (Acolyte), Frost Nova (Mage), Backstab (Thief) |
| Bleeding | Backstab (Thief), a Barbed weapon | Wounded Prey, Aggravate | Gash (Shieldbearer) | Eviscerate (Thief) |
| Poisoned | Poison Blade (Thief), a Venomous weapon | Wounded Prey, Aggravate | | Eviscerate (Thief) |
| Rooted | Frostbite while Blessed or Inspired (Mage), a Snaring weapon | Shield Bash, Sitting Duck, Condemn | Bind (Evoker) | Charge (Warrior), Frost Nova (Mage) |
| Stunned | Charged ground: Spark Line (Mage), a Storm-charged weapon. Frost Nova on an enemy already Slowed or Rooted (Mage) | Shield Bash, Sitting Duck, Condemn | | |
| Marked | | | Mark Target (Marksman) | Swipe (Warrior), Cleave (Knight), Smite (Acolyte), Spark Line (Mage), Backstab (Thief) |
| Exposed | | | Sunder (Shieldbearer) | Crushing Blow (Warrior), Smite (Acolyte), Spark Line (Mage) |
| Blessed, on the leader | Blessing (Acolyte) | | Benediction (Chaplain) | Provoke (Warrior), Heal (Acolyte), Frostbite (Mage), Poison Blade (Thief) |
| Inspired, on the leader | | | Exhort (Chaplain) | Provoke (Warrior), Heal (Acolyte), Frostbite (Mage), Poison Blade (Thief) |
| Burning ground | Firebolt (Mage), a Smouldering weapon | Fan the Flames, Resonance | | |
| Frozen ground | Frost Nova (Mage), a Frostbound weapon | Shatter, Resonance | | |
| Charged ground | Spark Line (Mage), a Storm-charged weapon | Overload, Resonance | | |

Every first job opens at least two states, and what it opens is followed by at least two companion jobs: Warrior (Weak, Provoked), Acolyte (Weak, Slowed), Mage (Slowed, burning, frozen and charged ground), Thief (Bleeding, Poisoned). The Knight, the only second job with skills so far, has no opener of its own and uses the Warrior's, which carry over (D7). The other direction, what each companion job sets up for each first job, is in the next section.

Two player skills changed to make this true: **Smite** now also leaves its target Weak and Slowed for 2 turns (the Acolyte had no state on enemies), and a **Backstab** that hits leaves its target Bleeding for 2 turns (the Thief had only Poison Blade). One affix was added: **Sapping** (main hand, 30% on hit: Weak for 2 turns).

### Setups in both directions

Decided by Guillaume after the second playtest (16 Dec 2026): setups go both ways (D28), action points replace the single action per turn (D29) and companions keep all their skills (D30). How it is done below is proposed by Claude. The choices made are listed at the end of this page for Guillaume to confirm.

**Setup and payoff.** A setup is a status one unit puts on another: a debuff on an enemy or a buff on an ally. A payoff is a bonus written on a skill. It applies when the skill's target carries a given debuff, or its user a given buff, at the moment the skill is used. It gives more damage, an extra effect or action points back. Who laid the status does not matter: a companion, an earlier skill of the player's own, a weapon affix. Most payoffs leave the status in place; three use it up, so that one setup buys one payoff. A skill with a payoff says so in its description, in a sentence that starts with "Payoff:".

**Companions adapt on their own.** Each companion job has two setup rules. A setup rule is used only when the leader's loadout holds a skill that pays off on the status it gives. Change the loadout and the companions change what they lay; there is nothing to configure. A setup rule also waits for a target that does not carry the status yet, and it lands where the leader can use it: a buff on the leader (Chaplain), a debuff on the enemy the leader fights or, failing that, on an enemy the leader can get at on their next turn (Shieldbearer, Marksman, Evoker). Where the leader could not use it, the companion keeps its action points for something else. So a companion can mark a target before the leader's first blow on it, and does not stand idle after the leader's target goes down.

**Cheap to lay.** A setup rule costs 1 or 2 action points and deals no damage, so a companion lays it and still strikes in the same turn. Each has a cooldown of 2 to 5 turns.

**Few statuses.** Payoffs read nine statuses: five of the combo states the player already knew (Weak, Slowed, Rooted, Bleeding, Poisoned), two new debuffs (Marked, Exposed) and two buffs (Blessed, which existed, and the new Inspired). Stunned stays a result: no payoff waits for it. A payoff on an enemy reads debuffs; a payoff on the user reads buffs.

| New status | On | What it does by itself | Who gives it |
| --- | --- | --- | --- |
| Marked | An enemy | Nothing. It is there for payoffs to read. | Mark Target (Marksman) |
| Exposed | An enemy | Takes more damage: 10% with Sunder at level 1, 20% at level 3. | Sunder (Shieldbearer) |
| Inspired | The leader | Has more action points on its turn: 1 with Exhort at level 1, 2 at level 2. | Exhort (Chaplain) |

**The player's payoffs.** "Half again as much" is 150% of the skill's damage, at every level. AP is the skill's cost in action points.

| Skill | Job | AP | Pays off on | What the payoff gives | Uses the status up |
| --- | --- | --- | --- | --- | --- |
| Swipe | Warrior | 4 | A Marked enemy | Half again as much damage to it. A Marked enemy caught in the spread takes its share half again as hard too. | Yes |
| Charge | Warrior | 3 | A Slowed or Rooted enemy | 2 action points back when the strike hits. | No |
| Provoke | Warrior | 2 | The Warrior being Blessed or Inspired | Enemies stay Provoked for 2 turns instead of 1. | No |
| Crushing Blow (new) | Warrior | 5 | A Weak or Exposed enemy | Half again as much damage. | No |
| Cleave | Knight | 4 | A Marked enemy | Half again as much damage to it, as for Swipe. | Yes |
| Heal | Acolyte | 3 | The Acolyte being Blessed or Inspired | 1 action point back. | No |
| Smite | Acolyte | 3 | A Marked or Exposed enemy | Half again as much damage. | No |
| Judgment (new) | Acolyte | 5 | A Weak or Slowed enemy | Half again as much damage. | No |
| Frost Nova | Mage | 4 | An enemy in the nova that was already Slowed or Rooted | It freezes solid: Stunned for 1 turn. | No |
| Spark Line | Mage | 5 | Marked or Exposed enemies on the line | Half again as much damage to each of them. | No |
| Frostbite (new) | Mage | 2 | The Mage being Blessed or Inspired | The target is also Rooted for 1 turn. | No |
| Backstab | Thief | 3 | A Marked or Slowed enemy | 1 action point back when the strike hits. | No |
| Poison Blade | Thief | 1 | The Thief being Blessed or Inspired | The coating lasts 4 hits instead of 2. | No |
| Eviscerate (new) | Thief | 5 | A Bleeding or Poisoned enemy | Half again as much damage. | Yes |

Firebolt, Blessing, Hide and First Aid have no payoff. The four new skills are described in 6.1.

**The companions' setups.** Each lands only when the leader's loadout holds one of the skills in the last column.

| Setup rule | Job | AP | Gives | Lands on | The player exploits it with |
| --- | --- | --- | --- | --- | --- |
| Sunder | Shieldbearer | 2 | Exposed for 3 turns | The enemy the leader fights, then one the leader can get at, in the Shieldbearer's reach | Crushing Blow (Warrior), Smite (Acolyte), Spark Line (Mage) |
| Gash | Shieldbearer | 2 | Bleeding for 3 turns | The same | Eviscerate (Thief) |
| Mark Target | Marksman | 1 | Marked for 3 turns | The enemy the leader fights, then one the leader can get at | Swipe (Warrior), Cleave (Knight), Smite (Acolyte), Spark Line (Mage), Backstab (Thief) |
| Crippling Shot | Marksman | 2 | Weak for 2 turns (3 at level 2) | The same | Crushing Blow (Warrior), Judgment (Acolyte) |
| Benediction | Chaplain | 2 | Blessed for 2 turns | The leader | Provoke (Warrior), Heal (Acolyte), Frostbite (Mage), Poison Blade (Thief) |
| Exhort | Chaplain | 2 | Inspired for the leader's next turn | The leader | Provoke (Warrior), Heal (Acolyte), Frostbite (Mage), Poison Blade (Thief) |
| Chill | Evoker | 2 | Slowed for 3 turns | As Mark Target | Charge (Warrior), Judgment (Acolyte), Frost Nova (Mage), Backstab (Thief) |
| Bind | Evoker | 2 | Rooted for 2 turns | As Mark Target | Charge (Warrior), Frost Nova (Mage) |

**Every pairing works.** Each companion job has at least one setup that each first job can exploit with a skill of its own. A data test checks that no cell below is empty. The Knight keeps the Warrior's payoffs and has its own on Cleave.

| | Warrior | Acolyte | Mage | Thief |
| --- | --- | --- | --- | --- |
| Shieldbearer | Sunder, then Crushing Blow | Sunder, then Smite | Sunder, then Spark Line | Gash, then Eviscerate |
| Marksman | Mark Target, then Swipe. Crippling Shot, then Crushing Blow | Mark Target, then Smite. Crippling Shot, then Judgment | Mark Target, then Spark Line | Mark Target, then Backstab |
| Chaplain | Benediction or Exhort, then Provoke | Benediction or Exhort, then Heal | Benediction or Exhort, then Frostbite | Benediction or Exhort, then Poison Blade |
| Evoker | Chill or Bind, then Charge | Chill, then Judgment | Chill or Bind, then Frost Nova | Chill, then Backstab |

**The player sets itself up too.** A payoff does not ask who laid the status, and a turn has 6 action points, so a cheap setup and a payoff fit in one turn or in two:

- Mage: Frostbite (2) then Frost Nova (4) in one turn. The enemy Frostbite slowed is frozen solid.
- Warrior: Charge on a Slowed enemy (3, and 2 back), then Crushing Blow (5) in the same turn, on the Weak that Charge just left.
- Acolyte: Smite leaves an enemy Weak and Slowed; Judgment on the next turn deals half again as much. Blessing on oneself (2), then Heal (3, and 1 back).
- Thief: Backstab leaves an enemy Bleeding; Eviscerate on the next turn deals half again as much and closes the wound.

**The principle that changed.** Before D28: only the player's character opens, and no companion skill creates a state that a follow-up waits for. Now: a companion skill may bring about such a state only when it carries the condition "the leader has a skill that pays off on it". Four setup rules do: Gash (Bleeding), Crippling Shot (Weak), Chill (Slowed) and Bind (Rooted) give states that other companions follow up on. So when the player takes Eviscerate, the Shieldbearer starts to gash, and the Marksman's Wounded Prey and the Evoker's Aggravate find more openings as a side effect. The player's loadout is still what switches every combo on. Three things stay as they were or are added: no gear on a preset companion opens a state; Challenge stays a taunt of its own, apart from Provoked; and no job's setup gives a state that its own follow-ups wait for. Tests enforce all of this.

**Timing.** A status counts down at the end of its bearer's turn, and the order of a round is rolled again every round. A debuff a companion lays for 3 turns (Marked, Exposed, Bleeding, Slowed) is always still there on the leader's next turn. Weak (2 turns, 3 with Crippling Shot at level 2) and Rooted (2 turns) are worth more by themselves and are kept shorter: in an unlucky order the enemy acts twice before the leader does and the setup is gone, though the debuff has done its own work by then. Blessed covers the leader's next two turns, Inspired the next one.

### Preset companions and parties

Two presets per job: a recruit at level 12 and a veteran at level 20, each with all its points spent and its rules in priority order. Every preset knows both setup rules of its job. To pay for them, a few points moved out of other skills (listed under "Choices to confirm").

| Preset | Level | Rules, in priority order | Always on |
| --- | --- | --- | --- |
| Dorn, Shieldbearer recruit | 12 | Challenge, Sunder, Gash, Exploit Weakness, Shield Bash | Guard, Bulwark, Shield Wall |
| Hale, Shieldbearer veteran | 20 | Exploit Weakness, Shield Bash, Sunder, Gash, Challenge | Guard, Bulwark, Shield Wall |
| Finch, Marksman recruit | 12 | Leave Him Alone, Suppressing Fire, Mark Target, Crippling Shot, Wounded Prey, Sitting Duck | Crossfire |
| Rhosyn, Marksman veteran | 20 | Leave Him Alone, Suppressing Fire, Mark Target, Crippling Shot, Wounded Prey, Sitting Duck, Finishing Shot | Crossfire |
| Odo, Chaplain recruit | 12 | Mend, Purify, Benediction, Exhort, Succor, Condemn, Rebuke | |
| Maren, Chaplain veteran | 20 | Mend, Purify, Ward, Benediction, Exhort, Succor, Condemn, Rebuke | |
| Quill, Evoker recruit | 12 | Bind, Chill, Fan the Flames, Shatter, Aggravate, Arcane Bolt | Resonance |
| Thessaly, Evoker veteran | 20 | Bind, Chill, Overload, Fan the Flames, Shatter, Aggravate, Arcane Bolt | Resonance |

Nine preset parties, each one leader and three companions of the leader's level. Every party has combos in both directions: "Opens" is what the leader sets up for the companions, "Is set up by" is what the companions lay for the leader's payoffs.

| Party | Leader | Companions | Opens | Is set up by |
| --- | --- | --- | --- | --- |
| Starter party | Brakk, Warrior (12) | Shieldbearer, Marksman, Chaplain | Charge leaves an enemy Weak, Provoke pins the pack: the companions hit the Weak and the Provoked. | Sunder and Crippling Shot for Crushing Blow, Mark Target for Swipe, Benediction and Exhort for Provoke. |
| Shield wall | Brother Tomas, Acolyte (12) | Shieldbearer, Chaplain, Evoker | A Sapping mace and Smite leave enemies Weak for all three. | Sunder for Smite, Chill for Judgment, Benediction and Exhort for Heal. |
| Ranged line | Wren, Thief archer (12) | Shieldbearer, Marksman, Evoker | Poison and slow from range; the Marksman knocks back whoever reaches her. | Mark Target and Chill for Backstab, which an archer only uses on what reaches her. The Shieldbearer has no setup she can use. |
| Glass cannons | Rurik, Warrior (12) | Marksman, Chaplain, Evoker | Weak and Bleeding from a greatsword; no Shieldbearer, the Chaplain keeps him up. | Mark Target for Swipe, Crippling Shot for Crushing Blow, Chill and Bind for Charge. The Chaplain has no setup he can use: he has no Provoke. |
| Frozen ground | Isolde, Mage (12) | Shieldbearer, Marksman, Evoker | Frozen and burning ground for the Evoker, Slowed enemies for the other two. | Chill and Bind for Frost Nova, Sunder and Mark Target for Spark Line. |
| Knights' vanguard | Ser Aldric, Knight (20) | Shieldbearer, Marksman, Chaplain | Charge and Provoke from the middle of the line. | Sunder and Crippling Shot for Crushing Blow, Mark Target for Cleave, Benediction and Exhort for Provoke. |
| Veteran strike team | Veska, Master-at-Arms (20) | Marksman, Chaplain, Evoker | Poison, Weak and Provoked from three hexes away. | Mark Target for Swipe, Chill and Bind for Charge, Benediction and Exhort for Provoke. |
| Storm front | Magister Corvin, Wizard (20) | Shieldbearer, Marksman, Evoker | All three kinds of ground, and the Stunned that charged ground leaves. | Sunder and Mark Target for Spark Line, Chill and Bind for Frost Nova. |
| Knives in the dark | Shade, Assassin (20) | Shieldbearer, Marksman, Evoker | Challenge turns enemies away so the leader can get behind them; every stab bleeds and poisons. | Gash for Eviscerate, Mark Target and Chill for Backstab. |

### In the sandbox

The companions pass replaces the party of four player-controlled characters: the setup screen picks one character and up to three companions, the companions' trees and gear are edited like the character's, companions play themselves by their rules, and the encounters are rebalanced for it.

## Choices to confirm

Made while writing the data for the companions pass (D22 to D27). None of them is a decision yet: each is a starting point for Guillaume to keep, change or drop.

**Jobs and trees**

1. Eight skills per companion job since D28 (six, plus two setup rules), 27 or 28 levels per tree, so a level 20 companion still owns most of its tree and the choice is where the first points go.
2. Stat gains per points spent: Shieldbearer CON / STR / CON+DEX, Marksman DEX / AGI / AGI+CON, Chaplain SPI / CON / SPI+INT, Evoker INT / CON / INT+SPI.
3. The Shieldbearer and the Marksman pay nothing for their rules (cooldowns only); the Chaplain and the Evoker pay mana.
4. Every rule has a cooldown of 2 turns or more, so a companion uses a given rule every other turn at best, and fills the rest of its action points with another rule or a plain attack.
5. The Evoker has no protection rule: it is the damage companion. The Chaplain has a single follow-up (Condemn): it is the protection companion.
6. The job names (Shieldbearer, Marksman, Chaplain, Evoker) and the companions' first names (Dorn, Hale, Finch, Rhosyn, Odo, Maren, Quill, Thessaly) are placeholders.

**Guillaume's four skills, as written in the data**

7. Guard is unchanged from the foundation: a reaction, once per round, from up to 2 hexes.
8. Suppressing Fire gives a hit penalty (not a damage penalty), applies it whether the shot hits or misses, and counts as "ranged" any enemy whose attack reaches 3 hexes or more.
9. Leave Him Alone reads "the player is not a melee class" as "the leader's weapon reaches 3 hexes or more" (`rules.companions.rangedReach`). A mage with a staff counts as melee, and a Warrior with a Long spear counts as ranged.
10. Its knockback pushes the enemy away from the Marksman, not away from the leader: the engine pushes away from the one who strikes.

**New rules and statuses**

11. Three new statuses: Suppressed, Challenged, Warded.
12. Challenged is a second taunt, separate from Provoked, so that a Shieldbearer's Challenge does not set off the Marksman's Sitting Duck: Challenge is a protection, not a setup the leader asked for.
13. Replaced by D28, see item 39. It read: only the player opens combos, so no companion skill and no gear on a preset companion creates a state that a follow-up waits for.
14. Provoked counts as a combo state (Sitting Duck), which gives the Warrior a second opener without changing its skills.
15. Shatter needs frozen ground under the enemy and leaves the ground as it is. Overload needs charged ground under the enemy: that is an enemy standing where a Spark Line just passed (or hit by a Storm-charged weapon), since stepping onto charged ground uses it up and leaves the enemy Stunned instead, which the other three jobs follow.
16. Purify lifts six ailments at once and only from the leader; the other companions get Succor (heal) but no cleanse.
17. The HP thresholds: Mend under 50%, Succor under 40%, Ward under 75%, Finishing Shot under 30%. They do not grow with the skill's level.
18. The pressure rules need no opener: Finishing Shot (an enemy under 30% HP), Rebuke (an enemy next to the leader), Arcane Bolt (the enemy the leader attacked last). They are kept weak or late in the loadout.

**Openers on the player's side**

19. Smite leaves its target Weak and Slowed for 2 turns. Both of the Acolyte's openers sit on one skill that needs devotion, so an Acolyte opens less often than the other first jobs.
20. A Backstab that hits leaves its target Bleeding for 2 turns (1 HP a turn, 3 at level 5), from any side.
21. The Knight has no opener of its own and relies on the Warrior's Charge and Provoke. Cleave opens nothing; since D28 it carries Swipe's payoff on a Marked enemy.
22. Rooted had no skill that opened it, only the Snaring affix, and Stunned came only from charged ground. Since D28 two payoffs add to that: Frostbite roots when the Mage is Blessed or Inspired, and Frost Nova stuns an enemy that was already Slowed or Rooted. The Evoker's Bind roots too, for a leader who can exploit it.
23. New affix Sapping (main hand, 30% on hit: Weak for 2 turns). Brother Tomas's mace carries it (now a rare mace, Crushing and Sapping), so the Acolyte has an opener that does not wait for devotion.

**Presets and parties**

24. Rule order of each preset (table above): protection rules come first, then the setup rules, then follow-ups, and pressure rules last. The veteran Shieldbearer is the exception: he strikes first, sets up second and challenges last.
25. Companion gear is plainer than the player's: common and uncommon pieces, at most one affix each, and never an on-hit affix. This is to keep the leader near half of the party's work; veteran gear was trimmed after a first simulation in which the veteran Marksman dealt nearly as much damage as her leader.
26. Nine parties, five at level 12 and four at level 20, every leader different. Three ids are new: `frozen-ground`, `storm-front`, `knives-in-the-dark`.
27. Every companion in a party has a different job. Nothing in the rules forbids two companions of the same job.

**Known rough edges**

28. Provoked and Stunned last one turn, so whether a companion still finds the state on its turn depends on the turn order. Longer states, or companions acting right after the leader, would make these combos reliable.
29. A challenged enemy that attacks someone else is refused with the Provoke sentence ("is provoked and can only attack..."): the engine has one message for both taunts.

**Setups in both directions and action points (D28 to D30)**

Made while writing the data for D28 to D30. The direction is Guillaume's; each item below is a choice of Claude's for Guillaume to keep, change or drop.

30. Payoffs are written on the player's skills only. Companions gain from a setup through their triggers ("when an enemy is Weak"), as before, never through a payoff.
31. Three new statuses, and no more: Marked does nothing by itself, Exposed makes its bearer take 10% to 20% more damage, Inspired gives 1 or 2 action points on the next turn. The Chaplain's Benediction reuses Blessed.
32. Sizes of the payoffs. Every damage payoff is "half again as much" (150%) and does not grow with levels. Action points back: 2 for Charge, 1 for Backstab and for Heal. Extra effects: Provoke holds 2 turns, Frost Nova stuns for 1 turn, Frostbite roots for 1 turn, Poison Blade coats 4 hits.
33. Only three payoffs use the setup up: Swipe and Cleave (the mark) and Eviscerate (the wound). The others leave it, so one setup can serve the leader's skill and a companion's follow-up.
34. Frost Nova's payoff is a stun, the strongest effect in the list. It needs an enemy that is already Slowed or Rooted and stands next to the Mage, and Frost Nova rests 4 turns.
35. One new skill per first job: Crushing Blow, Judgment and Eviscerate are heavy skills (5 action points, cooldown 3). The Mage already had a heavy spell (Spark Line) and got a cheap setup of its own instead, Frostbite. It also needed a third skill with a payoff, to have something for what the Chaplain gives. The Knight got no new skill: Cleave carries Swipe's payoff.
36. Firebolt has no payoff: it stays the plain spell of the Mage, and an engine test uses it as the example of a skill without one. Blessing, Hide and First Aid have none either.
37. Which job gives what: Shieldbearer Exposed and Bleeding, Marksman Marked and Weak, Chaplain Blessed and Inspired, Evoker Slowed and Rooted. Bleeding as a setup serves only the Thief (Eviscerate) for now, so Gash sits idle with the other jobs.
38. Where a setup lands: the Chaplain's on the leader; the others on the enemy the leader attacked last, and failing that (no target yet, or it is down) on an enemy the leader can reach on their next turn. A first version waited for the leader's target (Marksman, Evoker) or for an enemy next to the leader (Shieldbearer): in simulated fights the companions then laid about one setup per fight for ranged leaders, against three to five now.
39. The principle that replaces item 13: a companion skill may bring about a state that a follow-up waits for only when it carries the condition "the leader has a skill that pays off on it". Added to it: no job's setup gives a state that its own follow-ups wait for. Gear on preset companions still opens nothing.
40. The Chaplain's two buffs are behind the same condition, so a Chaplain neither blesses nor urges on a leader with no skill that pays off on it, though a bonus to damage or an extra action point would help anyone. The alternative is to make Benediction and Exhort plain rules, used for every leader.
41. All four payoffs on the user's own buffs read both Blessed and Inspired, so either of the Chaplain's setups serves any of them. This keeps the list short; it also means the two setups differ only by what the buff does by itself.
42. How long setups last (see "Timing"): 3 turns for Marked, Exposed, Bleeding and Slowed; 2 for Weak and Rooted. Costs: 2 action points each, 1 for Mark Target; cooldowns from 2 (Mark Target) to 5 (Bind); the Chaplain's and the Evoker's cost 3 or 4 mana.
43. The setup rules' descriptions say "the leader has a skill that pays off on ...", in line with the other companion rules, which all say "the leader".
44. Action point costs (table in 6.8): no cost of an existing skill changed. Eviscerate strikes at 240% because a Thief with a dagger attacks for 2 action points: a 5-point strike has to beat two stabs.
45. Preset leaders: nine took their job's new skill for one point moved from another skill. Brakk, Rurik and Ser Aldric: Toughness down 1, Crushing Blow 1. Dame Ysolt: Charge down 1, Crushing Blow 1. Brother Tomas and Mother Anselma: Blessing down 1, Judgment 1. Isolde: Spark Line down 1, Frostbite 1. Pim: Poison Blade down 1, Eviscerate 1. Shade: Eviscerate 2, from the two points she had not spent. Sister Elin, Orwen, Ilse, Wren, Veska and Magister Corvin are unchanged: their loadouts already held skills that now have a payoff.
46. Preset companions: each learned both setups of its job. Dorn: Exploit Weakness 4 to 3, Bulwark 3 to 2. Hale: Bulwark 5 to 4, Shield Wall 4 to 3, Shield Bash 4 to 3, Sunder at 2. Finch: Suppressing Fire 3 to 2, Crossfire 2 to 1. Rhosyn: Suppressing Fire 4 to 3, Sitting Duck 4 to 3, Crossfire 2 to 1, Crippling Shot at 2. Odo: Mend 4 to 3, Purify 2 to 1. Maren: Purify 3 to 2, Succor 4 to 3, Ward 3 to 2, Condemn 3 to 2, Benediction and Exhort at 2. Quill: Fan the Flames 3 to 2, Shatter 3 to 2. Thessaly: Resonance 3 to 2, Shatter 4 to 3, Aggravate 4 to 3, Chill at 2.

**Known rough edges of the two-way combos**

47. Wren, the archer, has payoffs only on Backstab (a melee skill) and Poison Blade (which wants a Chaplain, and her party has none). A ranged Thief needs a payoff skill of its own.
48. Some setups have no taker in a preset party: Gash everywhere except with Shade, the Shieldbearer's two setups with Wren, the Chaplain's two with Rurik. This shows the rule at work (no use, no setup), but those companions bring less there.
49. The companion AI does not yet know what a setup is worth to the leader, nor what an extra action point is worth, and the fight screen has no words yet for the two new conditions. Both belong to other tasks.
50. Encounters were not rebalanced for these skills here: that is done separately, with the simulator.
