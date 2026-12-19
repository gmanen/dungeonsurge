/**
 * The map work's functions (api.ts, "Map": generation, walking, sight and
 * light), as the run rules reach them: every run module imports them from
 * here, so that tests on hand-made maps can stand in for them in one place
 * (test/run/sight.ts).
 */
export { generateDungeon, isWalkable, litHexes, seesHex, visibleHexes } from "./api.ts";
