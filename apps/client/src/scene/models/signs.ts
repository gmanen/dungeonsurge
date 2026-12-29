/**
 * What gives hidden things away (props.json `hidden.signs`): small, flat, and nothing one would stop at without
 * wondering. Each points along +z at what it belongs to.
 */
import { ball, cone, put, scatter, tube, type Triple } from "../shapes.ts";
import { rope } from "./craft.ts";
import {
  chunk,
  stain,
  stones,
  WARM_STONE,
  type PropModel,
  type SceneryBuilder,
} from "./scenery.ts";

const flat = (build: (b: SceneryBuilder) => void): PropModel => ({ flat: true, build });

/** A dead rat on its side, its nose along +z before it is turned. */
function rat(b: SceneryBuilder, x: number, z: number, turn: number, color: string): void {
  const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
  const to = (u: number, y: number, w: number): Triple => [
    x + u * cos + w * sin,
    y,
    z - u * sin + w * cos,
  ];
  const ground: Triple = [0, turn, 0];
  b.add("cloth", put(ball(0.1, 12), { scale: [0.8, 0.6, 1.5] }), color, {
    at: to(0, 0.055, 0),
    turn: ground,
  });
  b.add("cloth", put(cone(0.06, 0.15, 9), { turn: [Math.PI / 2, 0, 0] }), color, {
    at: to(0.01, 0.045, 0.19),
    turn: ground,
  });
  b.add("cloth", put(ball(0.026, 8), { scale: [1, 0.4, 1] }), "#a07a70", {
    at: to(-0.045, 0.075, 0.14),
  });
  b.add(
    "plain",
    rope(
      [to(0, 0.04, -0.13), to(0.06, 0.02, -0.22), to(0.02, 0.012, -0.32), to(0.1, 0.01, -0.4)],
      0.011,
    ),
    "#a07a70",
  );
  // Its feet stick out.
  for (const w of [-0.08, 0.07])
    b.add(
      "plain",
      rope([to(0.06, 0.04, w), to(0.12, 0.05, w + 0.02), to(0.15, 0.03, w + 0.03)], 0.008),
      "#a07a70",
    );
}

