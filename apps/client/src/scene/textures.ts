/**
 * The environment's surfaces, painted in code in the manner of an animation
 * background: flat stones, each its own tint of peach, grey or lavender, drawn
 * apart by dark brown joints, with little fine noise. Each surface is a
 * colour map (light, tinted by the biome's colours) and a normal map,
 * both tileable. No
 * image files, so the client stays one small bundle under a strict content
 * security policy.
 */
import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  NearestFilter,
  NoColorSpace,
  RedFormat,
  RepeatWrapping,
  RGBAFormat,
  SRGBColorSpace,
} from "three";

export interface Surface {
  map: DataTexture;
  normalMap: DataTexture;
}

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

/** `fbm` at every texel of a tile at once: the big surfaces need a dozen of these. */
function fbmField(size: number, cells: number, seed: number, octaves: number): Float32Array {
  const out = new Float32Array(size * size);
  const low = new Int32Array(size);
  const part = new Float32Array(size);
  let weight = 1 / (2 - 2 ** (1 - octaves));
  for (let o = 0; o < octaves; o++, weight *= 0.5) {
    const n = cells << o;
    const lattice = new Float32Array(n * n);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) lattice[y * n + x] = hash(x, y, seed + o);
    for (let i = 0; i < size; i++) {
      const at = (i / size) * n;
      low[i] = Math.floor(at);
      part[i] = smooth(at - Math.floor(at));
    }
    for (let y = 0; y < size; y++) {
      const y0 = (low[y] as number) * n;
      const y1 = (((low[y] as number) + 1) % n) * n;
      const fy = part[y] as number;
      for (let x = 0; x < size; x++) {
        const x0 = low[x] as number;
        const x1 = (x0 + 1) % n;
        const fx = part[x] as number;
        const a = lattice[y0 + x0] as number;
        const b = lattice[y1 + x0] as number;
        const top = a + ((lattice[y0 + x1] as number) - a) * fx;
        const bottom = b + ((lattice[y1 + x1] as number) - b) * fx;
        const i = y * size + x;
        out[i] = (out[i] as number) + (top + (bottom - top) * fy) * weight;
      }
    }
  }
  return out;
}

type Rgb = readonly [number, number, number];

const mix = (a: Rgb, b: Rgb, t: number): Rgb => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
const lit = (c: Rgb, k: number): Rgb => [c[0] * k, c[1] * k, c[2] * k];

interface Texel {
  /** Height of the surface, 0 to 1. */
  height: number;
  color: Rgb;
}

function surface(
  size: number,
  relief: number,
  at: (u: number, v: number, i: number) => Texel,
): Surface {
  const heights = new Float32Array(size * size);
  const color = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const t = at(x / size, y / size, i);
      heights[i] = t.height;
      for (let k = 0; k < 3; k++) color[i * 4 + k] = 255 * clamp(t.color[k] as number);
      color[i * 4 + 3] = 255;
    }
  }
  const normal = new Uint8Array(size * size * 4);
  const h = (x: number, y: number) =>
    heights[((y + size) % size) * size + ((x + size) % size)] as number;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = (h(x - 1, y) - h(x + 1, y)) * relief;
      const ny = (h(x, y - 1) - h(x, y + 1)) * relief;
      const l = Math.hypot(nx, ny, 1);
      const i = (y * size + x) * 4;
      normal[i] = 127.5 + (127.5 * nx) / l;
      normal[i + 1] = 127.5 + (127.5 * ny) / l;
      normal[i + 2] = 127.5 + 127.5 / l;
      normal[i + 3] = 255;
    }
  }
  const texture = (data: Uint8Array<ArrayBuffer>, srgb: boolean) => {
    const t = new DataTexture(data, size, size, RGBAFormat);
    t.wrapS = RepeatWrapping;
    t.wrapT = RepeatWrapping;
    t.magFilter = LinearFilter;
    t.minFilter = LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 4;
    t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
    t.needsUpdate = true;
    return t;
  };
  return { map: texture(color, true), normalMap: texture(normal, false) };
}

