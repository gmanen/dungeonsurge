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

function surface(size: number, relief: number, at: (u: number, v: number) => Texel): Surface {
  const heights = new Float32Array(size * size);
  const color = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const t = at(x / size, y / size);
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

/**
 * Laid stones in rows: each row cut at its own places, bevelled edges, worn
 * corners, a shade per stone, cracks and stains.
 */
function masonry(
  size: number,
  rows: number,
  columns: number,
  joint: number,
  seed: number,
  relief: number,
): Surface {
  return surface(size, relief, (u, v) => {
    // Joints wander a little: nothing in here was laid with a laser.
    const wu = u + (fbm(u, v, 8, seed + 40, 2) - 0.5) * 0.02;
    const wv = v + (fbm(u, v, 8, seed + 50, 2) - 0.5) * 0.02;
    const y = wv * rows;
    const row = ((Math.floor(y) % rows) + rows) % rows;
    const fy = y - Math.floor(y);
    const x = wu * columns + hash(row, 1, seed);
    const column = Math.floor(x);
    // Each cut moves within its stone's width, so stones differ in length.
    const cut = (c: number) =>
      c + (hash(((c % columns) + columns) % columns, row, seed) - 0.5) * 0.5;
    let left = cut(column);
    let right = cut(column + 1);
    let stone = column;
    if (x < left) {
      right = left;
      left = cut(column - 1);
      stone = column - 1;
    } else if (x >= right) {
      left = right;
      right = cut(column + 2);
      stone = column + 1;
    }
    stone = ((stone % columns) + columns) % columns;
    const edge = Math.min((x - left) / columns, (right - x) / columns, fy / rows, (1 - fy) / rows);
    const rough = fbm(u, v, 12, seed + 10, 3);
    // Chipped rims: here and there the edge of a stone has crumbled away.
    const chip = clamp((fbm(u, v, 14, seed + 70, 2) - 0.6) * 9);
    const line = joint * (0.35 + rough * 1.3 + chip * 1.9);
    const inside = clamp((edge - line) / (joint * 0.5));
    const tone = hash(stone, row, seed + 5);
    const hue = hash(stone, row, seed + 6);
    // Washes of paint: broad stains and a dry brush, no fine grain.
    const wash = clamp((fbm(u, v, 5, seed + 20, 3) - 0.42) * 6);
    const brush = clamp((fbm(u * 1, v * 1, 20, seed + 30, 2) - 0.56) * 9);
    const crackLine = Math.abs(fbm(u, v, 6, seed + 60, 3) - 0.5);
    const crack = tone > 0.5 ? clamp(1.3 - crackLine / 0.01) : 0;
    // Grime settled in broad patches, whatever stone it fell on.
    const grime = clamp((fbm(u, v, 3, seed + 80, 4) - 0.5) * 5);
    const base = hue < 0.4 ? PEACH : hue < 0.72 ? GREY : LAVENDER;
    let color = lit(mix(GREY, base, 0.85), 0.8 + tone * 0.2);
    color = mix(color, lit(color, 0.87), wash);
    color = mix(color, lit(color, 1.09), brush * 0.8);
    color = mix(color, lit(mix(color, GRIME, 0.6), 0.8), grime * 0.55);
    // A light upper rim and a darker lower one, as a painter would edge a block.
    const rim = clamp(1 - (edge - line) / (joint * 2.2));
    color = lit(color, 1 + rim * (fy < 0.5 ? 0.1 : -0.12));
    color = mix(JOINT, color, inside * (1 - crack * 0.8));
    return {
      height: smooth(clamp((edge - line) / (joint * 2))) * (0.8 + tone * 0.2) - crack * 0.25,
      color,
    };
  });
}

const PEACH: Rgb = [1, 0.84, 0.73];
const GREY: Rgb = [0.92, 0.88, 0.84];
const LAVENDER: Rgb = [0.84, 0.82, 0.95];
const GRIME: Rgb = [0.62, 0.56, 0.46];
const JOINT: Rgb = [0.36, 0.22, 0.19];

export const flagstones = (): Surface => masonry(512, 4, 3, 0.0075, 11, 3.2);
export const wallStones = (): Surface => masonry(512, 6, 3, 0.0065, 23, 3.6);

/** Rough rock: the tops of walls, rubble, statues. */
export const roughStone = (): Surface =>
  surface(256, 3, (u, v) => {
    const big = fbm(u, v, 4, 71);
    const wash = clamp((big - 0.45) * 7);
    const brush = clamp((fbm(u, v, 14, 72, 2) - 0.58) * 8);
    return {
      height: big,
      color: lit(mix(LAVENDER, GREY, wash), 0.86 + brush * 0.12),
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
  const t = new DataTexture(data, size, size, RGBAFormat);
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.colorSpace = SRGBColorSpace;
  t.needsUpdate = true;
  return t;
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
