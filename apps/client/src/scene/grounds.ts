/**
 * Ground that burns, is frozen or is charged, for as long as it lasts: a
 * drawing on the floor in the shapes of its kind of magic, and low pieces of it
 * that stand there. Its edge is exact from the first moment to the last, for
 * the player reads it. All of it lies under the warnings. Distances are in
 * scene units, times in seconds.
 */
import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Mesh,
  ShaderMaterial,
  type IUniform,
} from "three";
import { TWOS, type Cutout, type Tones } from "./cutouts.ts";
import { upright } from "./eruptions.ts";

type Spot = readonly [x: number, z: number];

/** How far the floor goes from the middle of a ground, in one direction. */
export interface Ray {
  angle: number;
  /** Up to the ground's own edge, or to the foot of a wall before it. */
  edge: number;
}

export interface Lasting {
  /** The same as long as it lies there. */
  id: string;
  at: Spot;
  radius: number;
  /** All the way round, evenly. */
  rays: readonly Ray[];
  /** The kind of magic: `shape` in looks.json. */
  shape: string;
  tones: Tones;
  /** Seconds until it is gone. */
  left: number;
}

/** The kinds that have a drawing of their own, as the shader numbers them; the others are embers in their colours. */
const DRAWN: Readonly<Record<string, number>> = { tongues: 0, splinters: 1, fork: 2, threads: 4 };
const PLAIN = 3;
/** It spreads from the middle, and falls to pieces at the end, in this long. */
const SPREADS = 0.18;
const FADES = 0.6;
/** It is drawn anew when its end has moved by more than this (a pause). */
const DRIFT = 0.12;

/** Marks an edge that lies on more ground of its kind. */
const COVERED = 2;

const fract = (v: number): number => v - Math.floor(v);
const chance = (seed: number): number => fract(Math.sin(seed * 127.1 + 11.7) * 43758.5453);
const seedOf = ([x, z]: Spot): number => fract(x * 0.371 + z * 0.733);

/** How far the floor goes from the middle of `g` towards `angle`. */
function edgeAt(g: Lasting, angle: number): number {
  const n = g.rays.length;
  const turn = fract(angle / (Math.PI * 2)) * n;
  const i = Math.floor(turn) % n;
  return Math.min(g.rays[i]!.edge, g.rays[(i + 1) % n]!.edge);
}

/** Spots spread evenly over a round patch, from the middle outwards, none less than `gap` from its edge. */
function spread(g: Lasting, count: number, gap: number): Array<{ at: Spot; own: number }> {
  const seed = seedOf(g.at);
  const spots: Array<{ at: Spot; own: number }> = [];
  for (let i = 0; i < count; i++) {
    const own = chance(seed * 9 + i * 1.7);
    // The golden angle: no two in a line, no gaps.
    const angle = i * 2.39996 + seed * 6 + (own - 0.5) * 0.5;
    const away = g.radius * Math.sqrt((i + 0.5) / count);
    if (away > edgeAt(g, angle) - gap) continue;
    spots.push({ at: [g.at[0] + Math.cos(angle) * away, g.at[1] + Math.sin(angle) * away], own });
  }
  return spots;
}

const area = (g: Lasting): number => Math.PI * g.radius * g.radius;

