/**
 * What tells the rooms of the Market cellars apart, each by its outline and one
 * bright spot. The shapes are made in tools/props/cellars.py.
 */
import { candle, type PropModel } from "./scenery.ts";

export const CELLARS: Readonly<Record<string, PropModel>> = {
  /** Half the market's missing goods, with a goose in a cage that minds. */
  "stolen-goods": { wall: true, build: (b) => void b.worn("stolen-goods") },
  /** Bread, bowls, a jug, and knives left standing in the wood. */
  "set-table": {
    flames: [{ at: [-0.6, 0.945, 0.02], size: 0.5 }],
    build(b) {
      b.worn("set-table");
      candle(b, -0.6, 0.72, 0.02, 0.16);
    },
  },
  /** One is slit open: the grain runs out over the floor. */
  "grain-sacks": { wall: true, build: (b) => void b.worn("grain-sacks") },
  /** Hams, garlic, sausages and a pot, out of reach of the rats. */
  "hanging-stores": { wall: true, build: (b) => void b.worn("hanging-stores") },
  /** One is open, and whoever lived in it sits before the bowl. */
  "rat-cages": { wall: true, build: (b) => void b.worn("rat-cages") },
  /** A bricked-up doorway, knocked through from the other side. */
  "broken-wall": { wall: true, build: (b) => void b.worn("broken-wall") },
};
