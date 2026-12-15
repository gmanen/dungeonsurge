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

**Combo states.** The states companions react to are ordinary statuses and terrains in the data. Each player job has skills that apply some of them (Charge leaves its target Weak), and gear affixes can add more.

**Companion jobs.** One job per companion, outside the player's job tree, each the companion version of a second job (D22). Each has a small skill tree; the player spends the companion's points in town, one per level as for any character (D24). First list, to be confirmed:

| Companion job | Version of | Part in the party |
| --- | --- | --- |
| Shieldbearer | Knight | Melee protector: Guard, Exploit Weakness |
| Marksman | Rogue | Ranged cover: Suppressing Fire, Leave Him Alone |
| Chaplain | Priest | Healer and cleanser |
| Evoker | Wizard | Ranged damage that reacts to states and ground |

**Gear.** Companions wear gear in the same slots as the player's character, and they craft it (D27).

**What the player decides.** Before the fight: which companions come, their skill points, the order of their rules (the loadout) and their gear. During the fight: only their own character's actions, which set the triggers off.

**Losing.** The fight is lost when the player's character goes down (D25). Companions that go down are out of the fight.

**Balance targets (proposal).** The player's character does about half of the party's work. An encounter is tuned for one player character and three companions.

### In the sandbox

The companions pass replaces the party of four player-controlled characters: the setup screen picks one character and up to three companions, the companions' trees and gear are edited like the character's, companions play themselves by their rules, and the encounters are rebalanced for it.
