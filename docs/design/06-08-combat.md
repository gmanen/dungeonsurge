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
- **Loadout limit.** Characters equip a limited number of active skills from any of their trees (for example 6 slots), plus passives. Keeps choices meaningful and turns readable. Since everything carries over (D7), this limits what is equipped for a run, not what is learned. Decided: 5 active skills for now (D20).
- **Gear grants verbs, not just numbers.** Weapon type sets basic actions (a spear reaches two hexes, a shield gives a block reaction, a bow needs line of sight). Materials add effects that interact with job mechanics (copper adds bleed, iron adds push, a fire material leaves burning ground).
- **Synergies across characters** (from the original): one character's effects set up another's (burning ground exploited by the Warrior).
- **Reactions and cooldowns** (from the original) stay.
- **Environment** (from the original): destructible cover, traps, interactive objects.

[GAP] Stats, damage formula, status effects and crowd control types, enemy AI and boss design are undefined. [GAP] Simultaneous planning versus initiative: with model A, use individual initiative for the prototype.
