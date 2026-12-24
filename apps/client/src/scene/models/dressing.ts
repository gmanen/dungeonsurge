/** What the client adds to a place by itself, by the names a biome's `look` calls it (biomes.json). */
import { BAYS, FLOOR_DRESSING, FLOOR_MIDDLES, WALL_DRESSING } from "./props.ts";
import type { PropModel } from "./scenery.ts";
import { JAMB_STUMPS, LITTER, SILLS, WALL_FOOT, WALL_TOPS, WALL_WEAR } from "./wear.ts";

const [high, low] = JAMB_STUMPS;
const [left, right, middle] = SILLS;

export const DRESSING: Readonly<Record<string, PropModel | undefined>> = {
  ...WALL_DRESSING,
  ...WALL_WEAR,
  ...WALL_TOPS,
  ...LITTER,
  ...WALL_FOOT,
  ...FLOOR_DRESSING,
  ...FLOOR_MIDDLES,
  ...BAYS,
  "stump-high": high,
  "stump-low": low,
  "sill-left": left,
  "sill-right": right,
  "sill-middle": middle,
};
