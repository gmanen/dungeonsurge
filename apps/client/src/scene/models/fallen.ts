/**
 * What is left of adventurers who did not come back, and what the hall of
 * whoever saw to that is told by. The shapes are made in tools/props/fallen.py.
 */
import { candle, stones, type PropModel } from "./scenery.ts";

export const FALLEN: Readonly<Record<string, PropModel>> = {
  /** Somebody who died here, under their own cloak, a candle at their head. Nothing of them is to be seen. */
  "cloaked-friend": {
    angled: 1.1,
    flames: [{ at: [-0.52, 0.17, -0.74], size: 0.34 }],
    build(b) {
      b.worn("cloaked-friend");
      candle(b, -0.52, 0, -0.74, 0.13);
    },
  },
  /** One guild card on the floor, scratched. */
  "fallen-card": { build: (b) => void b.worn("fallen-card") },
  /** Packs and shields of more than one party. */
  "packs-heap": { wall: true, build: (b) => void b.worn("packs-heap") },
  /** Where a hammer has come down before. One walks on it. */
  "struck-floor": {
    build(b) {
      b.worn("struck-floor");
      stones(b, 9, 1, 0.035, 5561);
    },
  },
  /** Belts, a satchel, and a cord of guild cards, on the pegs of a frame. */
  "strap-hooks": {
    wall: true,
    build(b) {
      b.worn("strap-hooks");
      b.worn("card-cord", { at: [-0.04, 1.555, -0.11] });
    },
  },
};