/** How stones are laid: rows of them, each row cut at its own places. Sizes per tile. */
interface Bond {
  rows: number;
  columns: number;
  seed: number;
}

interface LaidStone {
  /** Which stone of the tile this is. */
  row: number;
  stone: number;
  /** Its ends and the point asked for, along the row, in average stones. */
  left: number;
  right: number;
  x: number;
  /** How far across the row the point is, 0 to 1. */
  across: number;
}

function stoneAt({ rows, columns, seed }: Bond, u: number, v: number): LaidStone {
  const y = v * rows;
  const row = ((Math.floor(y) % rows) + rows) % rows;
  const x = u * columns + hash(row, 1, seed);
  const column = Math.floor(x);
  // Each cut moves within its stone's width, so stones differ in length.
  const cut = (c: number) => c + (hash(((c % columns) + columns) % columns, row, seed) - 0.5) * 0.5;
  let first = column;
  if (x < cut(column)) first = column - 1;
  else if (x >= cut(column + 1)) first = column + 1;
  return {
    row,
    stone: ((first % columns) + columns) % columns,
    left: cut(first),
    right: cut(first + 1),
    x,
    across: y - Math.floor(y),
  };
}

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

const breakOf = ({ row, stone }: LaidStone, seed: number, ruin: Ruin): Break | null => {
  const roll = hash(stone, row, seed + 90);
  if (roll < ruin.whole) return null;
  if (roll < ruin.whole + ruin.split) return { pieces: 2, gone: false };
  if (roll < ruin.whole + ruin.split + ruin.three) return { pieces: 3, gone: false };
  return { pieces: 3, gone: true };
};

/**
 * Masonry, painted stone by stone: worn corners, a shade each, stains. Damage
 * belongs to the stone it is in: a broken one falls into pieces along jagged
 * lines that end at its own edges, in its own colour, and a piece that is gone
 * leaves the rough inside of the block.
 */
