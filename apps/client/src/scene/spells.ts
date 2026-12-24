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
  /** 1 is a spell's burst at its brightest. */
  power: number;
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

export interface Spells {
  readonly meshes: readonly Mesh[];
  /** Shows a long spell being cast this frame. */
  gather(who: string, spell: Gathering): void;
  /** Its caster was struck: the last ring breaks. */
  setBack(who: string): void;
  /** Fire comes down on a place, cast from `from`. */
  burst(at: Spot, from: Spot, radius: number, tones: Tones, open: Open): void;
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
const HEAT = [1, 0.8, 0.35, 0.1, 0];
const TORN = [0, 0, 0.14, 0.36, 0.54, 0.7, 0.84, 0.95];
/** The light of the burst, drawing by drawing. */
const LIGHT = [1, 0.62, 0.32, 0.14];
/** How tall the crown is: one and a half times a person. */
const CROWN = 3.7;
const TRACE = 1.1;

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
 * hit, the others round it but for the side it was cast from (`way` leads from there). None lands in a wall.
 */
export function lumpsOf([x, z]: Spot, way: Spot, radius: number, open: Open): Lump[] {
  const seed = fract(x * 0.371 + z * 0.733);
  const others = 4;
  const ahead = Math.atan2(way[1], way[0]);
  const lumps: Lump[] = [
    { at: [x, z], late: 0, size: 1 },
    ...Array.from({ length: others }, (_, i): Lump => {
      const a = ahead + ((i + 0.6 * chance(seed + i) - 0.3) / (others - 1) - 0.5) * Math.PI * 1.45;
      const away = radius * (0.34 + 0.2 * chance(seed + i + 9));
      return {
        at: [x + Math.cos(a) * away, z + Math.sin(a) * away],
        late: 0.03 + 0.11 * chance(seed + i + 20),
        size: 0.34 + 0.2 * chance(seed + i + 30),
      };
    }),
  ];
  // A little farther out there must be floor as well: a fire is wide.
  return lumps.filter(
    ({ at, late }) => late === 0 || open([x + (at[0] - x) * 1.3, z + (at[1] - z) * 1.3]),
  );
}

interface Burst {
  at: Spot;
  /** The way it was cast, one long. */
  way: Spot;
  lumps: readonly Lump[];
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
        size: 0.075 + 0.012 * step,
        seed: Math.random(),
        tones: spell.tones,
      });
    }
    if (spell.spot) {
      const way = wayOf(spell.feet, spell.spot);
      for (const lump of lumpsOf(spell.spot, way, spell.radius, spell.open))
        falling(lump, way, spell.left + lump.late, spell.tones, air);
    }
    return { at: spell.at, color: spell.tones.color, power: 0.15 * step };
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
          wide: 1.2 * lump.size ** 0.8,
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
    const light = LIGHT[Math.floor(b.age * TWOS + 1e-6)];
    if (light === undefined) return null;
    return { at: [b.at[0], 1.3, b.at[1]], color: b.tones.color, power: light };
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
      const lumps = lumpsOf(at, way, radius, open);
      bursts.push({ at, way, lumps, tones, age: 0 });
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
