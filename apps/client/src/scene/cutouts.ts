/**
 * Magic as it is drawn in a film: flat cut-out shapes in three tones with hard
 * edges, each drawing held for a twelfth of a second. This file knows the
 * shapes; what they add up to over time is in `spells.ts`.
 */
import {
  Color,
  DoubleSide,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  type IUniform,
} from "three";

/** Drawings a second. */
export const TWOS = 12;

/** The three tones of a kind of magic. */
export interface Tones {
  readonly core: Color;
  readonly color: Color;
  readonly edge: Color;
}

/** What a cut-out is, as the shaders number them. */
export const CUT = {
  crown: 0,
  lump: 1,
  scrap: 2,
  ring: 3,
  sweep: 4,
  star: 5,
  // What bolts are made of: each points up where it is not turned.
  crescent: 6,
  splinter: 7,
  fork: 8,
  drop: 9,
  wisp: 10,
  blade: 11,
  arrow: 12,
  // Stone: a rounded lump of dust, a chip of slab.
  dust: 13,
  slab: 14,
  // Lightning along a whole line, from its lower end to its upper one.
  strike: 15,
  // What a bolt draws behind it, from its end up to its head.
  trail: 16,
  knife: 17,
} as const;

export interface Cutout {
  kind: keyof typeof CUT;
  /** Scene units; a crown stands on it, a sweep lies level round it, the others are centred there. */
  at: readonly [number, number, number];
  /** Half its width, and its height (a crown) or half of that. */
  wide: number;
  high: number;
  /** Turned on the screen, in radians. A crown leans by it; a sweep looks that way in the scene. */
  turn?: number;
  seed: number;
  /** 0 to 1: how much of it is the pale core. */
  heat?: number;
  /** 0 whole, 1 torn away: from its foot up, a ring and a strike into pieces. */
  torn?: number;
  /** A ring: how far it has been drawn round. A sweep: how thick it is, in shares of its reach. A wisp: 2 or -2, the side it curls to. A trail: its kind (`TRAILS`). */
  drawn?: number;
  /** A sweep: half the angle it covers. */
  half?: number;
  tones: Tones;
}

/**
 * How a trail is drawn. No two are alike in shape, for those who do not tell the colours apart:
 * licking like fire, straight splinters, a kinked line, a plain taper, a row of crescents, one
 * straight ray between two hairlines, round beads, two strands that wind round each other.
 */
export const TRAILS = {
  tongues: 0,
  splinters: 1,
  fork: 2,
  plain: 3,
  crescents: 4,
  blades: 5,
  drops: 6,
  wisps: 7,
  threads: 7,
} as const;

/** A mark left on the floor. */
export interface Scorch {
  at: readonly [number, number];
  radius: number;
  seed: number;
  /** 1 to 0: how far its cracks still glow. */
  glow: number;
  /** 1 to 0: how much of it is left. */
  left: number;
  tones: Tones;
  /** How far there is floor, in eight directions from +x round to +z, where walls are near. */
  room?: readonly number[];
}

export interface Cutouts {
  /** In the air, flat on the floor, and low over it, under the warnings. */
  readonly meshes: readonly Mesh[];
  show(air: readonly Cutout[], floor: readonly Scorch[], low: readonly Cutout[]): void;
}

const MOST_AIR = 260;
const MOST_LOW = 400;
const MOST_FLOOR = 48;
const FAR = [99, 99, 99, 99] as const;

const NOISE = /* glsl */ `
  float chance(float n) { return fract(sin(n * 91.345 + 4.17) * 47453.545); }
  /** 1 inside, with an edge a pixel wide. */
  float inside(float d) {
    float w = clamp(fwidth(d), 0.001, 0.25);
    return 1.0 - smoothstep(1.0 - w, 1.0 + w, d);
  }`;

