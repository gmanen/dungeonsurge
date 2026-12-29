/**
 * The outer shape of real bodies (skins.json), measured in the workshop from a body with bones, muscles and fat
 * (`tools/kit/anatomy.py`): a few for each base, slim, heavy, strong and so on. The settings of a body blend them. Of the
 * anatomy nothing comes along but these outlines: how far the skin is from the middle of the trunk, a leg or an arm, all
 * round, from below to above. Clothes keep the distance they have from the body they were made on.
 */
import { MathUtils } from "three";
import data from "./skins.json";
import { breastsOf } from "./breasts.ts";
import { ARM, armOf, type Going } from "./space.ts";

export type Settings = Readonly<
  Record<"weight" | "muscle" | "shoulders" | "waist" | "hips" | "bust", number>
>;
type Skins = Readonly<Record<string, string>>;

const { smoothstep: smooth, lerp, clamp } = MathUtils;
const N = data.angles;
const TURN = Math.PI * 2;

/** What the tables hold, one after the other. */
const [T, L, A] = [data.trunk[2]!, data.leg[2]!, data.arm[2]!];
const AT = {
  trunk: 0,
  spine: T * N,
  leg: T * N + T,
  axis: T * N + T + L * N,
  arm: T * N + T + L * N + 2 * L,
  shoulder: T * N + T + L * N + 2 * L + A * N,
};
const SIZE = AT.shoulder + 1;

const bytes = (text: string): Uint8Array => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
const metres = (steps: Int16Array): Float32Array => Float32Array.from(steps, (k) => k * data.step);
let made: Float32Array | null = null;
/** The body all clothes are made on. */
const madeBody = (): Float32Array => (made ??= metres(new Int16Array(bytes(data.made).buffer)));
const read = new Map<string, Float32Array>();
function skin(of: string, name: string): Float32Array | null {
  const text = (data.skins as Record<string, Skins>)[of]?.[name];
  if (!text) return null;
  const key = `${of} ${name}`;
  if (!read.has(key)) read.set(key, metres(new Int16Array(bytes(text).buffer)));
  return read.get(key)!;
}

/** How much of each saved body somebody has. */
function sharesOf(s: Settings): Record<string, number> {
  const [heavy, strong] = [Math.max(0, s.weight), Math.max(0, s.muscle)];
  const both = Math.min(1, heavy) * Math.min(1, strong);
  return {
    base: 1,
    heavy: heavy - both,
    strong: strong - both,
    both,
    slim: Math.max(0, -s.weight) / 0.35,
    soft: Math.max(0, -s.muscle) / 0.15,
    shoulders: s.shoulders,
    waist: Math.max(0, s.waist) / 0.5,
    narrow: Math.max(0, -s.waist) / 0.6,
    hips: Math.max(0, s.hips) / 0.5,
    lean: Math.max(0, -s.hips) / 0.3,
    chest: s.bust / 0.15,
  };
}

/** A value between four neighbours, without a kink at any of them. */
function between(a: number, b: number, c: number, d: number, t: number): number {
  return ((a * (1 - t) ** 3 + b * (3 * t ** 3 - 6 * t * t + 4) + c * (-3 * t ** 3 + 3 * t * t + 3 * t + 1) + d * t ** 3) / 6); // prettier-ignore
}

/** One of the tables: rows of places round a middle, evenly spaced. */
interface Round {
  of: Float32Array;
  from: number;
  rows: number;
  least: number;
  most: number;
}
const row = (r: Round, at: number): number =>
  clamp(((at - r.least) / (r.most - r.least)) * (r.rows - 1), 0, r.rows - 1);
function across(r: Round, i: number, angle: number): number {
  const k = ((angle / TURN + 0.5) * N + N) % N;
  const j = Math.floor(k);
  const start = r.from + clamp(i, 0, r.rows - 1) * N;
  const at = (n: number): number => r.of[start + ((j + n + N) % N)]!;
  return between(at(-1), at(0), at(1), at(2), k - j);
}
function out(r: Round, at: number, angle: number): number {
  const k = row(r, at);
  const i = Math.floor(k);
  return between(across(r, i - 1, angle), across(r, i, angle), across(r, i + 1, angle), across(r, i + 2, angle), k - i); // prettier-ignore
}
/** How thick it is there, all round. */
const round = (r: Round, at: number): number =>
  Array.from({ length: N }, (_, j) => out(r, at, (j / N - 0.5) * TURN)).reduce((a, b) => a + b) / N;
function single(of: Float32Array, from: number, r: Round, at: number): number {
  const k = row(r, at);
  const i = Math.floor(k);
  const v = (n: number): number => of[from + clamp(i + n, 0, r.rows - 1)]!;
  return between(v(-1), v(0), v(1), v(2), k - i);
}

