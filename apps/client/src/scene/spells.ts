/**
 * What magic looks like from its first ring to its last spark, put together
 * from flat cut-outs (`cutouts.ts`). The rules of the fight say when it hits;
 * the drawing follows them and never holds them up. Distances are in scene
 * units, times in seconds.
 */
import type { Color, IUniform, Mesh } from "three";
import { createCutouts, TWOS, type Cutout, type Scorch, type Tones } from "./cutouts.ts";
import { ELEVATION, YAW } from "./iso.ts";

type Spot = readonly [x: number, z: number];
type Place = readonly [x: number, y: number, z: number];

/** Whether there is floor at a place, for something to land on. */
export type Open = (at: Spot) => boolean;

/** The one light all of it gives off this frame. */
export interface SpellLight {
  at: Place;
  color: Color;
  /** The pale middle of what gives it off. */
  core: Color;
  /** 1 is a spell's burst at its brightest. */
  power: number;
  /** How strongly it edges the figures round it, and how far off. */
  glow: number;
  reach: number;
}

/** A long spell on its way. */
export interface Gathering {
  /** Where it gathers: over a hand. */
  at: Place;
  /** Where the one who casts it stands. */
  feet: Spot;
  /** How far along it is, 0 to 1, and how long until it hits. */
  t: number;
  left: number;
  /** Where it will fall, once that is settled. */
  spot: Spot | null;
  /** How far round that place it reaches. */
  radius: number;
  open: Open;
  tones: Tones;
  /** The rings that show how far along it is. */
  rings: Tones;
}

/** How a blow is drawn. */
export interface Blow {
  tones: Tones;
  heavy: boolean;
  /** A companion's: smaller than the player's own. */
  quiet: boolean;
}

export interface Spells {
  readonly meshes: readonly Mesh[];
  /** Shows a long spell being cast this frame. */
  gather(who: string, spell: Gathering): void;
  /** Its caster was struck: the last ring breaks. */
  setBack(who: string): void;
  /** Fire comes down on a place, cast from `from`. */
  burst(at: Spot, from: Spot, radius: number, tones: Tones, open: Open): void;
  /** A blade sweeps round `at`, which looks along `angle`; it covers `half` of a turn to each side. */
  sweep(at: Spot, angle: number, reach: number, half: number, blow: Blow): void;
  /** A blow lands on somebody. */
  star(at: Place, blow: Blow): void;
  /** Moves all of it on and draws it. */
  draw(seconds: number): SpellLight | null;
}

/** A long spell gathers in this many steps, each with a ring of its own. */
export const STEPS = 4;
export const stepOf = (t: number): number => Math.min(STEPS, 1 + Math.floor(t * STEPS + 1e-6));

/** Each ring: its radius, how flat it lies, how it is turned. */
const RINGS = [
  [0.19, 0.42, 0.25],
  [0.29, 0.26, -0.6],
  [0.4, 0.5, 0.9],
  [0.52, 0.3, -0.12],
] as const;
/** A ring is drawn round once, and falls to pieces, in this long. */
const RING_OPENS = 0.42;
const RING_BREAKS = 0.34;
/** What was struck off comes back after this long. */
const RING_LOST = 0.6;

/** A lump is in sight this long before it lands. */
const FALL = 0.26;
/** Each drawing of the crown, a twelfth of a second long: how pale it is, how far torn. */
const HEAT = [1, 0.75, 0.3, 0];
const TORN = [0, 0, 0.14, 0.36, 0.54, 0.7, 0.84, 0.95];
/** The light of the burst, drawing by drawing. */
const LIGHT = [1, 0.62, 0.32, 0.14];
/** How tall the crown is: one and a half times a person. */
const CROWN = 3.7;
const TRACE = 1.1;
/** The flames that run out to the edge: that fast, and gone after that long. */
const RUN = 0.1;
const RUN_GONE = 0.25;
/** The light on whoever casts, step by step. */
const LIT = [0.18, 0.42, 0.75, 1.15];
/** A sweep and a star, drawing by drawing: how far each is worn away. */
const SWEEP_HEAVY = [0, 0.45, 0.85];
const SWEEP_LIGHT = [0, 0.7];
const STAR = [1, 0.62];

