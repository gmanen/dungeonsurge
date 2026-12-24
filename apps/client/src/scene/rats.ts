/**
 * A rat here and there. It sits by some crate in a room without monsters and,
 * as soon as somebody comes near with a light, runs to hide under something
 * else. Only drawn: it is in no rule, and small and plain enough not to be
 * taken for an enemy. While there is a fight, none is to be seen.
 */
import { hexFromKey, hexKey, hexNeighbors, type Hex, type HexKey } from "@dungeonsurge/core";
import { InstancedMesh, Matrix4, Quaternion, Vector3, type Material } from "three";
import { hexToPixel, type Point } from "../layout.ts";
import { AWAY } from "./iso.ts";
import { SceneryBuilder } from "./models/scenery.ts";
import { ball, scatter, tube } from "./shapes.ts";

/** What a rat can vanish under: solid all round, down to the floor. */
export const COVER: ReadonlySet<string> = new Set([
  "crate-stack",
  "crate",
  "barrel",
  "sack",
  "urns",
  "sarcophagus",
  "wood-pile",
  "rubble",
  "fallen-bookcase",
  "bookcase",
  "statue",
]);

/** In how many of the rooms where one could live there is one. */
const SHARE = 0.4;
/** The most hexes it runs over in the open. */
const FARTHEST = 6;

/** Where a rat sits and how it runs (scene units): both ends are under something. */
export interface RatRun {
  /** The hex it sits on. */
  hex: HexKey;
  /** From under the one thing, over where it sits (the second point), to under the other. */
  way: Point[];
}

/** The rats of a place: one in a room at most, always the same ones. */
export function ratRuns(
  rooms: ReadonlyArray<ReadonlySet<HexKey>>,
  props: ReadonlyArray<{ model: string; hex: Hex }>,
): RatRun[] {
  const taken = new Map(props.map((p) => [hexKey(p.hex), p.model]));
  return rooms.flatMap((room) => {
    const covers = [...room].filter((key) => COVER.has(taken.get(key) ?? "")).sort();
    if (covers.length < 2) return [];
    const { q, r } = hexFromKey(covers[0]!);
    if (scatter(q, r, 1301) > SHARE) return [];
    const free = (key: HexKey) => room.has(key) && !taken.has(key);
    const runs = covers.flatMap((from) => runFrom(from, covers, free) ?? []);
    return runs.length > 0 ? [runs[Math.floor(scatter(q, r, 1302) * runs.length)]!] : [];
  });
}

/** Out from under one cover over free floor, until next to another one. */
function runFrom(
  from: HexKey,
  covers: readonly HexKey[],
  free: (key: HexKey) => boolean,
): RatRun | null {
  const home = hexToPixel(hexFromKey(from), 1);
  // It sits on the side the camera sees.
  const before = new Map<HexKey, HexKey>();
  let edge = hexNeighbors(hexFromKey(from))
    .filter((h) => {
      const at = hexToPixel(h, 1);
      return free(hexKey(h)) && (at.x - home.x) * AWAY.x + (at.y - home.y) * AWAY.y < 0.1;
    })
    .map(hexKey);
  for (const key of edge) before.set(key, from);
  for (let steps = 1; steps <= FARTHEST; steps++) {
    const further: HexKey[] = [];
    for (const key of edge)
      for (const n of hexNeighbors(hexFromKey(key)).map(hexKey)) {
        if (n === from || before.has(n)) continue;
        // Not into what stands right beside it: there would be nothing to see.
        if (steps > 1 && covers.includes(n)) {
          const keys = [n];
          for (let k = key; k !== from; k = before.get(k)!) keys.unshift(k);
          const way = [from, ...keys].map((k) => hexToPixel(hexFromKey(k), 1));
          // It sits close to its cover, not out in the middle.
          const [a, b] = [way[0]!, way[1]!];
          way[1] = { x: a.x + (b.x - a.x) * 0.62, y: a.y + (b.y - a.y) * 0.62 };
          return { hex: keys[0]!, way };
        }
        if (!free(n)) continue;
        before.set(n, key);
        further.push(n);
      }
    edge = further;
  }
  return null;
}

/** How large it is drawn: larger than life, or nobody would see it. */
const SIZE = 1.45;
/** Scene units a second. */
const SPEED = 4.6;
/** How near somebody comes until it runs. */
const SHY = 3.3;

/** What the view says each frame. */
export interface RatFrame {
  visible: ReadonlySet<HexKey>;
  /** Where the party's people are (scene units). */
  people: readonly Point[];
  /** A fight, or an enemy in sight. */
  danger: boolean;
}

