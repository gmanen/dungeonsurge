/** The arch that carries a wall over an opening one hex wide: over recesses, and round the doors in a wall. */
import { box, scatter } from "../shapes.ts";
import { chunk, PALE, sheet, STONE, WARM_STONE, type SceneryBuilder } from "./scenery.ts";

/** Half as wide as its opening, and how far out the face of the wall is. */
export const HALF = 0.8;
export const FACE = 0.7;

/**
 * A wall this high carried over a way through it, or over a recess, by an arch, dark between and behind its stones.
 * `spring`: how high up it begins to bend.
 */
export function archIn(b: SceneryBuilder, high: number, spring: number): void {
  const wide = 1.12;
  const dark = "#1a1315";
  // The mortar: from the arch's edge up to the wall's.
  const n = 16;
  const rim = (i: number): [number, number] => {
    const a = (i / n) * Math.PI;
    return [Math.cos(a) * (HALF + 0.1), spring + Math.sin(a) * (HALF + 0.1)];
  };
  const z = FACE - 0.05;
  const deep = z - 0.4;
  for (let i = 0; i < n; i++) {
    const [ax, ay] = rim(i);
    const [bx, by] = rim(i + 1);
    const face = [
      [ax, ay, z],
      [bx, by, z],
      [bx, high, z],
      [ax, ay, z],
      [bx, high, z],
      [ax, high, z],
    ] as const;
    b.add("plain", sheet(face, [0, 0, 1]), dark);
    // Its underside, back into the wall.
    const under = [
      [ax, ay, z],
      [bx, by, z],
      [bx, by, deep],
      [ax, ay, z],
      [bx, by, deep],
      [ax, ay, deep],
    ] as const;
    b.add("plain", sheet(under, [0, -1, 0]), "#4a3c36");
  }
  const block = (x0: number, x1: number, y0: number, y1: number, salt: number): void => {
    if (x1 - x0 < 0.07 || y1 - y0 < 0.05) return;
    const tone = [WARM_STONE, STONE, WARM_STONE, PALE][
      Math.floor(scatter(salt, 971) * 4)
    ] as string;
    b.add("stone", box(x1 - x0 - 0.016, y1 - y0 - 0.016, 0.3), tone, {
      at: [(x0 + x1) / 2, (y0 + y1) / 2, FACE - 0.14 + scatter(salt, 972) * 0.035],
    });
  };
  const course = 0.4;
  for (let row = 0; row * course < high - 0.17; row++) {
    const y0 = row * course;
    const y1 = Math.min(high - 0.17, y0 + course);
    // They run in under the ring of the arch, but not into its opening.
    const across = (r: number, y: number) =>
      Math.sqrt(Math.max(0, r * r - Math.max(0, y - spring) ** 2));
    const inside =
      y1 < spring + 0.3 ? HALF - 0.02 : Math.max(across(HALF + 0.06, y0), across(HALF + 0.22, y1));
    if (inside > 0) {
      block(-wide, -inside, y0, y1, row * 3);
      block(inside, wide, y0, y1, row * 3 + 1);
      continue;
    }
    const cut = -0.35 + scatter(row, 973) * 0.7;
    const from = row % 2 ? -wide : -wide + 0.3;
    block(-wide, from, y0, y1, row * 3 + 2);
    block(from, cut, y0, y1, row * 3);
    block(cut, wide, y0, y1, row * 3 + 1);
  }
  for (let i = 0; i < 11; i++) {
    const a = ((i + 0.5) / 11) * Math.PI;
    const key = i === 5;
    const r = HALF + 0.17 - (i === 7 ? 0.035 : 0);
    const wedge = box(((HALF + 0.17) * Math.PI) / 11 - 0.015, key ? 0.44 : 0.34, key ? 0.5 : 0.42);
    b.add("stone", wedge, i % 2 ? STONE : PALE, {
      at: [Math.cos(a) * r, spring + Math.sin(a) * r, FACE - 0.02],
      turn: [0, 0, a - Math.PI / 2],
    });
  }
  for (const [x, w] of [
    [-0.74, 0.74],
    [0.02, 0.76],
    [0.76, 0.7],
  ] as const)
    b.add("stone", box(w, 0.17, 0.44), PALE, { at: [x, high - 0.085, FACE - 0.12] });
  // Over the recess lies the rock.
  b.add("plain", box(wide * 2, 0.04, 1.7), "#0c090b", { at: [0, high - 0.12, FACE - 1.1] });
  for (let i = 0; i < 26; i++)
    b.add("stone", chunk(980 + i), i % 3 ? "#2b2526" : "#393130", {
      at: [
        (((i * 5) % 13) / 12 - 0.5) * wide * 1.8 + (scatter(i, 981) - 0.5) * 0.15,
        high - 0.13,
        FACE - 0.42 - scatter(i, 982) * 1.35,
      ],
      turn: [scatter(i, 983) * 3, scatter(i, 984) * 6, 0],
      scale: 0.5 + scatter(i, 985) * 0.35,
    });
}