const fract = (v: number): number => v - Math.floor(v);
/** Always the same number for the same seed. */
const chance = (seed: number): number => fract(Math.sin(seed * 127.1 + 11.7) * 43758.5453);

const RIGHT: Spot = [Math.cos(YAW), Math.sin(YAW)];
/** Where a way through the scene leads on the screen. */
const onScreen = (x: number, y: number, z: number): [right: number, up: number] => [
  x * RIGHT[0] + z * RIGHT[1],
  (x * RIGHT[1] - z * RIGHT[0]) * Math.sin(ELEVATION) + y * Math.cos(ELEVATION),
];

export interface Lump {
  at: Spot;
  /** Lands this long after the hit. */
  late: number;
  /** 1: the one in the middle. */
  size: number;
}

/**
 * Where the burning lumps of a burst come down: the largest in the middle, at the moment of the
 * hit, five to seven round it. None lands in a wall, or on whoever cast it `from` nearby.
 */
export function lumpsOf([x, z]: Spot, from: Spot, radius: number, open: Open): Lump[] {
  const seed = fract(x * 0.371 + z * 0.733);
  const others = 5 + Math.floor(chance(seed + 3) * 3);
  const lumps: Lump[] = [
    { at: [x, z], late: 0, size: 1 },
    ...Array.from({ length: others }, (_, i): Lump => {
      const a = (seed + (i + 0.5 * chance(seed + i)) / others) * Math.PI * 2;
      const away = radius * (0.58 + 0.17 * chance(seed + i + 9));
      return {
        at: [x + Math.cos(a) * away, z + Math.sin(a) * away],
        late: 0.02 + 0.12 * chance(seed + i + 20),
        size: 0.58 + 0.14 * chance(seed + i + 30),
      };
    }),
  ];
  // A little farther out there must be floor as well: a fire is wide.
  return lumps.filter(
    ({ at, late }) =>
      late === 0 ||
      (open([x + (at[0] - x) * 1.2, z + (at[1] - z) * 1.2]) &&
        Math.hypot(at[0] - from[0], at[1] - from[1]) > 1.6),
  );
}

interface Burst {
  at: Spot;
  /** The way it was cast, one long. */
  way: Spot;
  lumps: readonly Lump[];
  radius: number;
  open: Open;
  tones: Tones;
  age: number;
}

/** Something small in flight. */
interface Bit {
  from: Place;
  /** Units a second; an ember is drawn to `to` instead. */
  speed: Place;
  to: (() => Place) | null;
  age: number;
  life: number;
  size: number;
  seed: number;
  tones: Tones;
}

interface Held {
  spell: Gathering;
  seen: boolean;
  /** How long each ring has been open; negative while it is lost. */
  rings: number[];
  /** Time until the next ember. */
  ember: number;
}

