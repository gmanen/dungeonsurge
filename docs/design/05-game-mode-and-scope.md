# 5. Game mode and scope

[DECIDED D1] Single-player for early prototypes and possibly the first version; asynchronous multiplayer as soon as possible after that. The async features in this document (global market, shared and customised maps, a dungeon shaped by many players) stay in the design, marked *(async)*. To keep that path cheap:

- All game state (dungeon regions, maps, items, roster) is serialisable data.
- The rules are deterministic from a seed, so a server can re-run and validate a run with the same code.
- Single-player stand-ins are designed explicitly: a simulated town market in place of the global market, and the player's own maps (plus possibly guild-provided maps) in place of other players' maps.

**First async feature:** recommended to be map sharing (6.6), because it is the most original system and needs less player population and balancing than a global market. [Q10]

Direction (not final): a two-level dungeon (6.5). A small global map of biome territories and gates is shared; rooms are generated per run. This keeps the shared part light for a server while each run's layout stays local. [Q7]
