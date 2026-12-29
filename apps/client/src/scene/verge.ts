/**
 * The verge: a thin line on the floor along everything one can't walk through, so that nobody has to guess where
 * the floor ends (Guillaume, 29 Dec 2026). It shows no more than the walls do: only floor the party has seen has a
 * verge, and a way nobody has noticed yet has the verge of the wall it looks like.
 */
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Mesh,
  MeshBasicMaterial,
} from "three";
import { hexFromKey, hexKey, type Hex, type HexKey } from "@dungeonsurge/core";
import { hexToPixel } from "../layout.ts";
import { AWAY, ELEVATION } from "./iso.ts";
import { bent, neighbour } from "./stonework.ts";

type Spot = readonly [x: number, z: number];

/** One side of a floor hex that nobody can cross. */
export interface Side {
  floor: HexKey;
  beyond: HexKey;
  /** Whether something stands across it, which is not known until it is seen; else it is wall. */
  thing: boolean;
  /** Along the side with the floor on the right hand, seen from above: from its middle on, round the corner, up to the middle of the next side. */
  from: Spot;
  corner: Spot;
  to: Spot;
  /** The side that comes next: from the corner on, the line is its. */
  next: number;
}

/** Every side of the open floor, each with the one that follows it. The corners are those the walls are built to (`bent`). */
export function sidesOf(open: ReadonlySet<HexKey>, things: ReadonlySet<HexKey>): Side[] {
  const isOpen = (h: Hex) => open.has(hexKey(h));
  const found: Array<{ floor: HexKey; beyond: HexKey; a: Spot; b: Spot; end: string }> = [];
  /** By the corner a side starts from: only one does. */
  const starts = new Map<string, number>();
  for (const key of open) {
    const h = hexFromKey(key);
    const p = hexToPixel(h, 1);
    const name = (i: number) => {
      const a = (Math.PI / 180) * (60 * i - 30);
      return `${Math.round((p.x + Math.cos(a)) * 20)},${Math.round((p.y + Math.sin(a)) * 20)}`;
    };
    for (let i = 0; i < 6; i++) {
      const beyond = neighbour(h, i);
      if (isOpen(beyond)) continue;
      starts.set(name(i), found.length);
      found.push({
        floor: key,
        beyond: hexKey(beyond),
        a: bent(h, i, isOpen),
        b: bent(h, i + 1, isOpen),
        end: name(i + 1),
      });
    }
  }
  const middle = ({ a, b }: { a: Spot; b: Spot }): Spot => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  return found.map((side) => {
    const next = starts.get(side.end)!;
    return {
      floor: side.floor,
      beyond: side.beyond,
      thing: things.has(side.beyond),
      from: middle(side),
      corner: side.b,
      to: middle(found[next]!),
      next,
    };
  });
}

/** What the party knows of the floor. */
export interface Known {
  explored: ReadonlySet<HexKey>;
  visible: ReadonlySet<HexKey>;
}

/**
 * How plain a side is drawn, from 0 to 1; round a thing that much less, which anybody sees standing there, and which
 * must not look like the ring under somebody in a fight.
 */
export const LOOK = { visible: 1, remembered: 0.5, thing: 0.55 };

export function plainness(side: Side, { explored, visible }: Known): number {
  const { floor, beyond, thing } = side;
  if (thing && !explored.has(beyond) && !visible.has(beyond)) return 0;
  const plain = visible.has(floor) ? LOOK.visible : explored.has(floor) ? LOOK.remembered : 0;
  return thing ? plain * LOOK.thing : plain;
}

/** Across the line, from the wall into the room (scene units): the line itself, and light that fades into the floor. */
const ACROSS_IT = [
  { at: 0.05, alpha: 0.34 },
  { at: 0.095, alpha: 0.34 },
  { at: 0.1, alpha: 0.08 },
  { at: 0.42, alpha: 0 },
];
/**
 * The low walls on the camera's side would hide the line at their foot. There it lies this much nearer the camera
 * (scene units), which from where one looks is the same place.
 */
const NEARER = 1.1;
const TO_CAMERA = [
  -AWAY.x * Math.cos(ELEVATION) * NEARER,
  Math.sin(ELEVATION) * NEARER,
  -AWAY.y * Math.cos(ELEVATION) * NEARER,
] as const;
/** Pieces on either side of a corner. */
const ROUND = 3;
const COLOR = 0xc9d3dc;
/** How fast it comes and goes, as the fog does. */
const GLIDE = 7;
const POINTS = (ROUND * 2 + 1) * ACROSS_IT.length;