/** One mesh of `most` flat quads, each with its own `sizes` attributes. */
function quads(most: number, sizes: Record<string, number>, material: ShaderMaterial) {
  const plane = new PlaneGeometry(2, 2);
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute("position", plane.getAttribute("position"));
  geometry.setIndex(plane.getIndex());
  const each = Object.entries(sizes).map(([name, size]) => {
    const attribute = new InstancedBufferAttribute(new Float32Array(most * size), size);
    attribute.setUsage(DynamicDrawUsage);
    geometry.setAttribute(name, attribute);
    return attribute;
  });
  geometry.instanceCount = 0;
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  return {
    mesh,
    fill(rows: ReadonlyArray<ReadonlyArray<readonly number[]>>) {
      const n = Math.min(most, rows.length);
      for (let i = 0; i < n; i++)
        each.forEach((attribute, k) => attribute.array.set(rows[i]![k]!, i * attribute.itemSize));
      if (n > 0) for (const attribute of each) attribute.needsUpdate = true;
      geometry.instanceCount = n;
    },
  };
}

export function createCutouts(time: IUniform<number>): Cutouts {
  const paper = { place: 4, form: 4, state: 4, core: 3, tone: 3, edge: 3 };
  const scissors = new ShaderMaterial({
    uniforms: { uTime: time },
    vertexShader: /* glsl */ `
        attribute vec4 place; attribute vec4 form; attribute vec4 state;
        attribute vec3 core; attribute vec3 tone; attribute vec3 edge;
        varying vec2 vAt; varying vec4 vForm; varying vec4 vState; varying float vKind;
        varying vec3 vCore; varying vec3 vTone; varying vec3 vEdge;
        void main() {
          vForm = form; vState = state; vKind = place.w;
          vCore = core; vTone = tone; vEdge = edge;
          vec4 at = viewMatrix * vec4(place.xyz, 1.0);
          vec2 p = position.xy;
          if (place.w < 0.5) {
            // It stands on the floor and leans.
            vAt = vec2(p.x * 1.6, p.y * 0.62 + 0.5);
            at.xy += vec2(vAt.x * form.x + sin(form.z) * vAt.y * form.y * 0.6, vAt.y * form.y);
            at.z += 0.3;
          } else if (place.w > 3.5 && place.w < 4.5) {
            // Level with the blade, one end a little higher.
            vAt = p * 1.04;
            float c = cos(form.z), s = sin(form.z);
            vec3 q = vec3(vAt.x * c - vAt.y * s, 0.0, vAt.x * s + vAt.y * c) * form.x;
            q.y = vAt.y * form.y;
            at = viewMatrix * vec4(place.xyz + q, 1.0);
          } else {
            vAt = p * 1.15;
            vec2 q = vAt * form.xy;
            float c = cos(form.z), s = sin(form.z);
            at.xy += vec2(q.x * c - q.y * s, q.x * s + q.y * c);
          }
          gl_Position = projectionMatrix * at;
        }`,
    fragmentShader: /* glsl */ `
        uniform float uTime;
        varying vec2 vAt; varying vec4 vForm; varying vec4 vState; varying float vKind;
        varying vec3 vCore; varying vec3 vTone; varying vec3 vEdge;
        ${NOISE}
        /** Below 1 inside a tongue this high and wide: round at the foot, drawn out to a point. */
        float tongue(vec2 p, float high, float wide) {
          float y = p.y / high;
          if (y >= 1.0 || y <= 0.0) return 9.0;
          return abs(p.x) / (wide * sin(3.1416 * pow(y, 0.42)) * (1.0 - y * 0.3) + 0.001);
        }
        void main() {
          float seed = vForm.w, heat = vState.x, torn = vState.y, drawn = vState.z;
          float t = floor(uTime * ${TWOS.toFixed(1)}) / ${TWOS.toFixed(1)};
          vec2 p = vAt;
          float shape, mid, pale;
          if (vKind < 0.5) {
            float outer = 9.0, inner = 9.0, heart = 9.0;
            // One tall tongue, not in the middle, two middling ones and short ones between.
            float tall = 2.0 + floor(chance(seed * 5.3) * 3.0);
            float curl = chance(seed * 3.1) < 0.5 ? -1.0 : 1.0;
            for (int i = 0; i < 7; i++) {
              float n = float(i), side = (n - 3.0) / 3.0;
              float own = chance(n + seed * 13.0);
              float off = abs(n - tall);
              float high = off < 0.5 ? 0.98 : abs(off - 2.0) < 0.5 ? 0.6 + 0.12 * own : 0.28 + 0.14 * own;
              high *= 0.9 + 0.1 * chance(n * 3.1 + seed + t * 0.7);
              float bend = sin(p.y * 4.6 - t * 7.0 + own * 6.28) * 0.17 * smoothstep(0.0, 0.5, p.y) + side * p.y * (0.4 + 0.5 * p.y);
              // Its tip hooks over.
              bend += curl * (0.12 + 0.2 * own) * pow(clamp(p.y / high, 0.0, 1.0), 2.5) * high;
              // The outer ones stand further forward, as round a hearth.
              vec2 q = vec2(p.x - side * 0.6 - bend, p.y - 0.1 * side * side);
              float wide = (0.27 + 0.14 * own) * (0.75 + 0.35 * high) * (1.0 - 0.5 * torn);
              outer = min(outer, tongue(q, high, wide));
              inner = min(inner, tongue(q, high * 0.86, wide * 0.7));
              heart = min(heart, tongue(q, min(high * 0.7, 0.4) * mix(0.5, 1.0, heat), wide * mix(0.25, 0.55, heat)));
            }
            // They share one body at the foot.
            vec2 foot = p - vec2(0.0, 0.13);
            // It licks out over the floor in uneven points.
            float lick = abs(fract(foot.x * 1.9 + seed * 5.0) - 0.5) * 2.0;
            lick = mix(lick, abs(fract(foot.x * 3.7 + seed * 3.0) - 0.5) * 2.0, 0.35);
            foot.y *= foot.y < 0.0 ? mix(0.8, 2.3, lick) : 1.0;
            outer = min(outer, length(foot / vec2(0.84, 0.17)));
            inner = min(inner, length(foot / vec2(0.74, 0.12)));
            heart = min(heart, length(foot / vec2(0.6, 0.075 * step(0.05, heat) + 0.001)));
            // It tears open from the middle of its foot.
            float jag = abs(fract(p.x * 2.3 + seed) - 0.5) * 0.3 + abs(fract(p.x * 5.1 + seed * 2.0 + t) - 0.5) * 0.12;
            float cut = torn * 1.35 - abs(p.x) * 0.42 * (1.0 - torn) - jag * min(1.0, torn * 5.0);
            float over = torn > 0.0 ? (p.y - cut) / 0.05 : 9.0;
            shape = inside(outer) * clamp(over, 0.0, 1.0);
            mid = inside(inner) * step(1.0, over);
            pale = inside(heart) * step(2.0, over);
          } else if (vKind < 1.5) {
            // A burning lump, its head at the lower end, its tail torn by the fall.
            vec2 q = p - vec2(0.0, -0.58);
            float a = atan(q.y, q.x);
            float r = 0.38 * (1.0 + 0.13 * sin(a * 3.0 + seed * 9.0) + 0.09 * sin(a * 5.0 - seed * 5.0));
            float head = length(q) / r;
            float u = clamp((p.y + 0.58) / 1.55, 0.0, 1.0);
            float rag = 0.8 + 0.4 * abs(fract(u * 4.0 - t * 5.0 + seed) - 0.5);
            float x = p.x + sin(u * 7.0 - t * 14.0 + seed * 6.0) * 0.12 * u;
            float tail = p.y < -0.58 ? 9.0 : abs(x) / (0.36 * pow(1.0 - u, 0.75) * rag + 0.001);
            float thin = p.y < -0.58 ? 9.0 : abs(x) / (0.22 * pow(max(0.0, 1.0 - u * 1.35), 0.8) * rag + 0.001);
            shape = inside(min(head, tail));
            mid = inside(min(head * 1.25, thin));
            pale = inside(length(q - vec2(0.03, -0.04)) / r * 1.75);
          } else if (vKind < 2.5) {
            // A torn scrap: pointed at both ends, bent, fuller at the head.
            float x = p.x + sin(p.y * 2.2 + seed * 6.0) * 0.28;
            float y = clamp(p.y, -1.0, 1.0);
            // Bitten on one side.
            float bite = 0.3 * max(0.0, 1.0 - abs(y + 0.15 + 0.5 * seed) * 3.2);
            float full = 0.72 * pow(1.0 - y * y, 0.7) * (0.8 - 0.55 * y) - bite * step(0.0, x);
            float d = abs(p.y) > 1.0 ? 9.0 : abs(x) / max(0.001, full);
            shape = inside(d);
            mid = inside(d * 1.5);
            pale = inside(d * mix(9.0, 2.1, heat));
          } else if (vKind > 16.5) {
            // A thrown knife, point first: a broad leaf, a thin handle with a ring at its end, a short streak behind.
            float x = abs(p.x), y = p.y;
            float leaf = y < 0.0 || y > 1.0 ? 9.0 : x / (0.95 * min((1.0 - y) / 0.62, 0.35 + y * 1.71) + 0.001);
            float handle = y < -0.3 || y > 0.05 ? 9.0 : x / 0.26;
            float far = length(vec2(p.x, (y + 0.42) * vForm.y / vForm.x));
            float eye = abs(far - 0.42) / 0.17;
            float streak = y > -0.52 || y < -1.0 ? 9.0 : x / (0.5 * (1.0 + y) + 0.001);
            shape = inside(min(min(leaf, handle), min(eye, streak)));
            // One side of the blade is in the light.
            mid = inside(min(leaf * 1.3, streak));
            pale = inside(min(leaf * 1.5, streak * mix(9.0, 1.0, heat))) * step(0.0, max(p.x, -0.5 - y));
          } else if (vKind > 15.5) {
            // The trail of a bolt: thickest behind its head, its end torn off first.
            float u = clamp((p.y + 1.0) * 0.5, 0.0, 1.0), span = vForm.y / vForm.x;
            float s = u * span;
            float x = p.x, wide = pow(u, 0.75) * sqrt(clamp((1.0 - u) * 5.0, 0.0, 1.0)), thin = 0.55;
            if (drawn < 0.5) {
              // It licks: waves that grow towards its end, and flames that part from it.
              x += sin(s * 1.7 - t * 21.0 + seed * 6.0) * 0.3 * (1.0 - u);
              float f = fract(s * 0.62 + t * 3.0 + seed);
              wide *= 0.45 + 0.55 * (f < 0.7 ? f / 0.7 : (1.0 - f) / 0.3);
            } else if (drawn < 1.5) {
              // Straight sides: one splinter behind the other, smaller and smaller.
              float f = fract(s * 0.42 + seed);
              x += (chance(floor(s * 0.42 + seed) + seed) - 0.5) * 0.7 * (1.0 - u);
              wide *= f < 0.72 ? f / 0.72 : (1.0 - f) / 0.28;
              thin = 0.62;
            } else if (drawn < 2.5) {
              float i = floor(s * 0.9), f = fract(s * 0.9);
              x -= mix(chance(i + seed * 31.0 + t) - 0.5, chance(i + 1.0 + seed * 31.0 + t) - 0.5, f) * 1.3 * (1.0 - u * u);
              wide *= 0.34;
            }
            float d = abs(x) / (0.92 * wide * (1.0 - 0.7 * torn) + 0.001);
            if (drawn > 6.5) {
              float swing = 0.62 * sin(s * 1.5 - t * 13.0) * (0.25 + 0.75 * (1.0 - u * u));
              float rag = 0.7 + 0.6 * abs(fract(s * 0.9 + t * 2.0) - 0.5);
              float strand = 0.3 * rag * min(1.0, u * 2.2) + 0.001;
              d = min(abs(x - swing) / strand, abs(x + swing) / (strand * 0.72));
            } else if (drawn > 5.5) {
              // Every third bead is a bubble.
              float i = floor(s / 0.9), own = chance(i + seed * 7.0);
              float r = (0.3 + 0.5 * own) * (0.35 + 0.65 * u) * (1.0 - 0.6 * torn);
              float far = length(vec2(x - (own - 0.5) * 0.7, (fract(s / 0.9) - 0.5) * 1.8)) / r;
              d = mod(i, 3.0) < 0.5 ? max(far, 1.62 - far) : far;
            } else if (drawn > 4.5) {
              float side = u < 0.3 || u > 0.93 ? 9.0 : abs(abs(x) - 0.68) / 0.1;
              d = min(abs(x) / (0.36 * sqrt(u) * (1.0 - torn) + 0.001), side);
            } else if (drawn > 3.5) {
              float r = 0.95 * (0.3 + 0.7 * u);
              vec2 q = vec2(x, (fract(s / 1.0 - t * 2.0) - 0.5) * 2.0);
              d = max(length(q) / r, 2.0 - length(q + vec2(0.0, 0.5 * r)) / (0.92 * r));
            }
            if (abs(p.y) > 1.0 || u < torn) d = 9.0;
            shape = inside(d);
            mid = inside(d / (thin + 0.2));
            pale = inside(d / (0.1 + 0.36 * u)) * step(0.3, u) * step(0.01, heat);
          } else if (vKind > 14.5) {
            // Lightning along a line: a kink every little way, short arms, and nothing round.
            float u = (p.y + 1.0) * vForm.y / vForm.x / 1.5, i = floor(u), f = u - i;
            float a = (chance(i + seed * 31.0 + t) - 0.5) * 1.15;
            float b = (chance(i + 1.0 + seed * 31.0 + t) - 0.5) * 1.15;
            float slant = 1.0 / sqrt(1.0 + (b - a) * (b - a) / 2.25);
            float ends = 1.0 - 0.75 * smoothstep(0.55, 1.0, p.y);
            float line = abs(p.y) > 1.0 ? 9.0 : abs(p.x - mix(a, b, f)) * slant / (0.23 * ends * (1.0 - 0.55 * torn));
            float way = a > 0.0 ? 1.0 : -1.0;
            float arm = chance(i * 1.9 + seed * 17.0 + t) < 0.5 || abs(p.y) > 0.96 ? 9.0
              : abs(p.x - a - way * f * 0.62) * 0.9 / (0.15 * (1.0 - f) + 0.001);
            if (chance(i * 2.3 + seed * 5.0) < torn) line = arm = 9.0;
            shape = inside(min(line, arm));
            mid = inside(min(line * 1.45, arm * 1.7));
            pale = inside(line * mix(9.0, 2.1, heat));
          } else if (vKind > 13.5) {
            // A chip of slab: four uneven sides, its upper face in the light.
            float own = chance(seed * 5.1) - 0.5;
            float d = max(max(p.x + p.y * (0.3 + 0.3 * own), -p.x * 0.95 + p.y * 0.25), max(p.y * 1.35 - p.x * 0.3 * own, -p.y * 1.25 + p.x * 0.3)) / 0.78;
            shape = inside(d);
            mid = inside(d * 1.28);
            pale = mid * step(0.12, p.y - 0.35 * p.x);
          } else if (vKind > 12.5) {
            // A lump of dust: three rounds on a level foot, lit from the upper left.
            float own = chance(seed * 3.7) - 0.5;
            vec2 l = vec2(-0.46, -0.22), r = vec2(0.45, -0.28), m = vec2(0.3 * own, 0.18);
            float d = min(min(length(p - l) / 0.5, length(p - r) / 0.46), length(p - m) / 0.64);
            vec2 q = p - vec2(-0.09, 0.11);
            float e = min(min(length(q - l) / 0.42, length(q - r) / 0.38), length(q - m) / 0.54);
            float foot = step(-0.6 - 0.06 * sin(p.x * 7.0 + seed * 9.0), p.y);
            shape = inside(d) * foot;
            mid = inside(e) * shape;
            pale = inside(length(q - m - vec2(-0.1, 0.14)) / 0.3) * step(0.5, heat);
          } else if (vKind > 11.5) {
            // An arrow in the upper half, the streak behind it in the lower.
            float x = abs(p.x), y = p.y;
            float shaft = y < 0.0 || y > 0.8 ? 9.0 : x / 0.2;
            float tip = y < 0.7 || y > 1.0 ? 9.0 : x / (0.75 * (1.0 - y) / 0.3 + 0.001);
            float vane = y < 0.02 || y > 0.24 ? 9.0 : x / (0.7 * (1.0 - 0.6 * (y - 0.02) / 0.22));
            float streak = y > 0.0 || y < -1.0 ? 9.0 : x / (0.34 * (1.0 + y) + 0.001);
            shape = inside(min(min(shaft, tip), min(vane, streak)));
            mid = inside(min(min(tip * 1.3, vane * 1.35), streak));
            pale = inside(min(tip * 1.9, streak * mix(9.0, 1.0, heat)));
          } else if (vKind > 10.5) {
            // An upright blade of light.
            float y = clamp(abs(p.y), 0.0, 1.0);
            float d = abs(p.y) > 1.0 ? 9.0 : abs(p.x) / (0.95 * pow(1.0 - y, 0.8) + 0.001);
            shape = inside(d);
            mid = inside(d * 1.45);
            pale = inside(d * mix(9.0, 2.5, heat));
          } else if (vKind > 9.5) {
            // A ragged wisp: a head, and a tail that curls in.
            float side = abs(drawn) > 1.5 ? sign(drawn) : chance(seed * 7.7) < 0.5 ? -1.0 : 1.0;
            float u = clamp((0.45 - p.y) / 1.45, 0.0, 1.0);
            float rag = 0.75 + 0.5 * abs(fract(u * 3.0 - t * 3.0 + seed) - 0.5);
            float x = p.x - side * (0.75 * u * u - 0.35 * u) - side * 0.08;
            float tail = p.y > 0.45 || p.y < -1.0 ? 9.0 : abs(x) / (0.44 * pow(1.0 - u, 0.8) * rag + 0.001);
            float head = length(p - vec2(side * 0.08, 0.45)) / 0.46;
            shape = inside(min(head, tail));
            mid = inside(min(head * 1.35, tail * 1.8));
            pale = inside(head * mix(9.0, 2.2, heat));
          } else if (vKind > 8.5) {
            // A heavy drop, its tail behind it.
            vec2 q = p - vec2(0.0, 0.42);
            float tail = p.y > 0.42 || p.y < -1.0 ? 9.0 : abs(p.x) / (0.5 * pow((p.y + 1.0) / 1.42, 1.3) + 0.001);
            float d = min(length(q) / 0.5, tail);
            shape = inside(d);
            mid = inside(min(length(q) / 0.5 * 1.35, tail * 1.9));
            pale = inside(length(q - vec2(-0.12, 0.12)) / 0.5 * mix(9.0, 2.6, heat));
          } else if (vKind > 7.5) {
            // One thick forked line: straight pieces, kinks, no curves. Another at every drawing.
            float own = floor(chance(seed + t) * 4.0) * 0.25;
            float zig = (abs(fract(p.y * 0.95 + own) - 0.5) * 4.0 - 1.0) * 0.36;
            float y = abs(p.y);
            float line = y > 1.0 ? 9.0 : abs(p.x - zig * (1.0 - y * 0.6)) / (0.24 * (1.0 - y * 0.75));
            float v = 0.2 - p.y;
            float arm = v < 0.0 || v > 0.75 ? 9.0 : abs(p.x - (own < 0.5 ? 1.0 : -1.0) * v * 1.1) / (0.17 * (1.0 - v / 0.75) + 0.001);
            float d = min(line, arm);
            shape = inside(d);
            mid = inside(d * 1.5);
            pale = inside(line * mix(9.0, 2.4, heat));
          } else if (vKind > 6.5) {
            // A splinter: straight edges, and one of its two faces in the light.
            float y = p.y;
            float wide = y > 0.3 ? (1.0 - y) / 0.7 : (y + 1.0) / 1.3;
            float x = p.x - 0.14 * (chance(seed * 3.3) - 0.5) * (1.0 - y);
            float d = abs(y) > 1.0 ? 9.0 : abs(x) / (0.72 * wide + 0.001);
            shape = inside(d);
            mid = inside(d * 1.4);
            pale = inside(d * 1.4) * step(x, 0.0) * step(0.5, heat);
          } else if (vKind > 5.5) {
            // A crescent, its back to the front.
            float back = length(p) / 0.98, hollow = length(p + vec2(0.0, 0.52)) / 0.92;
            shape = inside(back) * (1.0 - inside(hollow));
            mid = inside(back * 1.09) * (1.0 - inside(hollow / 1.1));
            pale = inside(back * 1.2) * (1.0 - inside(hollow / 1.24)) * step(0.5, heat);
          } else if (vKind > 4.5) {
            // A star of four points where a blow lands.
            vec2 a = abs(p);
            float d = pow(sqrt(a.x) + sqrt(a.y), 2.0);
            shape = inside(d);
            mid = inside(d * 1.45);
            pale = inside(d * mix(9.0, 2.6, heat));
          } else if (vKind > 3.5) {
            // One sweep of a blade: thin where it came from, thickest just behind its head.
            float half_ = vState.w;
            float r = length(p);
            float u = (half_ - atan(p.y, p.x)) / (2.0 * half_);
            float own = floor(u * 7.0 + seed * 5.0);
            float thick = drawn * pow(clamp(u, 0.0, 1.0), 1.5) * sqrt(clamp((1.0 - u) * 5.0, 0.0, 1.0));
            // It wears away from the tail and from the inside, in uneven bites.
            thick *= 1.0 - torn * (0.45 + 0.5 * chance(own + seed * 9.0));
            float outer = 1.0 - 0.035 * sin(u * 9.0 + seed * 6.0) * (1.0 - u);
            float d = u <= torn * 0.55 || u >= 1.0 ? 9.0 : (outer - r) / max(0.0005, thick);
            float w = clamp(fwidth(r) / max(0.0005, thick), 0.002, 0.5);
            float on = smoothstep(-w, w, d);
            shape = d > 8.0 ? 0.0 : on * (1.0 - smoothstep(1.0 - w, 1.0 + w, d));
            mid = 1.0 - smoothstep(0.66 - w, 0.66 + w, d);
            pale = (1.0 - smoothstep(0.3 - w, 0.3 + w, d)) * step(0.45, u) * step(0.5, heat);
          } else {
            // A thin ring seen aslant, drawn round once, with a bead that runs along it.
            float flat_ = vState.w;
            vec2 q = vec2(p.x, p.y / flat_);
            float r = length(q);
            float d = abs(r - 0.95) * r / max(0.001, length(vec2(q.x, q.y / flat_)));
            float a = fract(atan(q.y, q.x) / 6.2832 + 1.0);
            float whole = step(fract(a + seed), drawn);
            float part = fract(a * 5.0 + seed * 3.0);
            if (torn > 0.0) whole *= step(part, 1.0 - torn) * step(0.12, part);
            float line = 0.026 / vForm.x;
            vec2 bead = 0.95 * vec2(cos(t * 1.7 + seed * 6.28), sin(t * 1.7 + seed * 6.28) * flat_);
            float dot_ = length(p - bead) / (line * 2.7);
            dot_ = torn > 0.0 || drawn < 1.0 ? 9.0 : dot_;
            shape = max(inside(d / (line * 1.75)) * whole, inside(dot_));
            mid = max(inside(d / line) * whole, inside(dot_ * 1.45));
            pale = max(inside(d / (line * 0.5)) * whole * step(q.y, 0.0), inside(dot_ * 2.4));
          }
          if (torn > 0.0 && vKind > 5.5 && vKind < 14.5) {
            // It goes from its foot up, so that the floor shows first.
            float jag = abs(fract(p.x * 1.7 + seed) - 0.5) * 0.5 + abs(fract(p.x * 4.3 + seed * 2.0) - 0.5) * 0.2;
            float over = (p.y + 1.1 - torn * 2.1 + jag * (1.0 - torn)) / 0.07;
            shape *= clamp(over, 0.0, 1.0);
            mid *= step(1.0, over);
          }
          if (shape < 0.01) discard;
          vec3 tint = mix(mix(vEdge, vTone, mid), vCore, pale * step(0.001, mid));
          gl_FragColor = vec4(tint, shape);
          #include <colorspace_fragment>
        }`,
    transparent: true,
    depthWrite: false,
    // A sweep is seen from above.
    side: DoubleSide,
    forceSinglePass: true,
  });
  const air = quads(MOST_AIR, paper, scissors);
  air.mesh.renderOrder = 21;
  // Over the ground it stands on, under every warning.
  const low = quads(MOST_LOW, paper, scissors);
  low.mesh.renderOrder = 1.5;

  const floor = quads(
    MOST_FLOOR,
    { place: 4, state: 2, core: 3, tone: 3, edge: 3, near: 4, off: 4 },
    new ShaderMaterial({
      vertexShader: /* glsl */ `
        attribute vec4 place; attribute vec2 state;
        attribute vec3 core; attribute vec3 tone; attribute vec3 edge;
        attribute vec4 near; attribute vec4 off;
        varying vec4 vNear; varying vec4 vOff;
        varying vec2 vAt; varying vec2 vState; varying float vSeed;
        varying vec3 vCore; varying vec3 vTone; varying vec3 vEdge;
        void main() {
          vAt = position.xy; vState = state; vSeed = place.w;
          vNear = near / place.z; vOff = off / place.z;
          vCore = core; vTone = tone; vEdge = edge;
          gl_Position = projectionMatrix * viewMatrix *
            vec4(place.x + position.x * place.z, 0.02, place.y + position.y * place.z, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vAt; varying vec2 vState; varying float vSeed;
        varying vec3 vCore; varying vec3 vTone; varying vec3 vEdge;
        varying vec4 vNear; varying vec4 vOff;
        ${NOISE}
        float room(int k) { return k < 4 ? vNear[k] : vOff[k - 4]; }
        void main() {
          float r = length(vAt), a = atan(vAt.y, vAt.x) / 6.2832 + 0.5;
          // It ends where the floor does.
          float way = fract(a + 0.5) * 8.0;
          int k = int(way) % 8;
          if (r > mix(room(k), room((k + 1) % 8), fract(way))) discard;
          a = fract(a + 0.035 * sin(a * 12.5664 + vSeed * 20.0) + 1.0);
          // Nine uneven points, straight between them.
          float n = a * 9.0, i = floor(n), f = n - i;
          float tip = mix(0.62, 1.0, chance(i + vSeed * 7.0));
          float star = mix(0.42, tip, pow(abs(f - 0.5) * 2.0, 1.6) * step(0.5, f) + pow(1.0 - f, 3.0) * step(f, 0.5) * 0.4);
          float left = vState.y;
          float shape = inside(r / (star * left + 0.001));
          if (shape < 0.01) discard;
          // A few cracks that run out from the middle and glow until they cool.
          float m = a * 5.0 + vSeed, j = floor(m);
          // Each kinks to and fro.
          float off = fract(m) - 0.5 + 0.16 * (abs(fract(r * 3.1 + chance(j + vSeed)) - 0.5) * 2.0 - 0.5);
          float across = abs(off) * 6.2832 / 5.0 * r;
          float far = (0.42 + 0.4 * chance(j + vSeed * 3.0)) * vState.x;
          float taper = max(0.0, 1.0 - r / (far + 0.001));
          float crack = inside(across / (0.022 * taper + 0.0005)) * step(r, far);
          float hot = inside(across / (0.009 * taper + 0.0005)) * step(r, far * 0.8);
          vec3 tint = mix(vEdge * 0.05, vEdge * 0.16, step(star * left * 0.85, r));
          tint = mix(mix(tint, vTone, crack), vCore, hot);
          gl_FragColor = vec4(tint, shape * mix(0.82, 1.0, crack));
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      forceSinglePass: true,
      // It lies on uneven stones.
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -60,
    }),
  );
  // Under the fight's own drawings on the floor, warnings above all.
  floor.mesh.renderOrder = 0;

  const inks = (t: Tones) => [t.core.toArray(), t.color.toArray(), t.edge.toArray()];
  return {
    meshes: [air.mesh, floor.mesh, low.mesh],
    show(cutouts, marks, near) {
      const cut = (c: Cutout) => [
        [...c.at, CUT[c.kind]],
        [c.wide, c.high, c.turn ?? 0, c.seed],
        [
          c.heat ?? 0,
          c.torn ?? 0,
          c.drawn ?? 1,
          c.kind === "ring" ? c.high / c.wide : (c.half ?? 0),
        ],
        ...inks(c.tones),
      ];
      air.fill(cutouts.map(cut));
      low.fill(near.map(cut));
      floor.fill(
        marks.map((s) => [
          [...s.at, s.radius, s.seed],
          [s.glow, s.left],
          ...inks(s.tones),
          s.room?.slice(0, 4) ?? FAR,
          s.room?.slice(4) ?? FAR,
        ]),
      );
    },
  };
}
