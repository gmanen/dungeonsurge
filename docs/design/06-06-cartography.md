# 6.6 Cartography (the main character's craft)

_Guillaume considers this the most innovative system in the game. This section turns the scattered mentions in the original into one design, keeping all of his ideas, and lists what still needs deciding._

## Fantasy and purpose

The main character is an adventurer-cartographer: the person who turns a dungeon that keeps changing into knowledge that can be used, sold and shaped. Cartography gives the player three things:

1. **Control:** plan targeted runs (farm a material, hunt a boss) instead of always walking into the unknown.
2. **Income and reputation:** maps are a product to use, sell, and (async) share.
3. **Authorship:** customised maps let the player design challenges for others (async) or for themselves.

It is balanced by the living dungeon: unmapped and freshly surged areas hold exclusive rewards, and surges make maps go out of date.

## 1. Surveying (during a run)

- Rooms the party walks through are recorded automatically at a basic level (layout only).
- The main character can **survey** a room to record more detail: monsters, traps, resources, hidden passages found. Surveying costs something (out-of-combat time, supplies such as ink and parchment), so it is a choice. [Q11]
- Only the main character can survey, so bringing them along matters, and keeping them alive protects the run's survey data (with D2, survey data is part of the loot at risk until the party leaves).

## 2. Making a map (in town)

- Between runs, the player turns survey data into a **map**. Mapping requires significant resources (from the original), supplied partly by companions' professions.
- A map covers a **limited number of rooms and corridors**, so the player picks the key areas. Cartography level raises the limit and the detail.
- Maps record when they were made. As the dungeon evolves, a map's **freshness** drops; when a surge hits, the map item gets a mention that it was made before the surge and is mostly obsolete (D15). [Q12]

_As built, a first step, to confirm:_ at the adventurers' guild the player makes survey kits, route maps (show the rooms on the way to the boss) and treasure maps (show the rooms with an unopened chest) from parchment, ink and rooms surveyed in earlier runs. A map is used up when it is laid out in a run. This settles nothing about Q13. Recipes are data (`recipes.json`).

## 3. What a map is: guide or instance [Q13]

The original's ideas imply two different things, and this is the key choice for the system:

- **A. Guide.** The map is an overlay on the live dungeon: it shows layout, enemies and resources and lets you start at its entrance, but the live dungeon may have changed since.
- **B. Instance.** The map is a playable snapshot of a region: running a map plays that recorded layout, with the creator's customisations. The live dungeon stays where discovery and new content happen.

_Recommendation: B, instance._ Customising maps (upgrade monsters, add traps, hide passages), rewarding the creator when others run it, and "the game suggests maps that match your objective" all only work if a map is a fixed thing you can play. It also makes maps easy to share asynchronously: a map is just data (seed plus edits) that another player's game can load. The live dungeon keeps the original's promise of discovery: exclusive rewards and events only happen in unmapped or newly changed areas. With rooms generated per run (6.5), a map is also the only way to return to a layout you liked.

## 4. Using maps

- Before a run, the player picks an objective (gather a material, defeat a boss, find hidden passages) and the game suggests matching maps (from the original).
- Map runs are the **safe, targeted** option: known layout, known rewards, shorter. Live runs are the **risky, discovery** option: new rooms to survey, exclusive rewards, surges.
- Map runs still feed the clock (D3), XP and materials, but not survey data for new maps (nothing new to survey). [Q12]

## 5. Customising maps

- The creator can upgrade monsters, add traps and hide passages (from the original).
- Proposal: each map has a **challenge budget** set by cartography level; each modification spends budget and raises the map's reward tier, so harder maps pay more.
- Proposal: a creator must **clear their own customised map** before it can be shared or sold, which prevents impossible maps.
- Creator rewards [Q8]: the original has two versions (reward when runners succeed, or when the challenges "challenge players successfully"). Recommended: the creator earns a royalty when runners clear the map, with a bonus scaled by the challenge spent, so the incentive is fun-but-hard maps rather than traps.

## 6. Selling and sharing

- **Single-player:** keep maps for yourself, or sell them to a cartographers' guild or townsfolk in town for gold and reputation.
- **Async:** list maps on a market or map board; other players run them; creators get royalties and ratings. Map trading is recommended as the first async feature (Q10).

## 7. Progression

- Cartography XP from surveying new rooms, making maps, and (async) other players clearing your maps.
- Levels raise map size, detail, challenge budget and unlock map types (for example regional maps, boss maps, shortcut maps that unlock an entrance). [GAP] Does cartography have its own skill tree like jobs?

## 8. Links to other systems

- **Surges:** make maps of a region outdated, which keeps demand for fresh maps and pushes players back into the live dungeon. A surge could even be what reveals new map-worthy content.
- **Entrances and shortcuts:** some are discovered by mapping a region thoroughly.
- **Monster evolution (async):** monsters that defeat many adventurers grow stronger; in map instances this could apply per map, making popular maps harder over time.
- **Economy:** maps are a product and a gold sink (mapping costs).

## Open questions for cartography

- [Q11] Surveying cost: time, supplies, or a mini-game? Should combat interrupt it?
- [Q12] What happens to an outdated map: unusable, still runnable as a "historical" instance with lower rewards, or updatable by re-surveying?
- [Q13] Guide or instance (recommendation: instance).
- Can the main character's job choices boost cartography (for example a scout-type job surveys faster)?
- Single-player value: is the guild market enough to make map-making rewarding before async exists?