/** Cloth goes straight over a hollow: the outline as a thread drawn round these points has it. */
function thread(
  points: ReadonlyArray<readonly [number, number]>,
  into: Float32Array,
  start: number,
): void {
  const reach = Array.from({ length: N }, (_, i) => {
    const a = (i / N - 0.5) * TURN;
    return points.reduce((most, [x, z]) => Math.max(most, x * Math.sin(a) + z * Math.cos(a)), 0);
  });
  for (let i = 0; i < N; i++) {
    let r = Infinity;
    for (let n = -N / 4 + 1; n < N / 4; n++)
      r = Math.min(r, reach[(i + n + N) % N]! / Math.cos((n / N) * TURN));
    into[start + i] = r;
  }
}

/** The rows of a skirt: from the ankles to the hips, round both legs. */
const SKIRT = { least: data.leg[0]!, most: data.leg[1]!, rows: L };

/** Everything one body needs: its skin, and the thread round it. */
interface Outline {
  trunk: Round;
  leg: Round;
  arm: Round;
  cloth: Round;
  skirt: Round;
  of: Float32Array;
}
function outlineOf(of: Float32Array): Outline {
  const [trunk, leg, arm] = (
    [
      [AT.trunk, data.trunk],
      [AT.leg, data.leg],
      [AT.arm, data.arm],
    ] as const
  ).map(([from, [least, most, rows]]) => ({ of, from, least: least!, most: most!, rows: rows! })) as [Round, Round, Round]; // prettier-ignore
  const angle = (j: number): number => (j / N - 0.5) * TURN;
  const cloth = new Float32Array(T * N);
  for (let i = 0; i < T; i++)
    thread(Array.from({ length: N }, (_, j) => {
      const r = of[AT.trunk + i * N + j]!;
      return [r * Math.sin(angle(j)), r * Math.cos(angle(j))] as const;
    }), cloth, i * N); // prettier-ignore
  const skirt = new Float32Array(L * N);
  for (let i = 0; i < L; i++) {
    const [x, z] = [of[AT.axis + 2 * i]!, of[AT.axis + 2 * i + 1]!];
    thread(Array.from({ length: 2 * N }, (_, k) => {
      const [j, side] = [k % N, k < N ? 1 : -1];
      const r = of[AT.leg + i * N + j]!;
      return [side * (x + r * Math.sin(angle(j))), r * Math.cos(angle(j)) + z - middle(of, i)] as const;
    }), skirt, i * N); // prettier-ignore
  }
  return { trunk, leg, arm, of, cloth: { ...trunk, of: cloth, from: 0 }, skirt: { ...SKIRT, of: skirt, from: 0 } }; // prettier-ignore
}
const middle = (of: Float32Array, i: number): number => of[AT.axis + 2 * i + 1]!;
let ours: Outline | null = null;

const kept = new Map<string, Outline>();
function blended(base: string, s: Settings): Outline {
  const shares = Object.entries(sharesOf(s)).filter(([, much]) => much !== 0);
  const key = `${base} ${JSON.stringify(shares)}`;
  const had = kept.get(key);
  if (had) return had;
  const sum = Float32Array.from(madeBody());
  for (const [name, much] of shares) {
    const from = skin(base, name);
    if (from) for (let i = 0; i < SIZE; i++) sum[i]! += much * from[i]!;
  }
  const own = outlineOf(sum);
  if (kept.size > 24) kept.delete(kept.keys().next().value!);
  kept.set(key, own);
  return own;
}

/** From the skin of one body to that of the other: inside by its share, outside with the distance it had. */
const onto = (r: number, from: number, to: number): number =>
  r < from ? (r * to) / from : to + r - from;

/**
 * On the shared body the shoulders lie lower under the chin than on a real one, which makes the neck look long: the head comes
 * down to them, a little forward, and the slope of the shoulders rises. In metres.
 */
export const NECK = { down: 0.016, ahead: 0.003, slope: { female: 0.007, male: 0.009 } };

