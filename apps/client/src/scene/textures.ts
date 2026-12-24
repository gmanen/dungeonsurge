/**
 * How the floor's slabs are laid (look/carve.ts carves them the same way), and
 * the small pictures painted in code when the page opens: cobwebs, stains and
 * the steps of cel shading.
 */
import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  NearestFilter,
  RedFormat,
  RGBAFormat,
  SRGBColorSpace,
} from "three";

const hash = (x: number, y: number, seed: number): number => {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

const smooth = (t: number): number => t * t * (3 - 2 * t);
const clamp = (v: number): number => Math.min(1, Math.max(0, v));

/** Value noise with `cells` cells across the tile, wrapping. */
function noise(u: number, v: number, cells: number, seed: number): number {
  const x = u * cells;
  const y = v * cells;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = smooth(x - x0);
  const fy = smooth(y - y0);
  const at = (i: number, j: number) =>
    hash((((x0 + i) % cells) + cells) % cells, (((y0 + j) % cells) + cells) % cells, seed);
  const top = at(0, 0) + (at(1, 0) - at(0, 0)) * fx;
  const bottom = at(0, 1) + (at(1, 1) - at(0, 1)) * fx;
  return top + (bottom - top) * fy;
}

function fbm(u: number, v: number, cells: number, seed: number, octaves = 4): number {
  let sum = 0;
  let weight = 0.5;
  let total = 0;
  for (let i = 0; i < octaves; i++) {
    sum += noise(u, v, cells << i, seed + i) * weight;
    total += weight;
    weight *= 0.5;
  }
  return sum / total;
}

/** The floor's tile is this many cells wide and deep; every slab covers a few of them. */
export const FLOOR_CELLS = 16;
/** The number all chances of the floor are drawn with. */
export const FLOOR_SEED = 11;

/** A slab of the tile, in cells: where it begins, and how far it runs. It may run on over the tile's edge. */
export type Slab = readonly [x: number, y: number, wide: number, deep: number];

/** The sizes slabs are cut to, and how often. */
const CUTS: ReadonlyArray<readonly [wide: number, deep: number, often: number]> = [
  [4, 3, 5],
  [3, 3, 4],
  [3, 2, 4],
  [2, 3, 4],
  [4, 2, 3],
  [2, 2, 2],
  [2, 1, 0.5],
  [1, 2, 0.5],
  [1, 1, 0.1],
];

/** Slabs of all sizes fitted together, so that no joint runs far. */
export function laySlabs(seed: number): Slab[] {
  const n = FLOOR_CELLS;
  const taken = new Set<number>();
  const cell = (x: number, y: number) => (y % n) * n + (x % n);
  const slabs: Slab[] = [];
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      if (taken.has(cell(x, y))) continue;
      const cells = (wide: number, deep: number) =>
        Array.from({ length: wide * deep }, (_, i) =>
          cell(x + (i % wide), y + Math.floor(i / wide)),
        );
      const fit = CUTS.filter(([w, d]) => cells(w, d).every((c) => !taken.has(c)));
      let roll = hash(x, y, seed) * fit.reduce((sum, [, , often]) => sum + often, 0);
      const [wide, deep] = fit.find(([, , often]) => (roll -= often) < 0) ?? fit[0]!;
      for (const c of cells(wide, deep)) taken.add(c);
      slabs.push([x, y, wide, deep]);
    }
  return slabs;
}
export const FLOOR_SLABS: readonly Slab[] = laySlabs(FLOOR_SEED);

/** How a stone has broken: into so many pieces, of which perhaps one is gone. */
interface Break {
  pieces: number;
  gone: boolean;
}

/** Shares of the stones, from 0 to 1, that are whole, split, in three, and missing a piece. */
interface Ruin {
  whole: number;
  split: number;
  three: number;
}

const breakOf = (slab: number, ruin: Ruin): Break | null => {
  const roll = hash(slab, 7, FLOOR_SEED + 90);
  if (roll < ruin.whole) return null;
  if (roll < ruin.whole + ruin.split) return { pieces: 2, gone: false };
  if (roll < ruin.whole + ruin.split + ruin.three) return { pieces: 3, gone: false };
  return { pieces: 3, gone: true };
};

