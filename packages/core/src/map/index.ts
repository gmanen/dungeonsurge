/**
 * The dungeon map of a run (M2, second design): generation, sight and light,
 * walking. Pure geometry on world hexes; see docs/architecture.md, "Dungeon map".
 */
export { generateDungeon } from "./generate.ts";
export { isWalkable, seesHex, litHexes, visibleHexes, memberHexes } from "./sight.ts";
export {
  mapBounds,
  roomAt,
  corridorHexes,
  wallHexes,
  propAt,
  walkPath,
  type MapBounds,
} from "./query.ts";
