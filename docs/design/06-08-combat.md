# 6.8 Combat

[Q2, open] The hybrid system from the original is no longer assumed. The deciding criterion (Guillaume): the combat model must make two things **impactful on gameplay**:

[DECIDED D17] Turn-based hex combat for now. It may change after playtesting, and Guillaume would like to compare it with action combat. **Keeping that comparison possible:** jobs, skills, stats, gear and monsters live in the shared rules core and data, and skill data is described in terms both models can read (damage, range, area shape, cooldown). An action-combat spike would be a separate client reusing that data, roughly as big as the hex fight itself, so it is best built after M1 if playtesting raises doubts.

- **Crafting and gear complexity:** material-driven bonuses, hybrid items, upgrades.
- **Accumulated job trees:** a character keeps a tree from every job they have held, and each job should change how the character plays in its own specific way, not just add numbers.

## What these goals ask of combat

1. **Many distinct verbs per character.** A character with three accumulated jobs may have a dozen meaningful options. The model must let the player see and use them all.
2. **Readable interactions.** "My copper-and-iron spear reaches two hexes and applies bleed; my Thief tree makes bleeding targets take backstab damage" is only satisfying if the player can plan it and see it happen.
3. **Expression across four characters.** Companions also have jobs and crafted gear. The player does not direct them in a fight (D21), so their part of the build has to show through visible rules and combos with the player (6.2).
4. **Room for job-specific mechanics.** Each job should bring a signature rule (a resource, a reaction, a positional trick), and combining jobs should combine rules.

## How the candidate models fit