interface Living {
  run: RatRun;
  state: "unseen" | "sits" | "runs" | "gone";
  /** The points it still runs to. */
  left: Point[];
  at: Point;
  angle: number;
}

/** Which way it runs: to the other cover, or back under its own where that way leads towards whoever comes. */
export function escape({ way }: RatRun, from: Point): Point[] {
  const [home, sits, next] = way as [Point, Point, Point];
  const towards =
    (next.x - sits.x) * (from.x - sits.x) + (next.y - sits.y) * (from.y - sits.y) >
    0.5 *
      Math.hypot(next.x - sits.x, next.y - sits.y) *
      Math.hypot(from.x - sits.x, from.y - sits.y);
  return towards ? [home] : way.slice(2);
}

/** `material`: the one of plain painted things. */
export function createRats(runs: readonly RatRun[], material: Material) {
  const b = new SceneryBuilder();
  const fur = "#85705e";
  b.add("plain", ball(0.09, 10), fur, { at: [0, 0.075, 0], scale: [0.8, 0.78, 1.35] });
  b.add("plain", ball(0.055, 10), fur, { at: [0, 0.08, 0.14], scale: [0.8, 0.8, 1.3] });
  for (const x of [-0.032, 0.032])
    b.add("plain", ball(0.024, 8), "#8a766c", { at: [x, 0.125, 0.115], scale: [1, 1, 0.4] });
  b.add("plain", tube(0.004, 0.013, 0.26, 5), "#86736a", {
    at: [0.015, 0.03, -0.23],
    turn: [-Math.PI / 2, 0, 0.12],
  });
  const mesh = new InstancedMesh(b.build().plain!, material, Math.max(1, runs.length));
  mesh.count = 0;
  mesh.frustumCulled = false;
  const rats = runs.map((run): Living => {
    const [home, sits, next] = run.way as [Point, Point, Point];
    // Half turned away from its cover, along the wall.
    const angle = Math.atan2(next.x - home.x, next.y - home.y) + 0.8;
    return { run, state: "unseen", left: [], at: { ...sits }, angle };
  });
  const [m, q, up, place, size] = [
    new Matrix4(),
    new Quaternion(),
    new Vector3(0, 1, 0),
    new Vector3(),
    new Vector3(),
  ];
  let clock = 0;
  return {
    mesh,
    /** How many are in the open, for tests. */
    get out() {
      return mesh.count;
    },
    update(seconds: number, frame: RatFrame): void {
      clock += seconds;
      mesh.count = 0;
      for (const rat of rats) {
        if (rat.state === "gone") continue;
        const seen = frame.visible.has(rat.run.hex);
        // Where there are enemies, there never was one.
        if (frame.danger && (seen || rat.state !== "unseen")) {
          rat.state = "gone";
          continue;
        }
        if (rat.state === "unseen" && seen) rat.state = "sits";
        if (rat.state === "sits") {
          const near = frame.people.find((p) => Math.hypot(p.x - rat.at.x, p.y - rat.at.y) < SHY);
          if (near) {
            rat.state = "runs";
            rat.left = escape(rat.run, near);
          }
        }
        if (rat.state === "runs") {
          let step = SPEED * seconds;
          while (step > 0 && rat.left.length > 0) {
            const to = rat.left[0]!;
            const far = Math.hypot(to.x - rat.at.x, to.y - rat.at.y);
            if (far > 0.01) rat.angle = Math.atan2(to.x - rat.at.x, to.y - rat.at.y);
            const k = far > step ? step / far : 1;
            rat.at.x += (to.x - rat.at.x) * k;
            rat.at.y += (to.y - rat.at.y) * k;
            step -= far;
            if (k === 1) rat.left.shift();
          }
          if (rat.left.length === 0) {
            rat.state = "gone";
            continue;
          }
        }
        if (rat.state === "unseen") continue;
        const running = rat.state === "runs";
        // It bounds when it runs, and sniffs when it sits.
        const hop = running ? Math.abs(Math.sin(clock * 21)) * 0.05 : 0;
        const breath = running
          ? 0
          : Math.sin(clock * 9) * 0.03 * Math.max(0, Math.sin(clock * 0.9));
        const look = running ? Math.sin(clock * 21) * 0.12 : Math.sin(clock * 0.7) * 0.25;
        q.setFromAxisAngle(up, rat.angle + look);
        m.compose(
          place.set(rat.at.x, hop, rat.at.y),
          q,
          size.set(SIZE, SIZE * (1 + breath), SIZE * (running ? 1.12 : 1)),
        );
        mesh.setMatrixAt(mesh.count++, m);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