export const SIGNS: Readonly<Record<string, PropModel>> = {
  // --- of a way behind a wall ---
  "leaning-flame": {
    build(b) {
      stain(b, [0.02, 0.008, 0], [0.17, 0, 0], [0, 0, 0.15], "#cfc2a0");
      b.add("plain", put(ball(0.09, 10), { scale: [1.15, 0.3, 1] }), "#d9cca8", {
        at: [0, 0.02, 0],
      });
      b.add("plain", tube(0.05, 0.06, 0.17, 10), "#e2d6b4", { at: [0, 0.1, 0] });
      b.add("plain", tube(0.006, 0.006, 0.04, 5), "#2a2220", {
        at: [0, 0.2, -0.004],
        turn: [-0.5, 0, 0],
      });
      // The draught comes from +z and pushes it the other way.
      b.add("glow", put(cone(0.032, 0.17, 8), { scale: [0.8, 1, 1] }), "#ffb347", {
        at: [0, 0.255, -0.065],
        turn: [-0.95, 0, 0],
      });
      b.add("glow", ball(0.026, 8), "#ffe2a0", { at: [0, 0.225, -0.022] });
    },
  },
  "trodden-floor": flat((b) => {
    stain(b, [0, 0.006, 0.05], [0.5, 0, 0], [0, 0, 0.95], "#2f2723", [0, 1, 0], "shade");
    // Scuffed by many soles, all one way.
    for (let i = 0; i < 13; i++) {
      const long = 0.14 + scatter(i, 965) * 0.16;
      stain(
        b,
        [(scatter(i, 966) - 0.5) * 0.62, 0.009, (scatter(i, 967) - 0.45) * 1.4],
        [0.05 + scatter(i, 968) * 0.03, 0, 0],
        [(scatter(i, 969) - 0.5) * 0.06, 0, long],
        i % 3 ? "#c2b3a0" : "#2b2320",
      );
    }
  }),
  footprints: flat((b) => {
    for (let i = 0; i < 4; i++) {
      const side = i % 2 ? 1 : -1;
      const z = -0.62 + i * 0.4;
      const x = side * 0.15 + (scatter(i, 971) - 0.5) * 0.05;
      const out = side * 0.03;
      // The edges of a stain fade: it looks smaller than it is.
      for (const y of [0.008, 0.01]) {
        stain(b, [x + out, y, z + 0.09], [0.1, 0, 0], [out, 0, 0.17], "#1d1715");
        stain(b, [x, y, z - 0.12], [0.08, 0, 0], [0, 0, 0.08], "#1d1715");
      }
    }
  }),
  "lost-coins": flat((b) => {
    for (let i = 0; i < 6; i++)
      b.add("iron", tube(0.042, 0.042, 0.01, 14), i % 3 ? "#d9a53c" : "#b9bcc4", {
        at: [(scatter(i, 972) - 0.5) * 0.34, 0.014, -0.55 + i * 0.22 + scatter(i, 973) * 0.08],
        turn: [scatter(i, 974) * 0.14, 0, scatter(i, 975) * 0.14],
      });
  }),
  // --- of a trap ---
  "old-needles": flat((b) => {
    for (let i = 0; i < 8; i++)
      b.add("iron", cone(0.012, 0.2, 5), i % 3 ? "#8a5f45" : "#b9bcc4", {
        at: [(scatter(i, 976) - 0.5) * 1.1, 0.02, (scatter(i, 977) - 0.5) * 1.1],
        turn: [Math.PI / 2, 0, scatter(i, 978) * 6.28],
      });
  }),
  "rust-stains": flat((b) => {
    stain(b, [0.05, 0.008, 0.2], [0.3, 0, 0.05], [-0.05, 0, 0.26], "#6b3f28");
    stain(b, [-0.08, 0.009, -0.25], [0.1, 0, 0], [0.04, 0, 0.36], "#6b3f28");
    stain(b, [0.34, 0.009, -0.2], [0.07, 0, 0], [0, 0, 0.08], "#6b3f28");
  }),
  "scorched-floor": flat((b) => {
    stain(b, [0, 0.006, 0.25], [0.62, 0, 0], [0, 0, 0.6], "#1c1614");
    stain(b, [0.12, 0.008, -0.2], [0.26, 0, 0.04], [-0.06, 0, 0.55], "#1c1614");
    stain(b, [-0.3, 0.009, -0.1], [0.14, 0, 0], [0.03, 0, 0.42], "#120e0d");
  }),
  "ceiling-stones": flat((b) => {
    stain(b, [0, 0.007, 0], [0.6, 0, 0], [0, 0, 0.52], "#c2b3a0");
    for (let i = 0; i < 3; i++)
      b.add("stone", chunk(980 + i), WARM_STONE, {
        at: [(scatter(i, 981) - 0.5) * 0.7, 0.05, (scatter(i, 982) - 0.5) * 0.7],
        turn: [scatter(i, 983) * 3, scatter(i, 984) * 6, 0],
        scale: 0.15 + scatter(i, 985) * 0.08,
      });
    stones(b, 10, 0.6, 0.05, 986);
  }),
  "scratched-floor": flat((b) => {
    b.add("plain", tube(0.011, 0.011, 1.6, 4), "#2a2220", {
      at: [0, 0.004, 0],
      turn: [Math.PI / 2, 0, 0],
    });
    // Where it bit deeper, the stone is pale.
    stain(b, [0.02, 0.007, 0.3], [0.05, 0, 0], [0, 0, 0.42], "#c2b3a0");
  }),
  "dead-rats": flat((b) => {
    rat(b, -0.25, 0.1, 0.9, "#5b4c42");
    rat(b, 0.3, -0.22, -2.2, "#6e6259");
  }),
};