/** The low pieces that stand on it `age` seconds after it was laid: thinly spread, no higher than a knee. */
export function standing(g: Lasting, age: number): Cutout[] {
  const { tones } = g;
  /** Up at first, down at the end, in the steps of the drawings. */
  const up = Math.ceil(Math.min(1, age / SPREADS, g.left / 0.35) * 4) / 4;
  const out: Cutout[] = [];
  if (up <= 0) return out;
  switch (g.shape) {
    case "tongues": {
      spread(g, Math.round(3 + area(g) * 0.85), 0.32).forEach(({ at, own }, i) => {
        const high = (0.42 + 0.5 * own * own) * up;
        out.push({
          kind: "crown",
          at: [at[0], 0, at[1]],
          wide: 0.3 + 0.18 * chance(own * 7),
          high,
          turn: (own - 0.5) * 0.3,
          seed: own,
          heat: own > 0.45 ? 0.55 : 0.2,
          tones,
        });
        // A scrap goes up from every other one, again and again.
        if (i % 2) return;
        const k = fract(age / 1.3 + own * 5);
        const size = 0.085 * (1 - k) + 0.02;
        out.push({
          kind: "scrap",
          at: [at[0] + Math.sin(k * 5 + own * 9) * 0.12, high + k * 1.1, at[1]],
          wide: size,
          high: size * 1.7,
          turn: Math.sin(k * 6 + own * 6) * 0.7,
          seed: own,
          heat: k < 0.4 ? 1 : 0,
          tones,
        });
      });
      break;
    }
    case "splinters":
      spread(g, Math.round(3 + area(g) * 0.4), 0.3).forEach(({ at, own }) => {
        // Round the edge; the middle stays free for the warnings.
        const [x, z] = [at[0] - g.at[0], at[1] - g.at[1]];
        if (edgeAt(g, Math.atan2(z, x)) - Math.hypot(x, z) > 1) return;
        // Small tufts: a taller splinter between shorter ones.
        for (const side of own > 0.5 ? [0, -1, 1] : [0, 1]) {
          const big = 0.6 + 0.9 * chance(own * 23);
          const high = (side === 0 ? 0.3 : 0.14 + 0.08 * own) * big * up;
          const turn = side * (0.45 + 0.25 * own) + (own - 0.5) * 0.7;
          const foot: Spot = [at[0] - side * 0.09, at[1] - side * 0.05];
          out.push({
            kind: "splinter",
            at: upright(foot, high * 0.86, turn),
            wide: (0.1 + 0.04 * own) * (0.5 + big / 2),
            high,
            turn,
            seed: own,
            heat: 1,
            // Its foot is in the ice.
            torn: 0.13,
            tones,
          });
        }
      });
      break;
    case "fork": {
      // A few at a time, each somewhere else after two drawings.
      const spots = spread(g, Math.round(5 + area(g) * 1.2), 0.25);
      const beat = Math.floor((age * TWOS) / 2);
      const many = Math.max(2, Math.round(area(g) * 0.3));
      for (let i = 0; i < many && spots.length > 0; i++) {
        const own = chance(beat * 3.1 + i * 7.7 + seedOf(g.at));
        const { at } = spots[Math.floor(own * spots.length)]!;
        const high = (0.26 + 0.3 * chance(own * 5)) * up;
        const turn = (chance(own * 11) - 0.5) * 1.1;
        out.push({
          kind: "fork",
          at: upright(at, high, turn),
          wide: 0.26,
          high,
          turn,
          seed: own,
          heat: 1,
          tones,
        });
      }
      break;
    }
    default:
  }
  return out;
}

const FLOATS = {
  position: 3,
  /** From the middle; how far it is to the edge along this ray; whether a wall ends it here (1), or it goes on (`COVERED`). */
  local: 4,
  /** Its shape, its seed, when it was laid and when it is gone. */
  what: 4,
  core: 3,
  tone: 3,
  edge: 3,
} as const;

export interface Grounds {
  readonly mesh: Mesh;
  /** All that lies there this frame. Returns the pieces that stand on it. */
  show(grounds: readonly Lasting[]): Cutout[];
}