export function skinGoing(base: string, settings: Settings): Going {
  const from = (ours ??= outlineOf(madeBody()));
  const to = blended(base, settings);
  const legX = (o: Outline, y: number, which: 0 | 1): number => {
    const k = row(o.leg, y);
    const i = Math.min(L - 2, Math.floor(k));
    return lerp(o.of[AT.axis + 2 * i + which]!, o.of[AT.axis + 2 * (i + 1) + which]!, k - i);
  };
  // Those of the measured bodies come to a point under cloth; ours are round (`breastsOf`).
  const size = base === "female" ? 0.4 + settings.bust : 0;
  const breasts = breastsOf(size);
  const breast = size * (0.052 - 0.0045 * size);
  const hands = lerp(1, round(to.arm, 0.61) / round(from.arm, 0.61), 0.7);
  const feet = lerp(1, round(to.leg, 0.13) / round(from.leg, 0.13), 0.5);
  const shoulder = to.of[AT.shoulder]! - from.of[AT.shoulder]!;
  const slope =
    NECK.slope[base === "male" ? "male" : "female"] + 0.005 * clamp(settings.muscle, 0, 1);

  return {
    go(p, joint) {
      const { x: x0, y, z } = p;
      const side = x0 < 0 ? -1 : 1;
      const x = Math.abs(x0);
      const arm = armOf(x, y);
      const legs = 1 - smooth(y, 0.8, 0.92);
      let [px, py, pz] = [0, y, 0];

      if (arm < 1) {
        let [tx, tz] = [0, 0];
        if (legs < 1) {
          const c = single(to.of, AT.spine, to.trunk, y);
          const r = Math.hypot(x, z);
          if (joint) [tx, tz] = [x, z + c];
          else {
            const a = Math.atan2(x, z);
            const s = out(from.trunk, y, a);
            const d = smooth(r - s, 0.003, 0.016);
            const goal = lerp(out(to.trunk, y, a), out(to.cloth, y, a), d);
            const q = onto(r, s, goal);
            [tx, tz] = [Math.sin(a) * q, Math.cos(a) * q + c];
          }
        }
        if (legs > 0) {
          const [ax, az, bx, bz] = [legX(from, y, 0), legX(from, y, 1), legX(to, y, 0), legX(to, y, 1)]; // prettier-ignore
          let [lx, lz] = [x - ax + bx, z - az + bz];
          if (!joint) {
            const foot = smooth(y, 0.07, 0.17);
            const a = Math.atan2(x - ax, z - az);
            const r = Math.hypot(x - ax, z - az);
            const s = out(from.leg, y, a);
            const S = out(to.leg, y, a);
            let q = onto(r, s, S);
            // What is right between the legs stays there, and the cloth of one never gets to the side of the other.
            const inwards = -Math.sin(a);
            if (r > s && inwards > 0.05) {
              const [was, now] = [ax / inwards - s, bx / inwards - S];
              q = S + (r - s) * clamp(now / Math.max(was, 1e-4), 0.5, 3);
            }
            // The foot is as much stouter as the ankle, only less so: its bones stay.
            q = lerp(r * feet, q, foot);
            [lx, lz] = [bx + Math.sin(a) * q, bz + Math.cos(a) * q];
            // Skirts and the tails of coats hang round both legs.
            const wide = smooth(r - s, 0.02, 0.085);
            if (wide > 0) {
              const b = Math.atan2(x, z - az);
              const w = Math.hypot(x, z - az);
              const k = lerp(w, onto(w, out(from.skirt, y, b), out(to.skirt, y, b)), foot);
              lx = lerp(lx, Math.sin(b) * k, wide);
              lz = lerp(lz, Math.cos(b) * k + bz, wide);
            }
          }
          tx = lerp(tx, lx, legs);
          tz = lerp(tz, lz, legs);
        }
        [px, pz] = [tx, tz];
        if (!joint && size > 0) {
          const full = smooth(z, -0.03, 0.1) * (1 - arm) * breasts(x, y);
          pz += breast * full;
          py -= 0.16 * breast * full;
        }
      }

      if (arm > 0) {
        const [v, w] = [y - ARM.y, z - ARM.z];
        const spine = single(to.of, AT.spine, to.trunk, ARM.y);
        let [ay, az] = [v, w];
        if (!joint) {
          const hand = smooth(x, 0.6, 0.68);
          const a = Math.atan2(w, v);
          const r = Math.hypot(v, w);
          const q = lerp(onto(r, out(from.arm, x, a), out(to.arm, x, a)), r * hands, hand);
          [ay, az] = [Math.cos(a) * q, Math.sin(a) * q];
        }
        px = lerp(px, x + shoulder, arm);
        py = lerp(py, ARM.y + ay, arm);
        pz = lerp(pz, ARM.z + az + spine, arm);
      }
      // The muscle from the neck to the shoulder, which the shared body hardly has: cloth over it rises too.
      if (!joint) py += slope * (1 - smooth(x, 0.045, 0.14)) * (1 - smooth(z, -0.005, 0.04)) * smooth(y, 1.3, 1.385) * (1 - smooth(y, 1.4, 1.46)); // prettier-ignore
      p.set(side * px, py, pz);
    },
    juts: [-NECK.down, NECK.ahead],
    neck: neckOf(base, settings),
    throat: base === "male" ? 1.12 : 1,
  };
}

/** How much thicker the neck is than the one all heads were made with. */
function neckOf(base: string, settings: Settings): number {
  const from = (ours ??= outlineOf(madeBody()));
  return out(blended(base, settings).trunk, 1.42, 0) / out(from.trunk, 1.42, 0);
}