export const FLOOR_RUIN: Ruin = { whole: 0.78, split: 0.12, three: 0.06 };
/** The same for a floor long given up: other slabs, few of them whole. */
export const BROKEN_SEED = 47;
export const BROKEN_RUIN: Ruin = { whole: 0.4, split: 0.24, three: 0.18 };
/** Tiles of the floor's surface per scene unit. */
export const FLOOR_TILES = 0.135;

/** The floor's slab under a point of the ground, by its edges, and whether it is unbroken. */
export function floorSlab(x: number, z: number) {
  const n = FLOOR_CELLS;
  const unit = 1 / FLOOR_TILES / n;
  const past = (at: number, from: number) => (((at - from) % n) + n) % n;
  // The surface runs the other way than z.
  const u = x / unit;
  const v = -z / unit;
  const id = FLOOR_SLABS.findIndex(
    ([sx, sy, wide, deep]) => past(u, sx) < wide && past(v, sy) < deep,
  );
  const [sx, sy, wide, deep] = FLOOR_SLABS[id]!;
  const minX = x - past(u, sx) * unit;
  const maxZ = z + past(v, sy) * unit;
  return {
    minX,
    maxX: minX + wide * unit,
    minZ: maxZ - deep * unit,
    maxZ,
    whole: breakOf(id, FLOOR_RUIN) === null,
  };
}

/**
 * A cobweb seen flat, spun out of the corner at the texture's origin: threads
 * running out, others slung between them, torn towards the edge. The colour is
 * even; the threads are in the alpha.
 */
export function cobweb(): DataTexture {
  const size = 256;
  const threads = 6;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size;
      const v = (y + 0.5) / size;
      const r = Math.hypot(u, v);
      const a = (Math.atan2(v, u) / (Math.PI / 2)) * threads;
      const f = a - Math.floor(a);
      const spoke = clamp(2 - (Math.min(f, 1 - f) * r * 1.57) / threads / 0.0035);
      // Between two threads a strand hangs in towards the corner.
      const slung = r / (1 - 0.16 * Math.sin(Math.PI * f));
      const k = slung * 9 + hash(Math.floor(a), 3, 91) * 0.5;
      const strand = clamp(1.9 - Math.abs(k - Math.round(k)) / 9 / 0.0035);
      const torn = clamp((0.98 - r - noise(u, v, 7, 92) * 0.4) * 7);
      const hole = noise(u, v, 5, 93) > 0.72 ? 0.15 : 1;
      const dust = 0.1 + noise(u, v, 9, 94) * 0.2;
      const i = (y * size + x) * 4;
      data[i] = data[i + 1] = 226;
      data[i + 2] = 236;
      data[i + 3] = 255 * torn * clamp(Math.max(spoke, strand * 0.9 * hole, dust * hole));
    }
  return painted(data, size);
}

/** A picture with see-through parts, not repeated. */
function painted(data: Uint8Array<ArrayBuffer>, size: number): DataTexture {
  const t = new DataTexture(data, size, size, RGBAFormat);
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.colorSpace = SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

/** A stain with a ragged, thinning edge, for damp and moss: even colour, its shape in the alpha. */
export function blot(): DataTexture {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size;
      const v = (y + 0.5) / size;
      const r = Math.hypot(u - 0.5, v - 0.5) * 2;
      const body = clamp((1 - r - fbm(u, v, 5, 95, 3) * 0.75 + 0.12) * 3.2);
      const speck = clamp((fbm(u, v, 18, 96, 2) - 0.36) * 5);
      const i = (y * size + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 200 + 55 * clamp((fbm(u, v, 12, 97, 2) - 0.4) * 4);
      data[i + 3] = 255 * body * (0.45 + 0.55 * speck);
    }
  return painted(data, size);
}

/** The dark under a thing that stands on the floor: a soft round, its strength in the alpha. */
export function contact(): DataTexture {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const r = Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2) / (size / 2);
      data[(y * size + x) * 4 + 3] = 255 * clamp(1 - r) ** 1.4 * 0.95;
    }
  return painted(data, size);
}

/** The steps of cel shading: a dark side, a mid tone, the light. */
export function toonSteps(): DataTexture {
  const data = new Uint8Array([96, 96, 150, 205, 255, 255]);
  const t = new DataTexture(data, data.length, 1, RedFormat);
  t.minFilter = NearestFilter;
  t.magFilter = NearestFilter;
  t.needsUpdate = true;
  return t;
}