export function createGrounds(time: IUniform<number>): Grounds {
  const geometry = new BufferGeometry();
  const material = new ShaderMaterial({
    uniforms: { uTime: time },
    vertexShader: /* glsl */ `
      attribute vec4 local; attribute vec4 what;
      attribute vec3 core; attribute vec3 tone; attribute vec3 edge;
      varying vec4 vLocal; varying vec4 vWhat;
      varying vec3 vCore; varying vec3 vTone; varying vec3 vEdge;
      void main() {
        vLocal = local; vWhat = what;
        vCore = core; vTone = tone; vEdge = edge;
        gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec4 vLocal; varying vec4 vWhat;
      varying vec3 vCore; varying vec3 vTone; varying vec3 vEdge;
      float px;
      float chance(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      vec2 two(vec2 p) { return vec2(chance(p), chance(p + 19.19)); }
      /** 1 where \`d\` (scene units) is below 0, with an edge a pixel wide. */
      float ink(float d) { return clamp(0.5 - d / px, 0.0, 1.0); }
      float soft(vec2 p) {
        vec2 i = floor(p), f = p - i;
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(chance(i), chance(i + vec2(1, 0)), f.x), mix(chance(i + vec2(0, 1)), chance(i + vec2(1, 1)), f.x), f.y);
      }
      /** Broken into plates: how far it is to the nearest crack, the way to the middle of its plate, and which one it is. */
      float plates(vec2 p, out vec2 middle, out vec2 which) {
        vec2 n = floor(p), f = p - n, near = vec2(0.0);
        float d = 9.0;
        for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
          vec2 g = vec2(i, j), r = g + 0.12 + 0.76 * two(n + g) - f;
          if (dot(r, r) < d) { d = dot(r, r); middle = r; near = g; }
        }
        which = n + near;
        d = 9.0;
        for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
          vec2 g = near + vec2(i, j), r = g + 0.12 + 0.76 * two(n + g) - f;
          if (dot(middle - r, middle - r) > 1e-5) d = min(d, dot(0.5 * (middle + r), normalize(r - middle)));
        }
        return d;
      }
      vec4 over(vec4 on, vec3 tint, float much) {
        float all = much + on.a * (1.0 - much);
        return vec4(mix(on.rgb, tint, much / max(1e-4, all)), all);
      }
      /** Uneven points that stand on the edge and look inwards: how far they reach at \`s\` along it. */
      float points(float s, float wide, float beat) {
        float i = floor(s / wide), f = s / wide - i;
        float lean = 0.3 + 0.4 * chance(vec2(i, 3.0));
        return chance(vec2(i, beat)) * (f < lean ? f / lean : (1.0 - f) / (1.0 - lean));
      }
      void main() {
        px = max(fwidth(vLocal.x) + fwidth(vLocal.y), 1e-4) * 0.7;
        float t = floor(uTime * ${TWOS.toFixed(1)}) / ${TWOS.toFixed(1)};
        vec2 p = vLocal.xy;
        float goes = step(1.5, vLocal.w);
        float in_ = vLocal.z + 9.0 * goes, open = 1.0 - min(1.0, vLocal.w), seed = vWhat.y;
        float r = length(p), along = atan(p.y, p.x) * (r + in_);
        vec2 q = p + seed * 40.0;
        vec4 on = vec4(0.0);
        vec2 middle, which;
        // Lays one drawing over another.
        #define LAY(tint, much) on = over(on, tint, much)
        float spikes;
        if (vWhat.x < 0.5) {
          // Burnt black between the slabs, and embers in the cracks that flare up and die down.
          q += 0.1 * sin(q.yx * 3.1);
          float burnt = soft(q * 1.5) * 0.7 + soft(q * 4.1) * 0.3;
          LAY(vEdge * 0.07, 0.62 * ink((0.36 - burnt) * 0.5));
          float crack = plates(q * 1.25, middle, which) / 1.25;
          float hot = soft(q * 0.9 + vec2(floor(t * 4.0) * 0.13, 7.0));
          LAY(vEdge, ink(crack - 0.16 * max(0.0, hot - 0.36)));
          LAY(vTone, ink(crack - 0.12 * max(0.0, hot - 0.5)));
          LAY(vCore, ink(crack - 0.085 * max(0.0, hot - 0.66)));
          spikes = 0.34 * points(along, 0.3, floor(t * 6.0)) + 0.12 * points(along + 0.1, 0.13, floor(t * 12.0));
        } else if (vWhat.x < 1.5) {
          // Plates of ice with straight sides, each with one face in the light.
          float crack = plates(q * 0.95, middle, which) / 0.95;
          float own = chance(which + 5.0);
          float a = own * 6.28;
          // Quiet in the middle, where the warnings have to be read; the detail is near the edge.
          float calm = smoothstep(0.25, 1.0, in_);
          float face = step(0.0, dot(middle, vec2(cos(a), sin(a))));
          LAY(mix(vEdge, vTone, 0.05 + 0.2 * own + 0.17 * face), (0.38 + 0.14 * face) * mix(1.0, 0.2, calm) * step(0.16, own) * ink(0.025 - crack));
          LAY(vCore, mix(0.75, 0.22, calm) * ink(crack - 0.014) * step(0.3, soft(q * 1.7)));
          // Frost flowers: six arms with barbs.
          vec2 cell = floor(q / 1.15);
          vec2 f = q - (cell + 0.35 + 0.3 * two(cell + 2.0)) * 1.15;
          float big = 0.24 + 0.16 * chance(cell + 8.0);
          float turn = atan(f.y, f.x) + 6.28 * chance(cell);
          float arm = abs(mod(turn, 1.0472) - 0.5236), far = length(f);
          vec2 v = far * vec2(cos(arm), sin(arm));
          float line = max(v.y - 0.02 * (1.2 - far / big), far - big);
          float barb = abs(fract(v.x / big * 3.0 - v.y / big * 1.8) - 0.5) * big / 3.0 - 0.012;
          line = min(line, max(max(barb, v.y - 0.32 * (big - v.x)), far - big));
          // A whole one or none: by how far its middle is from the edge.
          if (chance(cell + 4.0) < 0.66 && in_ + r - length(p - f) < 1.3) LAY(vCore, ink(line));
          spikes = 0.42 * points(along, 0.34, 1.0) + 0.12 * points(along, 0.17, 2.0);
        } else if (vWhat.x < 2.5) {
          // Scorched cracks, and sparks that jump along some of them, others at every other drawing.
          q += 0.09 * (vec2(soft(q * 5.0), soft(q * 5.0 + 9.0)) - 0.5);
          float crack = plates(q * 0.8, middle, which) / 0.8;
          float beat = floor(t * 6.0);
          float live = chance(floor(q * 0.9) + beat * 1.7);
          LAY(vEdge * 0.12, 0.62 * ink(crack - 0.13 - 0.12 * soft(q * 4.0)));
          LAY(vEdge, ink(crack - 0.03));
          float wild = 0.75 + 0.5 * chance(floor(q * 7.0) + beat);
          LAY(vTone, step(0.45, live) * ink(crack - 0.062 * wild));
          LAY(vCore, step(0.45, live) * ink(crack - 0.026 * wild));
          spikes = 0.4 * points(along, 0.5, beat) * step(0.5, chance(vec2(floor(along / 0.5), beat + 3.0)));
        } else if (vWhat.x > 3.5) {
          // A web: threads from the middle outwards, and rounds that sag between them.
          float turn = atan(p.y, p.x) / 6.28318 + seed;
          float n = floor(turn * 13.0), f = fract(turn * 13.0);
          float from = 0.5 * (chance(vec2(mod(n, 13.0), 1.0)) - 0.5);
          float to = 1.0 + 0.5 * (chance(vec2(mod(n + 1.0, 13.0), 1.0)) - 0.5);
          if (f < from) { to = from; from -= 1.0; n -= 1.0; }
          else if (f > to) { from = to; to += 1.0; n += 1.0; }
          float k = (f - from) / (to - from);
          float thread = min(f - from, to - f) * 6.28318 / 13.0 * r;
          float sag = r / (1.0 - 0.2 * 4.0 * k * (1.0 - k)) + 0.06 * chance(vec2(mod(n, 13.0), 5.0));
          float round_ = abs(fract(sag / 0.3) - 0.5) * 0.3;
          // Some rounds are torn.
          round_ += step(chance(vec2(mod(n, 13.0), floor(sag / 0.3))), 0.16);
          LAY(vEdge * 0.5, 0.34);
          LAY(vTone, 0.16 * soft(q * 2.6));
          LAY(vEdge * 0.3, 0.7 * ink(min(thread, round_) - 0.036));
          LAY(vTone, ink(round_ - 0.016));
          LAY(vCore, ink(thread - 0.02));
          spikes = 0.26 * points(along, 0.42, 1.0);
        } else {
          float crack = plates(q * 1.1, middle, which) / 1.1;
          float lit = soft(q * 0.9 + floor(t * 4.0) * 0.1);
          LAY(vEdge * 0.2, 0.55 * ink(0.03 - crack));
          LAY(vTone, ink(crack - 0.1 * max(0.0, lit - 0.35)));
          spikes = 0.2 * points(along, 0.3, 1.0);
        }
        // It spreads from the middle, and goes in patches.
        float here = ink(r - (uTime - vWhat.z) / ${SPREADS.toFixed(2)} * (r + in_));
        here *= step(soft(q * 2.3), 0.05 + (vWhat.w - uTime) / ${FADES.toFixed(2)});
        on.a *= here;
        // The edge itself: a dark line on both sides, for a floor as bright as it is.
        spikes *= here * open;
        LAY(vEdge * 0.35, 0.8 * ink(in_ - 0.1 - spikes * 1.12));
        LAY(vTone, mix(0.45, 1.0, open) * ink(in_ - mix(0.035, 0.065, open) - spikes));
        LAY(vCore, open * ink(in_ - 0.022 - spikes * 0.42) * ink(0.012 - in_));
        if (on.a < 0.01) discard;
        gl_FragColor = on;
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    forceSinglePass: true,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.visible = false;
  // Over the marks of spells, under every warning.
  mesh.renderOrder = 1;
  /** What is in the mesh: when each was laid and ends, by the scene's clock. */
  let laid = new Map<string, { born: number; dies: number }>();

  function build(grounds: readonly Lasting[]): void {
    const count = grounds.reduce((sum, g) => sum + g.rays.length * 3, 0);
    const data = Object.fromEntries(
      Object.entries(FLOATS).map(([name, size]) => [name, new Float32Array(count * size)]),
    ) as Record<keyof typeof FLOATS, Float32Array>;
    let i = 0;
    for (const g of grounds) {
      const { born, dies } = laid.get(g.id)!;
      const what = [DRAWN[g.shape] ?? PLAIN, seedOf(g.at), born, dies];
      const inks = [g.tones.core, g.tones.color, g.tones.edge].map((c) => c.toArray());
      const vertex = (x: number, z: number, inside: number, walled: number) => {
        data.position.set([g.at[0] + x, 0.03, g.at[1] + z], i * 3);
        data.local.set([x, z, inside, walled], i * 4);
        data.what.set(what, i * 4);
        data.core.set(inks[0]!, i * 3);
        data.tone.set(inks[1]!, i * 3);
        data.edge.set(inks[2]!, i * 3);
        i++;
      };
      // Where grounds of a kind lie over each other, only the edge round them all is drawn.
      const others = grounds.filter((o) => o !== g && o.shape === g.shape);
      const covered = (x: number, z: number): boolean =>
        others.some((o) => {
          const [dx, dz] = [g.at[0] + x - o.at[0], g.at[1] + z - o.at[1]];
          return Math.hypot(dx, dz) < edgeAt(o, Math.atan2(dz, dx));
        });
      g.rays.forEach((a, k) => {
        const b = g.rays[(k + 1) % g.rays.length]!;
        const [ea, eb] = [Math.min(a.edge, g.radius), Math.min(b.edge, g.radius)];
        const middle = (a.angle + b.angle + (b.angle < a.angle ? Math.PI * 2 : 0)) / 2;
        const far = Math.min(ea, eb);
        const over = covered(Math.cos(middle) * far, Math.sin(middle) * far);
        const walled = over ? COVERED : far < g.radius - 0.02 ? 1 : 0;
        vertex(0, 0, Math.max(ea, eb), walled);
        vertex(Math.cos(a.angle) * ea, Math.sin(a.angle) * ea, 0, walled);
        vertex(Math.cos(b.angle) * eb, Math.sin(b.angle) * eb, 0, walled);
      });
    }
    geometry.dispose();
    for (const [name, size] of Object.entries(FLOATS))
      geometry.setAttribute(name, new BufferAttribute(data[name as keyof typeof FLOATS], size));
    geometry.setDrawRange(0, count);
  }

  return {
    mesh,
    show(grounds) {
      const now = time.value;
      const before = laid;
      let changed = before.size !== grounds.length;
      laid = new Map(
        grounds.map(({ id, left }) => {
          const was = before.get(id);
          if (was && Math.abs(was.dies - now - left) < DRIFT) return [id, was];
          changed = true;
          return [id, { born: was?.born ?? now, dies: now + left }];
        }),
      );
      if (changed) build(grounds);
      mesh.visible = grounds.length > 0;
      return grounds.flatMap((g) => standing(g, now - laid.get(g.id)!.born));
    },
  };
}
