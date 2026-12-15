# 10. Open design questions

Ordered by how much they block other work. Recommendations are suggestions to react to, not decisions.

## Q1. Single-player, or asynchronous multiplayer? [DECIDED D1]

Single-player first, async as soon as possible after. See section 5.

## Q2. Combat model (open, reworked)

Choose the model that best makes crafting, gear and accumulated job trees impactful. Options and analysis in 6.8. *Recommendation: turn-based tactics on a hex grid, the player controlling one character and the AI the companions (D21), with a Gloomhaven-style card variant tested later.* Best confirmed by the combat prototype (section 12, step 3).

## Q3. Failure, death and run end [DECIDED D2]

Extraction-style runs plus injuries. See 6.7.

## Q4. What is the game's clock? [DECIDED D3]

Per run, scaled by each run's length and difficulty. See 6.3 and 6.7.

## Q5. Main character's craft [DECIDED D4]

Cartography. See 6.6.

## Q6. What carries over on a job change? [DECIDED D7]

Everything carries over, with skill evolution (6.1). *Still open:* with every skill kept, is a loadout limit on active skills in combat (6.8) still wanted to keep turns readable?

## Q7. Persistence of the dungeon

*Direction (Guillaume, not final): a persistent global map of biome territories and gates, with rooms generated per run and maps capturing layouts worth revisiting. See 6.5. Still open: what else persists per territory between runs.*

## Q8. Rewards for customised maps (async)

Should creators be rewarded for fair challenges (runners succeed) or for hard ones (runners fail)? *Recommendation: reward when runners succeed against the added challenges,* otherwise map trading becomes trapping buyers. See 6.6.

## Q9. Visual approach

- **A.** Full 3D: realistic-style environment with anime-style (toon-shaded) 3D characters. Guillaume's current preference. Main costs are character models, rigging and animation, so where assets come from (kits, AI-assisted, commissioned) matters.
- **B.** Simpler fallback: stylised low-poly 3D throughout, or 2D. Cheaper and easier to produce with agents.

*Recommendation: defer.* Prototype with greybox shapes and placeholder sprites; do a short art test once combat is fun. For A, the web client would move from PixiJS to Three.js or Babylon.js when the art test starts; a fixed or limited camera keeps it simpler.

## Q10. Which async feature comes first?

Options: map sharing; global market; shared live dungeon. *Recommendation: map sharing,* since it is the most original system, works with few players, and a map is just data (seed plus edits). The global market needs a population and careful economy balance; a shared live dungeon needs a persistent server.

## Q11 to Q13. Cartography details

Surveying cost (Q11), what happens to outdated maps (Q12), and whether a map is a guide or a playable instance (Q13, recommendation: instance). See the end of 6.6.

## Q14. Stats: which ones, and where do they come from?

Options for the source: mainly gear; per-job bonuses earned with job points; or both. A six-stat set (STR, DEX, AGI, CON, INT, SPI) is proposed in 6.1. *Recommendation: both,* with jobs giving a modest base and gear giving most of the power, so crafting stays central.

## Smaller questions to answer during prototyping

- Target run length (suggest 20 to 40 minutes) and number of fights per run.
- First sample content: the 4 first jobs with signature mechanics, 4 skills each, 6 monsters, 1 biome, 1 profession.
- Setting and tone: why does a town sit on a surging dungeon?
- Is there a base character level separate from job level?
- Roster size limit and how companions are dismissed.
