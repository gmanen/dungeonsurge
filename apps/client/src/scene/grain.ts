/**
 * The relief of held things: hammer marks on metal, the grain of wood, the
 * creases of leather. All three lie in one small picture that repeats, one in
 * each of its channels; every point says which it has (`GRAINS`), and the
 * light and dark tones follow it (cel.ts).
 */
import {
  BufferAttribute,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RepeatWrapping,
  RGBAFormat,
  type BufferGeometry,
  type IUniform,
} from "three";

export type Grain = "beaten" | "wood" | "hide";
const GRAINS: Readonly<Record<Grain, number>> = { beaten: 0, wood: 1, hide: 2 };

/** The picture covers this much of a thing, in metres, before it repeats. */
const TILE = 0.32;
const SIZE = 256;
/** From its deepest to its highest, in metres. */
export const GRAIN_DEPTH = 0.0042;

/** 1 while figures are drawn whole, 0 where the machine needs a cheaper picture. */
export const grainShown: IUniform<number> = { value: 1 };

/** Repeatable chance, 0 to 1. */
const chance = (i: number, salt: number): number => {
  const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
};
/** The nearest way from one place to another on a picture that repeats. */
const round = (d: number): number => d - Math.round(d);

/** How high each point of the picture is, 0 to 1, for each of the three. */
export function grainHeights(size = SIZE): Record<Grain, Float32Array> {
  const beaten = new Float32Array(size * size);
  const wood = new Float32Array(size * size);
  const hide = new Float32Array(size * size);
  // A hammer leaves shallow marks, in rows that are not quite rows.
  const marks: Array<[number, number, number]> = [];
  for (let i = 0; i < 64; i++)
    marks.push([
      ((i % 8) + 0.5 + (i >> 3) * 0.5 + 0.7 * (chance(i, 1) - 0.5)) / 8,
      ((i >> 3) + 0.5 + 0.7 * (chance(i, 2) - 0.5)) / 8,
      0.6 + 0.4 * chance(i, 3),
    ]);
  const cells: Array<[number, number]> = [];
  for (let i = 0; i < 576; i++)
    cells.push([
      ((i % 24) + 0.15 + 0.7 * chance(i, 4)) / 24,
      (Math.floor(i / 24) + 0.15 + 0.7 * chance(i, 5)) / 24,
    ]);
  const turn = Math.PI * 2;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const [u, v, i] = [x / size, y / size, y * size + x];
      let near = 9;
      for (const [a, b, wide] of marks)
        near = Math.min(near, Math.hypot(round(u - a), round(v - b)) / (0.085 * wide));
      // They lie in clusters, with calm metal between.
      const busy = 0.5 + 0.5 * Math.sin(turn * (u + v) + 0.8) * Math.sin(turn * (v - u) + 2.1);
      // Each mark is a shallow bowl of its own with a soft rim; between them the metal is flat and takes one tone.
      const bowl = 1 - Math.min(1, near) ** 2;
      beaten[i] = 0.5 - 0.22 * bowl * bowl * Math.min(1, Math.max(0, busy * 3 - 1.3));
      // The grain runs along v, in lines that wander and part round a knot.
      const knot = Math.hypot(round(u - 0.3) * 5, round(v - 0.4) * 1.6);
      const bent =
        u * 7 +
        0.18 * Math.sin(turn * v) +
        0.07 * Math.sin(turn * (3 * v + u)) +
        1.1 / (1 + 14 * knot * knot);
      const line = bent - Math.floor(bent);
      wood[i] = Math.min(1, Math.min(line, 1 - line) * 5) * (knot < 0.12 ? 0.35 : 1) * 0.36;
      let [first, second] = [9, 9];
      for (const [a, b] of cells) {
        const d = Math.hypot(round(u - a), round(v - b) * 0.75);
        if (d < first) [first, second] = [d, first];
        else if (d < second) second = d;
      }
      hide[i] = Math.min(1, ((second - first) * 24) / 0.3) * 0.16;
    }
  return { beaten, wood, hide };
}

let made: DataTexture | null = null;
/** The one picture, made when the first thing with a grain is. */
export function grainPicture(): DataTexture {
  if (made) return made;
  const { beaten, wood, hide } = grainHeights();
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let i = 0; i < SIZE * SIZE; i++) {
    data[i * 4] = 255 * (beaten[i] as number);
    data[i * 4 + 1] = 255 * (wood[i] as number);
    data[i * 4 + 2] = 255 * (hide[i] as number);
    data[i * 4 + 3] = 255;
  }
  made = new DataTexture(data, SIZE, SIZE, RGBAFormat);
  made.wrapS = made.wrapT = RepeatWrapping;
  made.magFilter = LinearFilter;
  made.minFilter = LinearMipmapLinearFilter;
  made.generateMipmaps = true;
  made.anisotropy = 4;
  made.needsUpdate = true;
  return made;
}

/** Lays the picture on a thing without shared points, along its length (z), and says which grain it has. */
export function lay(geometry: BufferGeometry, grain: Grain | undefined): void {
  const p = geometry.getAttribute("position").array;
  const count = p.length / 3;
  const uv = new Float32Array(count * 2);
  const which = new Float32Array(count * 3);
  const at = (i: number): number => p[i] as number;
  for (let i = 0; grain && i < p.length; i += 9) {
    const [ax, ay, az] = [at(i + 3) - at(i), at(i + 4) - at(i + 1), at(i + 5) - at(i + 2)];
    const [bx, by, bz] = [at(i + 6) - at(i), at(i + 7) - at(i + 1), at(i + 8) - at(i + 2)];
    const x = Math.abs(ay * bz - az * by);
    const y = Math.abs(az * bx - ax * bz);
    const z = Math.abs(ax * by - ay * bx);
    const [s, t] = z > x && z > y ? [0, 1] : [x > y ? 1 : 0, 2];
    for (let k = 0; k < 3; k++) {
      const n = i / 3 + k;
      uv[n * 2] = at(i + k * 3 + s) / TILE;
      uv[n * 2 + 1] = at(i + k * 3 + t) / TILE;
      which[n * 3 + GRAINS[grain]] = 1;
    }
  }
  geometry.setAttribute("uv", new BufferAttribute(uv, 2));
  geometry.setAttribute("grain", new BufferAttribute(which, 3));
}