function masonry(size: number, bond: Bond, joint: number, relief: number, ruin: Ruin): Surface {
  const { rows, columns, seed } = bond;
  // Every wobble, stain and crack, drawn up front.
  const field40 = fbmField(size, 16, seed + 40, 2);
  const field50 = fbmField(size, 16, seed + 50, 2);
  const field10 = fbmField(size, 24, seed + 10, 3);
  const field70 = fbmField(size, 28, seed + 70, 2);
  const field20 = fbmField(size, 10, seed + 20, 3);
  const field30 = fbmField(size, 40, seed + 30, 2);
  const field80 = fbmField(size, 6, seed + 80, 4);
  const field61 = fbmField(size, 44, seed + 61, 3);
  const field62 = fbmField(size, 44, seed + 62, 3);
  const field65 = fbmField(size, 36, seed + 65, 2);
  const field67 = fbmField(size, 12, seed + 67, 2);
  return surface(size, relief, (u, v, texel) => {
    // Joints wander a little: nothing in here was laid with a laser.
    const wu = u + ((field40[texel] as number) - 0.5) * 0.01;
    const wv = v + ((field50[texel] as number) - 0.5) * 0.01;
    const at = stoneAt(bond, wu, wv);
    const { row, stone, left, right, x, across } = at;
    const wide = (right - left) / columns;
    const high = 1 / rows;
    const px = (x - left) / columns;
    const py = across * high;
    const edge = Math.min(px, wide - px, py, high - py);
    const rough = field10[texel] as number;
    // Chipped rims: here and there the edge of a stone has crumbled away.
    const chip = clamp(((field70[texel] as number) - 0.6) * 9);
    const line = joint * (0.35 + rough * 1.3 + chip * 1.9);
    const inside = clamp((edge - line) / (joint * 0.5));
    const tone = hash(stone, row, seed + 5);
    const hue = hash(stone, row, seed + 6);
    // Washes of paint: broad stains and a dry brush, no fine grain.
    const wash = clamp(((field20[texel] as number) - 0.42) * 6);
    const brush = clamp(((field30[texel] as number) - 0.56) * 9);
    // Grime settled in broad patches, whatever stone it fell on.
    const grime = clamp(((field80[texel] as number) - 0.5) * 5);
    const base = hue < 0.4 ? PEACH : hue < 0.72 ? GREY : LAVENDER;
    let color = lit(mix(GREY, base, 0.85), 0.8 + tone * 0.2);
    color = mix(color, lit(color, 0.87), wash);
    color = mix(color, lit(color, 1.09), brush * 0.8);
    color = mix(color, lit(mix(color, GRIME, 0.6), 0.8), grime * 0.55);
    // A light upper rim and a darker lower one, as a painter would edge a block.
    const rim = clamp(1 - (edge - line) / (joint * 2.2));
    color = lit(color, 1 + rim * (across < 0.5 ? 0.1 : -0.12));
    let height = smooth(clamp((edge - line) / (joint * 2))) * (0.8 + tone * 0.2);

    const broken = breakOf(at, seed, ruin);
    if (broken) {
      // The pieces: the point belongs to the nearest of a few centres, with
      // the lines between them bent into the jags of split rock.
      const jx = px + ((field61[texel] as number) - 0.5) * high * 0.42;
      const jy = py + ((field62[texel] as number) - 0.5) * high * 0.42;
      const centre = (i: number): [number, number] => {
        const a = hash(stone * 7 + i, row, seed + 63);
        const b = hash(stone * 7 + i, row, seed + 64);
        // Two or three pieces share the length; more lie anywhere, the first in a corner.
        if (!broken.gone) return [((i + 0.25 + a * 0.5) / broken.pieces) * wide, b * high];
        if (i > 0) {
          // The rest of the stone, away from the corner that is gone.
          const side = hash(stone * 7, row, seed + 63) < 0.5 ? 0.45 : 0;
          return [(side + a * 0.55) * wide, (0.15 + b * 0.7) * high];
        }
        return [(a < 0.5 ? 0.1 + a * 0.3 : 0.72 + a * 0.18) * wide, (b < 0.5 ? 0.1 : 0.9) * high];
      };
      let piece = 0;
      let near = Infinity;
      for (let i = 0; i < broken.pieces; i++) {
        const [cx, cy] = centre(i);
        const d = (jx - cx) ** 2 + (jy - cy) ** 2;
        if (d < near) {
          near = d;
          piece = i;
        }
      }
      const [nx, ny] = centre(piece);
      let gap = Infinity;
      let beside = piece;
      for (let i = 0; i < broken.pieces; i++) {
        if (i === piece) continue;
        const [cx, cy] = centre(i);
        const away = ((jx - cx) ** 2 + (jy - cy) ** 2 - near) / (2 * Math.hypot(cx - nx, cy - ny));
        if (away < gap) {
          gap = away;
          beside = i;
        }
      }
      if (broken.gone && piece === 0) {
        // The inside of the block: facets of raw stone, darkest under its edges.
        const facet = field65[texel] as number;
        const deep = clamp(gap / 0.012);
        const raw = lit(
          mix(color, GRIME, 0.35),
          0.4 + 0.22 * deep + clamp((facet - 0.45) * 5) * 0.14,
        );
        color = raw;
        height *= 0.25 + facet * 0.3 + (1 - deep) * 0.1;
      } else {
        // Each piece has settled its own way and caught its own light.
        color = lit(color, 0.92 + hash(stone * 7 + piece, row, seed + 66) * 0.14);
        const gone = broken.gone && beside === 0;
        const width = gone
          ? 0.0012
          : 0.0005 + clamp((field67[texel] as number) * 1.8 - 0.45) * 0.0036;
        // A freshly broken edge is paler than the worn face.
        color = lit(color, 1 + clamp(1 - (gap - width) / 0.0035) * (gone ? 0.2 : 0.07));
        const split = clamp((width - gap) / 0.0009 + 0.5);
        color = mix(color, lit(mix(color, JOINT, 0.6), 0.5), split);
        height *= 1 - split * 0.6;
      }
    }
    return { height, color: mix(JOINT, color, inside) };
  });
}