export function createSpells(time: IUniform<number>): Spells {
  const cutouts = createCutouts(time);
  const held = new Map<string, Held>();
  let broken: Array<{ at: Place; ring: number; age: number; tones: Tones }> = [];
  let bursts: Burst[] = [];
  let bits: Bit[] = [];
  let sweeps: Array<{ cut: Cutout; heavy: boolean; age: number }> = [];
  let stars: Array<{ cut: Cutout; age: number }> = [];
  let clock = 0;

  const wayOf = (from: Spot, to: Spot): Spot => {
    const far = Math.hypot(to[0] - from[0], to[1] - from[1]);
    return far < 0.01 ? [RIGHT[0], RIGHT[1]] : [(to[0] - from[0]) / far, (to[1] - from[1]) / far];
  };

  /** A lump `left` seconds before it lands: it comes from high up, over the caster's side. */
  function falling(lump: Lump, way: Spot, left: number, tones: Tones, air: Cutout[]): void {
    if (left <= 0 || left > FALL) return;
    const off: Place = [-way[0] * 2.4, 6.2, -way[1] * 2.4];
    const k = left / FALL;
    const [right, up] = onScreen(...off);
    const size = 0.42 * Math.sqrt(lump.size);
    air.push({
      kind: "lump",
      at: [lump.at[0] + off[0] * k, off[1] * k + 0.3, lump.at[1] + off[2] * k],
      wide: size,
      high: size * 1.9,
      turn: Math.atan2(-right, up),
      seed: fract(lump.late * 31 + lump.size),
      tones,
    });
  }

  function gathering(h: Held, seconds: number, air: Cutout[]): SpellLight {
    const { spell } = h;
    const step = stepOf(spell.t);
    const beat = Math.floor(clock * TWOS) / TWOS;
    for (let i = 0; i < STEPS; i++) {
      if (i >= step) {
        h.rings[i] = 0;
        continue;
      }
      h.rings[i] = (h.rings[i] ?? 0) + seconds;
      const age = h.rings[i]!;
      if (age <= 0) continue;
      const [radius, flat, turn] = RINGS[i]!;
      air.push({
        kind: "ring",
        at: spell.at,
        wide: radius,
        high: radius * (flat + 0.14 * Math.sin(beat * 0.9 + i * 2)),
        turn: turn + 0.22 * Math.sin(beat * 0.6 + i),
        seed: 0.13 + i * 0.29,
        drawn: Math.min(1, Math.ceil(age * TWOS) / TWOS / RING_OPENS),
        tones: spell.rings,
      });
    }
    // Embers rise from the floor and are drawn in, more of them at each step.
    h.ember -= seconds;
    while (h.ember <= 0) {
      h.ember += 0.55 / step;
      const a = Math.random() * Math.PI * 2;
      const away = 0.7 + Math.random() * 0.9;
      const { feet } = spell;
      bits.push({
        from: [feet[0] + Math.cos(a) * away, 0.05, feet[1] + Math.sin(a) * away],
        speed: [0, 0, 0],
        to: () => h.spell.at,
        age: 0,
        life: 0.95,
        size: 0.11 + 0.02 * step,
        seed: Math.random(),
        tones: spell.tones,
      });
    }
    if (spell.spot) {
      const way = wayOf(spell.feet, spell.spot);
      for (const lump of lumpsOf(spell.spot, spell.feet, spell.radius, spell.open))
        falling(lump, way, spell.left + lump.late, spell.tones, air);
    }
    const lit = LIT[step - 1]!;
    return {
      at: spell.at,
      color: spell.tones.color,
      core: spell.tones.core,
      power: 0.55 * lit,
      glow: 2.8 * lit,
      reach: 2.6,
    };
  }

  function bursting(b: Burst, air: Cutout[], floor: Scorch[]): SpellLight | null {
    const lean = Math.asin(Math.max(-1, Math.min(1, onScreen(b.way[0], 0, b.way[1])[0]))) * 0.55;
    b.lumps.forEach((lump, i) => {
      const age = b.age - lump.late;
      falling(lump, b.way, -age, b.tones, air);
      if (age < 0) return;
      const drawing = Math.floor(age * TWOS + 1e-6);
      const seed = fract(lump.at[0] * 0.37 + lump.at[1] * 0.59 + i * 0.31);
      if (drawing < TORN.length)
        air.push({
          kind: "crown",
          at: [lump.at[0], 0, lump.at[1]],
          wide: 1.5 * lump.size ** 0.9,
          high: CROWN * Math.cos(ELEVATION) * lump.size * (1 + 0.03 * drawing),
          turn: lean,
          seed,
          heat: HEAT[drawing] ?? 0,
          torn: TORN[drawing]!,
          tones: b.tones,
        });
      const cooling = Math.ceil(Math.max(0, 1 - age / 0.95) * 8) / 8;
      const left = Math.ceil(Math.min(1, Math.max(0, (TRACE - age) / 0.3)) * 4) / 4;
      if (left > 0)
        floor.push({
          at: lump.at,
          radius: 1.5 * lump.size ** 0.7,
          seed,
          glow: cooling,
          left,
          tones: b.tones,
        });
    });
    if (b.age < RUN_GONE) {
      // Low flames run out to the edge of what it hits, torn as they go.
      const away = b.radius * (0.4 + 0.56 * Math.min(1, b.age / RUN));
      const count = Math.round((b.radius * Math.PI * 2) / 1.7);
      const drawing = Math.floor(b.age * TWOS + 1e-6);
      for (let i = 0; i < count; i++) {
        const own = chance(i * 1.7 + b.at[0]);
        const a = ((i + 0.6 * own) / count) * Math.PI * 2;
        const far = away * (0.94 + 0.08 * own);
        const at: Spot = [b.at[0] + Math.cos(a) * far, b.at[1] + Math.sin(a) * far];
        if (!b.open(at)) continue;
        air.push({
          kind: "crown",
          at: [at[0], 0, at[1]],
          wide: 0.5 + 0.2 * own,
          high: 0.5 + 0.45 * chance(i * 3.3 + b.at[1]),
          // They lie over outwards.
          turn: onScreen(Math.cos(a), 0, Math.sin(a))[0] * 1.1,
          seed: own,
          heat: 0,
          torn: [0, 0.3, 0.6][drawing] ?? 0.8,
          tones: b.tones,
        });
      }
    }
    const light = LIGHT[Math.floor(b.age * TWOS + 1e-6)];
    if (light === undefined) return null;
    return {
      at: [b.at[0], 1.3, b.at[1]],
      color: b.tones.color,
      core: b.tones.core,
      power: light,
      glow: light * 4.5,
      reach: b.radius * 1.4,
    };
  }

  return {
    meshes: cutouts.meshes,

    gather(who, spell) {
      const h = held.get(who);
      if (h) Object.assign(h, { spell, seen: true });
      else held.set(who, { spell, seen: true, rings: [], ember: 0 });
    },

    setBack(who) {
      const h = held.get(who);
      if (!h) return;
      const last = stepOf(h.spell.t) - 1;
      if ((h.rings[last] ?? 0) <= 0) return;
      broken.push({ at: h.spell.at, ring: last, age: 0, tones: h.spell.rings });
      h.rings[last] = -RING_LOST;
    },

    burst(at, from, radius, tones, open) {
      const way = wayOf(from, at);
      const lumps = lumpsOf(at, from, radius, open);
      bursts.push({ at, way, lumps, radius, open, tones, age: 0 });
      // Scraps torn off the crown, large and uneven, up and away from the caster.
      const scraps = 9;
      for (let i = 0; i < scraps; i++) {
        const side = (i / (scraps - 1)) * 2 - 1;
        const out = side * (1.8 + Math.random() * 1.6);
        bits.push({
          from: [
            at[0] + RIGHT[0] * side * 0.8,
            0.9 + Math.random() * 1.6 * (1 - Math.abs(side) * 0.6),
            at[1] + RIGHT[1] * side * 0.8,
          ],
          speed: [
            RIGHT[0] * out + way[0] * 1.2,
            3.6 + Math.random() * 3.2,
            RIGHT[1] * out + way[1] * 1.2,
          ],
          to: null,
          // They come off once the crown stands.
          age: -0.15 - Math.random() * 0.12,
          life: 0.4 + Math.random() * 0.22,
          size: 0.11 + 0.2 * Math.random() ** 1.6,
          seed: Math.random(),
          tones,
        });
      }
    },

    sweep([x, z], angle, reach, half, { tones, heavy, quiet }) {
      const size = quiet ? 0.7 : 1;
      sweeps.push({
        heavy: heavy && !quiet,
        age: 0,
        cut: {
          kind: "sweep",
          at: [x, 0.95, z],
          wide: reach * (heavy ? 0.92 : 0.82) * (quiet ? 0.85 : 1),
          high: 0.28,
          turn: angle,
          half: half * 0.92,
          drawn: (heavy ? 0.36 : 0.24) * size,
          seed: Math.random(),
          heat: 1,
          tones,
        },
      });
    },

    star(at, { tones, heavy, quiet }) {
      const size = (heavy ? 0.66 : 0.34) * (quiet ? 0.7 : 1);
      stars.push({
        age: 0,
        cut: {
          kind: "star",
          at,
          wide: size * 0.8,
          high: size,
          turn: (Math.random() - 0.5) * 0.9,
          seed: 0,
          heat: 1,
          tones,
        },
      });
    },

    draw(seconds) {
      clock += seconds;
      const air: Cutout[] = [];
      const floor: Scorch[] = [];
      let light: SpellLight | null = null;
      const shine = (l: SpellLight | null) => {
        if (l && l.power > (light?.power ?? 0)) light = l;
      };

      for (const [who, h] of held) {
        if (h.seen) {
          h.seen = false;
          shine(gathering(h, seconds, air));
          continue;
        }
        // Done, or broken off: the rings fall apart either way.
        held.delete(who);
        h.rings.forEach((age, ring) => {
          if (age > 0) broken.push({ at: h.spell.at, ring, age: 0, tones: h.spell.rings });
        });
      }
      broken = broken.filter((b) => {
        const k = b.age / RING_BREAKS;
        b.age += seconds;
        const [radius, flat, turn] = RINGS[b.ring]!;
        const wide = radius * (1 + 0.7 * k);
        air.push({
          kind: "ring",
          at: b.at,
          wide,
          high: wide * flat,
          turn: turn + k * 0.3,
          seed: 0.13 + b.ring * 0.29,
          torn: Math.max(0.12, Math.ceil(k * 4) / 4.4),
          tones: b.tones,
        });
        return b.age < RING_BREAKS;
      });
      bursts = bursts.filter((b) => {
        shine(bursting(b, air, floor));
        b.age += seconds;
        return b.age < TRACE + 0.2;
      });
      bits = bits.filter((b) => {
        b.age += seconds;
        if (b.age < 0) return true;
        const k = b.age / b.life;
        if (k >= 1) return false;
        const { from, speed } = b;
        const end = b.to?.();
        // Drawn in, it goes faster and faster; torn off, it slows down.
        const pull = k * k;
        const slow = b.age * (1 - 0.45 * k);
        const at: Place = end
          ? [
              from[0] + (end[0] - from[0]) * pull,
              from[1] + (end[1] - from[1]) * (0.35 * k + 0.65 * pull),
              from[2] + (end[2] - from[2]) * pull,
            ]
          : [from[0] + speed[0] * slow, from[1] + speed[1] * slow, from[2] + speed[2] * slow];
        const beat = Math.floor(b.age * TWOS);
        const [right, up] = end
          ? onScreen(end[0] - from[0], end[1] - from[1], end[2] - from[2])
          : onScreen(...speed);
        const size = b.size * (end ? 1 - 0.5 * k : 1 - k * k);
        air.push({
          kind: "scrap",
          at,
          wide: size * 0.75,
          high: size * 1.25,
          // Head first, tumbling a little.
          turn: Math.atan2(-right, up) + (b.seed - 0.5) * (1.2 + beat * 0.8),
          seed: b.seed,
          heat: end ? 1 : Math.max(0, 1 - k * 1.8),
          tones: b.tones,
        });
        return true;
      });
      sweeps = sweeps.filter((s) => {
        const drawing = Math.floor(s.age * TWOS + 1e-6);
        const torn = s.age < 0.2 ? (s.heavy ? SWEEP_HEAVY : SWEEP_LIGHT)[drawing] : undefined;
        s.age += seconds;
        if (torn === undefined) return false;
        air.push({ ...s.cut, torn, heat: drawing === 0 ? 1 : 0 });
        return true;
      });
      stars = stars.filter((s) => {
        const drawing = Math.floor(s.age * TWOS + 1e-6);
        const size = STAR[drawing];
        s.age += seconds;
        if (size === undefined) return false;
        const { cut } = s;
        air.push({
          ...cut,
          wide: cut.wide * size,
          high: cut.high * size,
          heat: drawing === 0 ? 1 : 0,
        });
        return true;
      });
      // What stands further back is drawn first.
      const back = ([x, , z]: Place) => x * RIGHT[1] - z * RIGHT[0];
      cutouts.show(
        air.sort((a, b) => back(b.at) - back(a.at)),
        floor,
      );
      return light;
    },
  };
}