| Model | Fit with gear and job trees | Other notes |
| --- | --- | --- |
| **A. Turn-based tactics on a hex grid** (individual initiative, action points or an action/move split; Divinity, XCOM, Gloomhaven-like positioning) | Strong. Time to consider every option; positional and conditional effects (reach, push, facing, terrain, reactions) are easy to express as gear and job rules; the player controls all four characters, so every build shows. | Easiest to build, test and balance with agents: pure rules, deterministic. Risk: slow pacing with four characters; mitigate with fast animations and small fights. |
| **B. Turn-based with action cards** (Gloomhaven-style: each job contributes cards, gear adds or modifies cards) | Very strong for "each job changes how you play": a job literally adds its own kind of cards, gear and crafted materials modify cards, and the hand is the build. Accumulated trees become deck composition. | Most design work and the highest complexity for new players. AI companions playing cards is harder. A good variant to test on top of A, since the rules core is shared. |
| **C. Hybrid** (original proposal: real-time exploration, turn-based fights, simultaneous planning) | Same as A in fights. The real-time part adds little to gear or jobs. | Really a question about exploration, not combat: it can be layered on A later (free movement until enemies are seen, like Baldur's Gate 3). |
| **D. Real-time with pause** (Baldur's Gate 1 and 2, Pillars of Eternity) | Medium. Many abilities are possible, but most actions resolve through AI and timing; interactions are harder to read and plan. | Harder to balance and to test automatically; feel depends on tuning that agents can't judge. |
| **E. Real-time action** | Weak. The player controls one character with a handful of abilities, so accumulated trees and companions' builds mostly disappear into AI. | Hardest to build well; least agent-friendly. |

*Recommendation: A, turn-based tactics on a hex grid, with all four characters controlled by the player* (superseded on this point by D21: the player controls one character and the AI plays the companions). Prototype B (cards) as a variant once A works, if build expression feels flat. Decide exploration (free movement versus grid steps) separately and later.

## Design rules proposed to make gear and jobs matter

- **Each job has a signature mechanic.** Examples to react to: Warrior builds momentum by moving and spends it on attacks; Knight creates guard zones and reacts when allies are hit; Mage leaves elemental terrain; Thief gets backstab bonuses from facing and flanking. Accumulating jobs means combining signatures.
- **Loadout limit.** Characters equip a limited number of active skills from any of their trees (for example 6 slots), plus passives. Keeps choices meaningful and turns readable. Since everything carries over (D7), this limits what is equipped for a run, not what is learned. Decided: 5 active skills for now (D20). Since D30 the limit is for the player's character only: a companion fights with every active skill it has learned (6.2).
- **Gear grants verbs, not just numbers.** Weapon type sets basic actions (a spear reaches two hexes, a shield gives a block reaction, a bow needs line of sight). Materials add effects that interact with job mechanics (copper adds bleed, iron adds push, a fire material leaves burning ground).
- **Synergies across characters** (from the original): one character's effects set up another's (burning ground exploited by the Warrior). Decided since: the player sets up the companions and the companions set up the player (D28). The setups, the payoffs and who serves whom are in 6.2, "Setups in both directions".
- **Reactions and cooldowns** (from the original) stay.
- **Environment** (from the original): destructible cover, traps, interactive objects.

[GAP] Stats, damage formula, status effects and crowd control types, enemy AI and boss design are undefined. [GAP] Simultaneous planning versus initiative: with model A, use individual initiative for the prototype.

## Action points

[DECIDED D29] Action points (AP) replace the single action per turn. Guillaume, after the second playtest: stronger skills can cost more action points, and setup skills cost fewer, so that putting a debuff on an enemy does not feel like giving up the turn. The rules below follow from that. The numbers are a first pass proposed by Claude, to tune by playtest, and all of them are data.

**The rules.**

- **6 per turn for a character.** The player's character and every companion start each of their turns with 6 action points.
- **Monsters have their own number,** set monster by monster: the weaker the monster, the fewer points (table below).
- **A basic attack costs 3,** or what the weapon says: 2 for a dagger, 4 for a greatsword or a warhammer.
- **A skill costs 1 to 6.** The cost is written on the skill.
- **As often as the points allow.** A unit attacks and uses skills in any order until its points run out: two sword strikes, three dagger stabs, a setup and then a strong skill. A basic attack can be repeated. Every skill has a cooldown of at least 1, so a given skill is used once per turn at most.
- **Unspent points are lost** at the end of the turn. Nothing carries over.
- **Cooldowns and mana are kept.** Action points say how much fits in one turn, a cooldown says how soon a skill comes back, and mana says how long a caster lasts.
- **Statuses can add or take points.** Inspired gives its bearer 1 or 2 more points on its next turn. A Stunned unit has none. The rule can also take points away; no status does yet.
- **Payoffs can give points back** (D28): Charge gives 2 back on a Slowed or Rooted enemy, Backstab 1 on a Marked or Slowed enemy, Heal 1 while the Acolyte is Blessed or Inspired.
- **Reactions and passives are free.** Shield Block and Guard happen on someone else's turn and cost nothing.
- **Movement is a separate budget (D31).** A unit walks its movement (3 hexes, more with AGI, 6 at most) before, between or after its actions, without spending action points.
- **A refusal says what is missing:** "Brakk needs 5 action points to use Crushing Blow and has 3 left."

**The cost says what a skill is.**

| Cost | What the skill is | Examples |
| --- | --- | --- |
| 1 or 2 | A pure setup (it lays a status and deals no damage), a small utility or a light pressure spell. Cheap enough to be followed by a real action in the same turn. | Mark Target 1, Poison Blade 1, Frostbite 2, Provoke 2, Sunder 2, Blessing 2 |
| 3 | A normal attack skill or heal: the price of a basic attack. | Charge, Smite, Backstab, Firebolt, Heal, Exploit Weakness |
| 4 | A strong skill: an area, or one big hit. Leaves room for a 1 or 2 point skill. | Swipe, Cleave, Frost Nova, Shatter, Finishing Shot |
| 5 or 6 | A heavy finisher: most of the turn or all of it. | Crushing Blow, Judgment, Spark Line, Eviscerate |

No skill costs 6 yet. A data test checks the first row: a skill that only lays statuses costs 1 or 2.

**What fits in a turn of 6.**

- Two basic attacks with most weapons, three with a dagger, one with a greatsword or a warhammer and 2 points left for a cheap skill.
- A setup and a strong skill: Frostbite (2) then Frost Nova (4).
- A normal skill and a basic attack: Charge (3) then a strike (3).
- A cheap setup and a heavy skill: Poison Blade (1) then Eviscerate (5).
- With points given back, more: Charge on a Slowed enemy (3, and 2 back) then Crushing Blow (5).

**Action points per weapon.** The damage is the weapon's own, before the stat is added.

| Weapon | AP per attack | Damage | Reach | Attacks in a turn of 6 |
| --- | --- | --- | --- | --- |
| Dagger | 2 | 4 | 1 | 3 |
| Short Sword | 3 | 6 | 1 | 2 |
| Mace | 3 | 5 | 1 | 2 |
| Spear | 3 | 7 | 2 | 2 |
| Oak Staff | 3 | 4 | 1 | 2 |
| Wand | 3 | 3 | 4 | 2 |
| Shortbow | 3 | 5 | 5 | 2 |
| Longbow | 3 | 6 | 6 | 2 |
| Greatsword | 4 | 10 | 1 | 1, and 2 points left |
| Warhammer | 4 | 12 | 1 | 1, and 2 points left |

**Action points per monster.** Their basic attacks cost 3 like anyone's.

| Monster | AP per turn | What that allows |
| --- | --- | --- |
| Giant Rat | 3 | One attack |
| Goblin Scout, Goblin Shieldbearer, Skeleton Warrior, Skeleton Archer | 4 | One attack. With a 2 point skill given by an encounter (Bone Shield), the skill instead of the attack. |
| Cave Spider, Bone Priest | 5 | One attack and its 2 point skill (Web Spit, Mend Bones) |
| Goblin Chief | 6 | Two attacks, or War Cry and an attack |

**Action points per skill: the player's jobs.** "Payoff" says whether the skill has one (6.2).

| Skill | Job | AP | Mana | Cooldown | What it is | Payoff |
| --- | --- | --- | --- | --- | --- | --- |
| First Aid | Adventurer | 2 | | 3 | Small heal | |
| Swipe | Warrior | 4 | | 2 | Strong: a strike that spreads | Yes |
| Charge | Warrior | 3 | | 3 | Normal: rush and strike, leaves Weak | Yes |
| Provoke | Warrior | 2 | | 4 | Setup: enemies around are Provoked | Yes |
| Crushing Blow (new) | Warrior | 5 | | 3 | Heavy: one big strike | Yes |
| Cleave | Knight | 4 | | 2 | Strong: Swipe evolved | Yes |
| Heal | Acolyte | 3 | 4 | 1 | Normal: heal | Yes |
| Blessing | Acolyte | 2 | 6 | 3 | Setup: an ally is Blessed | |
| Smite | Acolyte | 3 | | 2 | Normal: holy strike, leaves Weak and Slowed. Costs devotion. | Yes |
| Judgment (new) | Acolyte | 5 | 8 | 3 | Heavy: one big spell | Yes |
| Firebolt | Mage | 3 | 5 | 1 | Normal: spell, leaves burning ground | |
| Frost Nova | Mage | 4 | 8 | 4 | Strong: area around the Mage | Yes |
| Spark Line | Mage | 5 | 10 | 3 | Heavy: a line of lightning | Yes |
| Frostbite (new) | Mage | 2 | 3 | 2 | Setup: an enemy is Slowed | Yes |
| Backstab | Thief | 3 | | 1 | Normal: strike, more from behind | Yes |
| Hide | Thief | 2 | | 4 | Utility: the Thief is hidden | |
| Poison Blade | Thief | 1 | | 4 | Setup: coats the weapon | Yes |
| Eviscerate (new) | Thief | 5 | | 3 | Heavy: one big strike | Yes |

**Action points per skill: the companions' rules.** A "Setup" is used only for a leader who can exploit it (6.2).

| Rule | Job | AP | Mana | Cooldown | Family |
| --- | --- | --- | --- | --- | --- |
| Exploit Weakness | Shieldbearer | 3 | | 2 | Follow-up |
| Challenge | Shieldbearer | 2 | | 3 | Protection |
| Shield Bash | Shieldbearer | 3 | | 2 | Follow-up |
| Sunder (new) | Shieldbearer | 2 | | 3 | Setup |
| Gash (new) | Shieldbearer | 2 | | 3 | Setup |
| Suppressing Fire | Marksman | 3 | | 2 | Protection |
| Leave Him Alone | Marksman | 3 | | 2 | Protection |
| Wounded Prey | Marksman | 3 | | 2 | Follow-up |
| Sitting Duck | Marksman | 3 | | 2 | Follow-up |
| Finishing Shot | Marksman | 4 | | 2 | Pressure |
| Mark Target (new) | Marksman | 1 | | 2 | Setup |
| Crippling Shot (new) | Marksman | 2 | | 4 | Setup |
| Mend | Chaplain | 3 | 5 | 2 | Protection |
| Succor | Chaplain | 3 | 4 | 2 | Protection |
| Purify | Chaplain | 2 | 3 | 2 | Protection |
| Ward | Chaplain | 2 | 4 | 4 | Protection |
| Rebuke | Chaplain | 2 | 2 | 2 | Pressure |
| Condemn | Chaplain | 3 | 5 | 2 | Follow-up |
| Benediction (new) | Chaplain | 2 | 4 | 4 | Setup |
| Exhort (new) | Chaplain | 2 | 3 | 3 | Setup |
| Arcane Bolt | Evoker | 2 | 2 | 2 | Pressure |
| Fan the Flames | Evoker | 3 | 5 | 2 | Follow-up |
| Shatter | Evoker | 4 | 6 | 3 | Follow-up |
| Overload | Evoker | 4 | 7 | 3 | Follow-up |
| Aggravate | Evoker | 3 | 4 | 2 | Follow-up |
| Chill (new) | Evoker | 2 | 3 | 3 | Setup |
| Bind (new) | Evoker | 2 | 4 | 5 | Setup |

**Action points per skill: monsters.**

| Skill | Used by | AP | Cooldown |
| --- | --- | --- | --- |
| Web Spit | Cave Spider | 2 | 3 |
| War Cry | Goblin Chief | 2 | 4 |
| Mend Bones | Bone Priest | 2 | 2 |
| Bone Shield | Given by an encounter | 2 | 4 |
| Venom Bite | Given by an encounter | 3 | 2 |

**Open points.**

- Should movement cost action points, or stay a budget of its own?
- 6 points and an attack at 3 mean two basic attacks per turn for a character with most weapons, where there was one action. Encounters were tuned for one action per turn and are being rebalanced with the simulator.
- No skill costs 6 and no status takes points away. Both are room to grow, not gaps to fill at once.

## Action combat (A/B prototype)

**Verdict (18 Dec 2026, D32).** Guillaume prefers the real-time-with-pause combat: plain turn-based can be tedious. Best of all would be a setting that lets the player choose between the two, if both can be balanced. The A/B is closed; both modes stay in the sandbox.

[PROPOSAL, Claude, 17 Dec 2026] Guillaume asked to start comparing turn-based combat with action combat (D17). This is a second way to play the same fight, chosen on the setup screen; the turn-based mode stays as it is. Everything below is Claude's first pass, to confirm or change after playing both.

**What the comparison holds fixed.** Same encounters, arena, jobs, skills, gear, monsters, companions and their rules, setups and payoffs (D28), the same damage, status and terrain rules. Only time and control change. So the A/B is about how the fight feels to play, not about different content.

**Time.**

1. **One turn = 3 seconds** (`rules.action.secondsPerTurn`). Every number written "per turn" keeps its meaning: a cooldown of 2 turns lasts 6 seconds, Burning deals its damage every 3 seconds, a status of 2 turns lasts 6 seconds (also one a unit gives itself: real time has no turn in progress to leave out), a terrain fades after its turns.
2. **Action points refill.** A character gets its 6 points back every 3 seconds, continuously (2 per second), and holds at most 6 (`bankTurns`: 1). An attack at 3 points can be swung every 1.5 seconds; a 5-point skill waits for the bar. Cheap setups stay cheap (D29), strong skills still cost more. Inspired refills faster, Stunned stops the refill. Payoff refunds come back at once. The points of a blow leave the bar when its windup starts, and the bar keeps refilling meanwhile.
3. **Each unit has its own "start of turn"** every 3 seconds: damage over time, mana, the ground it stands on.

**Space.**

4. **Free movement on the hex arena.** Units walk smoothly, at their movement per turn x 0.8 hexes per second (3 hexes per turn = 2.4 hexes per second). One unit stands on a hex at a time; allies walk past each other by trading hexes (D33), enemies block. What a unit's reach, a skill's area, a push or a guard counts is still hexes, so all the hex rules work unchanged. Momentum still builds per hex walked. Slowed walks slower, Rooted cannot walk, and difficult ground (frozen) slows the walk by its movement cost.
5. **Facing follows the aim.** The player's character faces the mouse; others face what they attack or where they walk. Flank and rear hits work as in turns, so the Thief's backstab is about getting behind someone in real time.

**Blows take time.**

6. **Windup.** An attack or a skill lands after a short windup: 0.1 s + 0.05 s per action point for characters (0.25 s for a 3-point attack), twice that for monsters (0.5 s; first tried at three times, but monsters then missed about 60% of their blows in simulation), and the area is painted on the ground meanwhile. A unit winding up does not walk. A stun or a down breaks the windup, and its points are lost.
7. **Aimed blows follow their target, and miss if it gets away.** An attack or a skill aimed at a unit lands if that unit is still in reach (and in sight) when the windup ends; if it stepped out of reach or was dodging, the blow misses, and the action points and cooldown are spent anyway. A blow aimed at the ground lands where it was aimed and hits whoever stands in its area then.
8. **No hit roll.** Strikes always hit (`hitRoll`: false); only stepping away or dodging avoids them. Crits, block, guard and intercept work as in turns.
9. **Dodge.** A quick dash of 2 hexes (0.25 s) in the walking direction, every 2 seconds. Aimed blows that land during it miss. It costs no action points.

**The AI.** Monsters and companions are played by the same AI as in turns, asked what it would do with a full turn's points: it walks where it wanted to go, then winds up the action when it has the points. Companions keep their rules (D23) and their setups for the player's loadout (D28, D30). Companions step out of painted areas.

- Asked four times a second, it plans with a full turn's action points and at most 2 hexes of movement (it is asked again long before a longer walk would end). A move becomes a walk; an attack or a skill is started as soon as the bar holds its points. While it waits for a dear blow, it does a cheaper one the turn AI also ranks if both fit in one turn's points (a 2-point setup now, the 4-point blow after). Nothing to do: a companion stays within `followDistance` of its leader, anyone else holds and faces the nearest enemy.
- Companions and the leader on autoplay step out of an enemy's painted area to the nearest free hex outside every one (out of the caster's reach for a blow aimed at them); when it is about to land and walking would be too late, they dodge if they can. Monsters neither step out nor dodge. Nobody walks onto painted ground, and nobody breaks off its own windup.
- `pnpm sim --mode action` plays the encounters and parties in real time and prints the win rate, the fight length in seconds and the blows that whiffed.

**Controls** (by physical key, so AZERTY works without remapping).

| Action | Key |
| --- | --- |
| Pause and resume (orders still work while paused) | Space, P or Escape |
| Walk | Z Q S D on AZERTY (W A S D on QWERTY) |
| Aim | Mouse |
| Basic attack the enemy under the pointer; on open ground, walk there | Left click |
| Walk there | Right click |
| Skills 1 to 5, aimed at the pointer (the nearest valid unit for aimed skills); hold to see the area | 1 to 5 (the keys above the letters, no Shift) |
| Dodge | F |
| Add the order to the queue instead of replacing it | Shift + the order |
| Clear the queue and the walk order | Backspace |
| Show the controls | H |

**Real time with pause** [PROPOSAL, Claude, after Guillaume's first playtest: "way too fast", and he wants it to feel like Baldur's Gate or Pillars of Eternity]. Space pauses (the dodge moved to F, next to D on both layouts, since Shift now adds to the queue). Paused, the arena stays in view under a "Paused" banner, and the player still aims and gives orders: they wait in an action queue of up to 3, shown under the arena and as ghost outlines on the ground, and run in order once the fight resumes, each as soon as the character can (not winding up, enough action points; it walks into reach first). An order that can no longer be done is dropped with a sentence. Auto-pause, each a checkbox kept between visits: an enemy starts an area skill that can hurt the party (on), a companion drops below 30% health or goes down (on), the player's character drops below 30% (on), the queue runs out (off); the banner says why ("Paused: Goblin Shaman is casting Fire Wave."). A game speed of 0.5x, 0.75x or 1x sits in the top bar (default 1x, since the pace itself was slowed).

**Readability** [PROPOSAL, Claude, BG3 / DOS2 style]. Every skill being wound up gets a banner with its name over the caster, for the windup and a second after (red for enemies, blue for the party); basic attacks only get the cast bar. An enemy area skill is painted strongly on the ground (red fill, bright outline, pulsing) with a ring that empties and the seconds left ("1.6 s"); an enemy area skill that only helps its own side (a war cry) is shown in amber, without alarm; the party's areas are a lighter blue. An enemy blow aimed at a unit draws a red line from the caster to its target and a mark on it. A ticker over the arena's corner tells the last few casts and lines in words ("Grik winds up Fire Wave").

**Callouts** [PROPOSAL, Claude, from Guillaume's idea of voice lines, text for now]. A character starting a skill that lays a status an ally can exploit says a setup line ("I'm breaking Grik's armour, get them!"), and the one who cashes in answers as its payoff lands ("On it!"). Lines live with the statuses in the data. They show as a speech bubble over the speaker for 2.5 seconds (the newest replaces the speaker's own, two at most at once) and as a quoted log line; a character says at most one setup line every 4 seconds. Turn-based combat writes the same lines in its log. Monsters say nothing.

**Choices to confirm.**

1. Free movement over the hex arena, with reach and areas still counted in hexes (rather than a fully free-form action game with its own shapes). Keeps the content shared; the cost is that areas look like hexes.
2. 3 seconds per turn.
3. Action points as a refilling bar holding one turn's worth.
4. Windups, twice as long for monsters, and aimed blows that miss when the target got out of reach.
5. No hit roll in action combat.
6. A dodge for the player's character, on a 2-second cooldown.
7. The player controls only their character (D21), as in turns; companions are AI.

**Pass 2, after the first playtest (17 Dec 2026).** Slower: a turn lasts 5 seconds, walking is 0.5 hex per second per movement point, windups are 0.3 s + 0.1 s per action point, and a skill over several hexes takes 1 s more (2 s more for monsters) with its pattern locked on the ground, so it can be walked out of. Two monsters got an area attack so that the warning shows up in real fights: the Goblin Chief's Ground Slam (around an adjacent enemy) and the Skeleton Archer's Bone Volley (a patch of ground 4 hexes away). They are in the shared data, so they play in turn-based fights too. Simulated fights now last 20 to 60 seconds; a fragile party (storm-front) loses most fights against archers or a big swarm, where it won before.

**Pass 3, after the second playtest (18 Dec 2026).** Guillaume asked for action points ticking back one per second, walking and windups about 30% slower, and no auto-pause on enemy area attacks now that they have a cast time (keep it when an ally is about to go down).

- **Action points tick back one whole point at a time**: a character gets 1 per second (`rules.action.actionPoints.secondsPerPoint`), a unit with fewer or more points per turn in proportion (a 3-point monster: one every 2 s; Inspired: faster; Stunned: none). The bar shows the next point filling.
- **30% slower**: walking 0.35 hex per second per movement point (was 0.5); windups 0.4 s + 0.13 s per action point (was 0.3 + 0.1), and 1.3 s more for an area skill (was 1). Turns still last 5 s for cooldowns, statuses and damage over time.
- **Auto-pause**: off by default for enemy area attacks (still an option), on when a companion drops low or goes down, and when your character drops low. Saved settings were reset so the new defaults apply.

**Pass 4, after the third playtest (18 Dec 2026).** Guillaume asked whether obstacles block line of sight and ranged attacks, and for walking and attacks another 20% slower.

- **Line of sight** was already enforced in both modes: a wall between two hexes blocks attacks and skills (units do not block). What was missing was telling the player. A refusal now says why ("Mira has no line of sight to Grik: a wall is in the way.", "Firebolt needs a clear line: a wall blocks the way to that hex."), and a target in range behind a wall shows a dashed line up to the wall, the wall crossed out in red and "No line of sight" over the target, in both modes. In action combat, an attack or skill ordered on such a target walks the character round the wall (shortest way, as the AI walks) until the shot is clear, and a blow whose target steps behind a wall during the windup misses ("Grik got behind a wall").
- **20% slower**: walking 0.28 hex per second per movement point (was 0.35); windups 0.5 s + 0.16 s per action point (was 0.4 + 0.13), and 1.6 s more for an area skill (was 1.3).

## Fully action combat (test, D35)

One fight in the fully action direction, played from "Action combat test" on the setup screen, next to the combat above, which has not changed. Every number is in `packages/content/data/brawl.json`; the values are Claude's first proposal, for playtesting.

**The player acts at once.** Free movement, no hexes, no action points. Holding the attack button strings three blows together (a hit lands about 0.1 s after the press). Skills have cooldowns only, cut a plain blow short and may be pressed slightly early. A dodge gets out of anything and blows pass through it. A skill given up before it lands costs nothing.

**The others act seldom.** Monsters take turns: at most two blows on their way to one character and three in all; the rest circle. Every enemy blow shows where it will land and stops turning with its target shortly before it falls, so stepping aside works. Shots stop at the first body in their way, so standing in front of somebody protects them.

**Companions weigh the situation.** A few times a second each companion scores what it could do and does what scores best, with some chance in it:

- take on enemies nobody holds, away from the player's own fight;
- stand by an ally with enemies on them;
- stand guard over an ally in a long spell;
- heal;
- begin a long spell when it would catch enough enemies and nobody is on the caster;
- when a big blow is coming: get out of its reach, get behind a shield if that is nearer, or hold the shield if others would have trouble getting out.

Each companion gives these its own weights (`weights`), says what it takes on, and sees what the others are about. Nothing knows about "moments": they are only counted, in simulation.

**Combos.** When the player lays a status a companion can use, a companion may follow up, at most once every 7 s. A companion opens an enemy for the player at most once every 20 s: the player's skill that pays off on it is ready at once and lights up for 6 s.

**Heard, not watched.** Companions speak their lines aloud, each in a voice of their own and from where they stand, so that the player can follow them without looking: what they take on, whom they help, that a shield is up, that a spell needs time. They also call out when they are in trouble (below 35% health, once until they recover) and when somebody goes down. Besides voices, only skills make a sound (Guillaume, 23 Dec 2026): sword slashes and spells, realistic and in a fantasy anime style, never cartoonish. Ordinary attacks of companions and monsters, dodges, hits taken and signals are silent. The first sounds, for the sword, the shield, the bow, healing and Cinderfall, are to be judged by Guillaume and then set the style for the rest. The player's own are the loudest, and all of them step back while somebody speaks. Voices and effects have a volume each. No line names a party member, since who is in the party depends on the run (Guillaume, 23 Dec 2026); lines that do are for companions who are related, and would be written as such.

**What the simulation says** (`pnpm sim:brawl --seeds 12`, autoplay): a goblin raid lasts 70 to 90 s. With a mage in the party, a spell is guarded against enemies in about 5 to 8 fights out of 10; a second front of 5 s or more forms one to three times; with a shield bearer, two or more characters stand behind the shield for about 2 to 4 big blows in 10, and for half or more of them in the chief's hall. With a shield bearer (the only one who opens so far), companions' own openings come up once or twice a fight.

**Left out of the test:** skill levels, mana and job resources, other leaders than Brakk, companions' other skills, terrain, elites. Gear counts through damage, armour, stats and on-hit effects.