const PEACH: Rgb = [1, 0.84, 0.73];
const GREY: Rgb = [0.92, 0.88, 0.84];
const LAVENDER: Rgb = [0.84, 0.82, 0.95];
const GRIME: Rgb = [0.62, 0.56, 0.46];
const JOINT: Rgb = [0.36, 0.22, 0.19];

const FLOOR_BOND: Bond = { rows: 8, columns: 6, seed: 11 };
const FLOOR_RUIN: Ruin = { whole: 0.6, split: 0.2, three: 0.12 };
const WALL_BOND: Bond = { rows: 12, columns: 6, seed: 23 };
const WALL_RUIN: Ruin = { whole: 0.66, split: 0.12, three: 0.06 };

/** Tiles of each surface per scene unit. */
export const FLOOR_TILES = 0.11;
export const WALL_TILES = 0.155;

export const flagstones = (): Surface => masonry(1024, FLOOR_BOND, 0.00375, 3.2, FLOOR_RUIN);
export const wallStones = (): Surface => masonry(1024, WALL_BOND, 0.00325, 3.6, WALL_RUIN);

/** The floor's slab under a point of the ground, by its edges, and whether it is unbroken. */
export function floorSlab(x: number, z: number) {
  const { rows, columns, seed } = FLOOR_BOND;
  const v = -z * FLOOR_TILES;
  const at = stoneAt(FLOOR_BOND, x * FLOOR_TILES, v);
  const along = (end: number) => x + (end - at.x) / columns / FLOOR_TILES;
  const top = z + at.across / rows / FLOOR_TILES;
  return {
    minX: along(at.left),
    maxX: along(at.right),
    minZ: top - 1 / rows / FLOOR_TILES,
    maxZ: top,
    whole: breakOf(at, seed, FLOOR_RUIN) === null,
  };
}

/** Rough rock: the tops of walls, rubble, statues. */
export const roughStone = (): Surface =>
  surface(256, 3, (u, v) => {
    const big = fbm(u, v, 4, 71);
    const wash = clamp((big - 0.36) * 3.2);
    const brush = clamp((fbm(u, v, 14, 72, 2) - 0.58) * 8);
    return {
      height: big,
      color: lit(mix(mix(LAVENDER, GREY, 0.6), mix(GREY, PEACH, 0.35), wash), 0.86 + brush * 0.1),
    };
  });

/** Planks along v, with a few painted grain lines and their gaps. */
export const planks = (): Surface =>
  surface(256, 3, (u, v) => {
    const n = 4;
    const x = u * n;
    const plank = Math.floor(x) % n;
    const f = x - Math.floor(x);
    const edge = Math.min(f, 1 - f);
    const shift = hash(plank, 0, 81);
    const drift = fbm(u, v, 3, 82, 2);
    const grain = 0.5 + 0.5 * Math.sin((f * 4 + drift * 5 + shift * 9) * Math.PI * 2);
    const line = clamp((grain - 0.9) * 14);
    const gap = clamp((edge - 0.03) / 0.03);
    const tone: Rgb = [0.98, 0.93, 0.88];
    return {
      height: gap - line * 0.15,
      color: mix([0.32, 0.24, 0.24], lit(tone, 0.8 + shift * 0.2 - line * 0.2), gap),
    };
  });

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

/** The steps of cel shading: a dark side, a mid tone, the light. */
export function toonSteps(): DataTexture {
  const data = new Uint8Array([96, 96, 150, 205, 255, 255]);
  const t = new DataTexture(data, data.length, 1, RedFormat);
  t.minFilter = NearestFilter;
  t.magFilter = NearestFilter;
  t.needsUpdate = true;
  return t;
}