export interface Verge {
  readonly mesh: Mesh;
  /** The floor one can walk on, anew when something opened or gave way, and where something stands in the way. */
  setOpen(open: ReadonlySet<HexKey>, things: ReadonlySet<HexKey>): void;
  setKnown(known: Known): void;
  update(seconds: number): void;
  dispose(): void;
}

export function createVerge(): Verge {
  const material = new MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    forceSinglePass: true,
    toneMapped: false,
  });
  const geometry = new BufferGeometry();
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  // Over the floor and what lies on it, under everything that warns.
  mesh.position.y = 0.035;
  mesh.renderOrder = 1;
  let sides: Side[] = [];
  let known: Known | null = null;
  let wanted = new Float32Array(0);
  let shown = new Float32Array(0);
  let colors = new Float32Array(0);
  let moving = false;

  function want(): void {
    if (!known) return;
    for (const [i, side] of sides.entries()) {
      wanted[i] = plainness(side, known);
      if (wanted[i] !== shown[i]) moving = true;
    }
  }

  return {
    mesh,
    setOpen(open, things) {
      // What was shown already does not come up anew.
      const before = new Map(sides.map((s, i) => [`${s.floor}|${s.beyond}`, shown[i]!]));
      sides = sidesOf(open, things);
      wanted = new Float32Array(sides.length);
      shown = Float32Array.from(sides, (s) => before.get(`${s.floor}|${s.beyond}`) ?? 0);
      const positions = new Float32Array(sides.length * POINTS * 3);
      colors = new Float32Array(sides.length * POINTS * 4);
      const index: number[] = [];
      const tone = new Color(COLOR);
      let v = 0;
      for (const { from, corner, to, thing, next } of sides) {
        const first = v;
        for (let k = 0; k <= ROUND * 2; k++) {
          const t = k / (ROUND * 2);
          const [a, b, c] = [(1 - t) ** 2, 2 * t * (1 - t), t * t];
          const x = from[0] * a + corner[0] * b + to[0] * c;
          const z = from[1] * a + corner[1] * b + to[1] * c;
          const dx = (corner[0] - from[0]) * (1 - t) + (to[0] - corner[0]) * t;
          const dz = (corner[1] - from[1]) * (1 - t) + (to[1] - corner[1]) * t;
          const long = Math.hypot(dx, dz) || 1;
          const wall = !(k <= ROUND ? thing : sides[next]!.thing);
          const [nx, ny, nz] = wall ? TO_CAMERA : [0, 0, 0];
          for (const { at } of ACROSS_IT) {
            positions.set([x - (dz / long) * at + nx, ny, z + (dx / long) * at + nz], v * 3);
            colors.set([tone.r, tone.g, tone.b, 0], v * 4);
            v++;
          }
        }
        const wide = ACROSS_IT.length;
        for (let k = 0; k < ROUND * 2; k++)
          for (let j = 0; j + 1 < wide; j++) {
            const p = first + k * wide + j;
            index.push(p, p + 1, p + wide, p + 1, p + wide + 1, p + wide);
          }
      }
      geometry.dispose();
      geometry.setIndex(index);
      geometry.setAttribute("position", new BufferAttribute(positions, 3));
      const color = new BufferAttribute(colors, 4);
      color.setUsage(DynamicDrawUsage);
      geometry.setAttribute("color", color);
      // The new line has no colour yet, also where nothing changes.
      moving = true;
      want();
    },
    setKnown(now) {
      if (known?.explored === now.explored && known.visible === now.visible) return;
      known = now;
      want();
    },
    update(seconds) {
      if (!moving) return;
      moving = false;
      const t = 1 - Math.exp(-GLIDE * seconds);
      for (let i = 0; i < shown.length; i++) {
        const gap = wanted[i]! - shown[i]!;
        if (Math.abs(gap) < 0.01) shown[i] = wanted[i]!;
        else {
          shown[i] = shown[i]! + gap * t;
          moving = true;
        }
      }
      for (const [i, { next }] of sides.entries())
        for (let k = 0; k <= ROUND * 2; k++) {
          // Up to the corner it is this side's, from there on the next one's.
          const own = shown[i]!;
          const its = shown[next]!;
          const plain = k < ROUND ? own : k > ROUND ? its : Math.min(own, its);
          for (const [j, { alpha }] of ACROSS_IT.entries())
            colors[((i * (ROUND * 2 + 1) + k) * ACROSS_IT.length + j) * 4 + 3] = alpha * plain;
        }
      geometry.getAttribute("color").needsUpdate = true;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
