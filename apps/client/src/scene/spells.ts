/**
 * What magic looks like from its first ring to its last spark, put together
 * from flat cut-outs (`cutouts.ts`). The rules of the fight say when it hits;
 * the drawing follows them and never holds them up. Distances are in scene
 * units, times in seconds.
 */
import type { Color, IUniform, Mesh } from "three";
import {
  type CUT,
  createCutouts,
  TRAILS,
  TWOS,
  type Cutout,
  type Scorch,
  type Tones,
} from "./cutouts.ts";
import { erupt, KINDS, roomAt, upright, type Eruption } from "./eruptions.ts";
import { createGrounds, type Lasting } from "./grounds.ts";
import { ELEVATION, YAW } from "./iso.ts";

type Spot = readonly [x: number, z: number];
export type Place = readonly [x: number, y: number, z: number];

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

/** The cut-outs each kind of magic is made of (`shape` in looks.json): what leads a bolt, and what flies off. */
const PIECES: Readonly<Record<string, readonly [head: Piece, bit: Piece]>> = {
  tongues: ["lump", "scrap"],
  splinters: ["splinter", "splinter"],
  fork: ["fork", "fork"],
  crescents: ["crescent", "crescent"],
  blades: ["blade", "blade"],
  drops: ["drop", "drop"],
  wisps: ["wisp", "wisp"],
  lumps: ["slab", "slab"],
  threads: ["drop", "wisp"],
};
type Piece = keyof typeof CUT;
const piecesOf = (shape: string) => PIECES[shape] ?? (["scrap", "scrap"] as const);

/** Things that are shot or thrown and no magic: how long each is drawn, and half as wide as this. */
const MISSILES = { arrow: [0.95, 0.085], knife: [0.42, 0.13] } as const;
export type Missile = keyof typeof MISSILES;
const isMissile = (shape: string): shape is Missile => shape in MISSILES;

/** Something shot from one place to another. */
export interface Flight {
  from: Place;
  to: Place;
  /** How long it takes, in seconds. */
  life: number;
  tones: Tones;
  /** The kind of magic, or a thing that flies: an arrow, a knife. */
  shape: string | Missile;
  /** 1: an ordinary spell; a plain shot is smaller, a heavy one larger. */
  size: number;
  /** Somebody is struck at the end of it. */
  hits: boolean;
}

/** A kind of magic: its shape and its colours. */
export interface Magic {
  shape: string;
  tones: Tones;
}

/** Help for somebody: light round whoever stands at `feet`. */
export interface Aid {
  /** Where they are now. */
  feet: () => Spot;
  height: number;
  shape: string;
  tones: Tones;
  quiet: boolean;
  /** It guards them: the pieces close round them instead of rising. */
  closes: boolean;
}

/** How a blow is drawn. */
export interface Blow {
  tones: Tones;
  heavy: boolean;
  /** A companion's: smaller than the player's own. */
  quiet: boolean;
  /** A monster's: shorter and rougher. */
  rough?: boolean;
}

export interface Spells {
  readonly meshes: readonly Mesh[];
  /** Shows a long spell being cast this frame. */
  gather(who: string, spell: Gathering): void;
  /** Its caster was struck: the last ring breaks. */
  setBack(who: string): void;
  /** Magic or a great blow bursts on a place, cast from `from`; an ally's is `quiet`. */
  burst(at: Spot, from: Spot, radius: number, kind: Magic, quiet: boolean, open: Open): void;
  /** Lightning jumps along a line at once. */
  strike(from: Place, to: Place, tones: Tones, quiet: boolean): void;
  /** A blade sweeps round `at`, which looks along `angle`; it covers `half` of a turn to each side. */
  sweep(at: Spot, angle: number, reach: number, half: number, blow: Blow): void;
  /** A blow lands on somebody. */
  star(at: Place, blow: Blow): void;
  /** Jaws close on a place. */
  bite(at: Place, blow: Blow): void;
  shoot(flight: Flight): void;
  /** Magic lands on somebody; `way`: where it came from leads there, as far as it likes. */
  land(at: Place, way: Place, size: number, kind: Magic): void;
  /** All the ground that burns, is frozen or is charged in this frame. */
  lie(grounds: readonly Lasting[]): void;
  aid(aid: Aid): void;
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
const SWEEP_ROUGH = [0.14, 0.7];
const STAR = [1, 0.62];
/** A sweep wider than this (half of it, in radians) is thinner, not to fill the screen. */
const WIDE = 1.6;
/** A strike of lightning, drawing by drawing: how far it has fallen to pieces. */
const STRIKE = [0, 0.02, 0.4, 0.75];
/** What stands up from the floor has got to its place after this long. */
const SETTLES = 0.13;
/** The jaws of a bite, drawing by drawing: how far apart. */
const JAWS = [0.42, 0.14, 0.1];
/** Half the length of an ordinary bolt's head, in scene units. */
const BOLT = 0.78;
/** The trail of an ordinary bolt is this long, and still hangs there for a moment when the bolt has landed. */
const TRAIL = 3.4;
const LINGERS = 0.17;
/** Where magic lands, drawing by drawing: how large its pieces are, how far out, how far torn. */
const LANDS = [
  [0.8, 0.45, 0],
  [1, 0.8, 0],
  [0.95, 1.1, 0.3],
  [0.8, 1.3, 0.65],
] as const;
/** Who fights must stay in sight: magic that lands this near to another landing makes room for it. */
const CROWDED = 2.4;
/** The size of what lands beside `others` that still burst there. */
export const roomBeside = (others: number): number => 1 / (1 + 0.45 * Math.min(others, 3));
/** How fast the pieces of what lands fall again; what burns does not. */
const FALLS: Readonly<Record<string, number>> = { splinters: 6, drops: 9, lumps: 11, blades: 2.4 };
/** Half the width and length of a head that is not like the others, next to that. */
const HEADS: Partial<Record<Piece, readonly [number, number]>> = {
  blade: [0.36, 1.35],
  // One line, not a row of small ones.
  fork: [1.15, 1.9],
};
/** Help, drawing by drawing: how tall and how wide its pieces are. */
const RISE = [
  [0.65, 1],
  [1, 1],
  [1.05, 0.7],
  [1.1, 0.4],
  [1.1, 0.18],
] as const;

const sheet = (s: { heavy: boolean; rough: boolean }): readonly number[] =>
  s.rough ? SWEEP_ROUGH : s.heavy ? SWEEP_HEAVY : SWEEP_LIGHT;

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
  /** How far the floor goes round it (see `roomAt`). */
  room?: readonly number[];
}

/** How wide the mark of a lump is. */
const markOf = (size: number): number => 1.5 * size ** 0.7;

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
  piece?: Piece;
  /** It falls again, this fast. */
  weight?: number;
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
  const grounds = createGrounds(time);
  const held = new Map<string, Held>();
  let broken: Array<{ at: Place; ring: number; age: number; tones: Tones }> = [];
  let bursts: Burst[] = [];
  let bits: Bit[] = [];
  let sweeps: Array<{ cut: Cutout; heavy: boolean; rough: boolean; age: number }> = [];
  let stars: Array<{ cut: Cutout; age: number }> = [];
  let bites: Array<{ at: Place; size: number; turn: number; tones: Tones; age: number }> = [];
  let flights: Array<Flight & { age: number; room: number }> = [];
  let lands: Array<{ at: Place; turn: number; size: number; kind: Magic; age: number }> = [];
  let lying: readonly Lasting[] = [];
  let flares: Array<{ at: Place; size: number; tones: Tones; age: number }> = [];
  let aids: Array<Aid & { age: number; seed: number }> = [];
  let eruptions: Array<
    Eruption & { at: Spot; radius: number; kind: Magic; mark: Tones; age: number }
  > = [];
  let strikes: Array<{ from: Place; to: Place; tones: Tones; size: number; age: number }> = [];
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

  function flying(f: Flight & { age: number; room: number }, air: Cutout[]): void {
    const way: Place = [f.to[0] - f.from[0], f.to[1] - f.from[1], f.to[2] - f.from[2]];
    const far = Math.hypot(...way) || 1;
    const [right, up] = onScreen(...way);
    const turn = Math.atan2(-right, up);
    const k = Math.min(1, f.age / f.life);
    /** A place `behind` its tip, and off to the side. */
    const along = (behind: number, off = 0): Place => {
      const s = Math.max(0, k - behind / far);
      return [
        f.from[0] + way[0] * s - (way[2] / far) * off,
        f.from[1] + way[1] * s,
        f.from[2] + way[2] * s + (way[0] / far) * off,
      ];
    };
    if (isMissile(f.shape)) {
      const [length, wide] = MISSILES[f.shape];
      const long = length * Math.hypot(right, up) * (1 / far);
      air.push({
        kind: f.shape,
        at: along(length),
        wide: wide * f.size,
        high: Math.max(0.3, long),
        turn,
        seed: 0,
        heat: 1,
        tones: f.tones,
      });
      return;
    }
    const [head, bit] = piecesOf(f.shape);
    const size = BOLT * f.size * f.room;
    const beat = Math.floor(clock * TWOS);
    const over = Math.max(0, f.age - f.life) / LINGERS;
    // Its trail: from its head back, no further than where it was shot from.
    // A plain shot's is much shorter: many of them fly at once.
    const long =
      Math.min(TRAIL * Math.min(f.size, f.size ** 2) * f.room, k * far) * (1 - over * 0.45);
    // Stone leaves chips behind it, and no streak.
    if (long > size * 0.5 && f.shape !== "lumps") {
      const kind = TRAILS[f.shape as keyof typeof TRAILS] ?? TRAILS.plain;
      const middle = along(long / 2 + size * 0.15);
      air.push({
        kind: "trail",
        at: middle,
        wide: size * (kind === TRAILS.plain ? 0.3 : 0.52),
        high: ((long / 2) * Math.hypot(right, up)) / far,
        turn,
        seed: 0.3,
        heat: over > 0 ? 0 : 1,
        torn: Math.ceil(over * 3) / 3.6,
        drawn: kind,
        tones: f.tones,
      });
    }
    if (over > 0) return;
    for (let i = 3; i >= 1; i--) {
      const behind = size * (0.7 + i * 1.15);
      if (k * far < behind) continue;
      const own = chance(i + beat * 0.37);
      const small = size * (0.5 - 0.09 * i);
      air.push({
        kind: bit,
        at: along(behind, (i % 2 ? 1 : -1) * size * (0.35 + 0.3 * own)),
        wide: small * 0.62,
        high: small,
        turn: turn + (own - 0.5) * 0.9,
        seed: fract(i * 0.37 + 0.11),
        heat: 0,
        tones: f.tones,
      });
    }
    air.push({
      kind: head,
      at: along(0),
      wide: size * (HEADS[head]?.[0] ?? 0.74),
      high: size * (HEADS[head]?.[1] ?? 1),
      // A burning lump falls head down.
      turn: head === "lump" ? turn + Math.PI : turn,
      seed: 0.4,
      heat: 1,
      tones: f.tones,
    });
  }

  /** A bolt lands: a pale star for a moment, and a few pieces thrown on past it. */
  function landing(f: Flight): void {
    if (isMissile(f.shape)) {
      if (f.hits) flares.push({ at: f.to, size: 0.34 * f.size, tones: f.tones, age: 0 });
      return;
    }
    const way: Place = [f.to[0] - f.from[0], f.to[1] - f.from[1], f.to[2] - f.from[2]];
    burstOn(f.to, way, f.size * (f.hits ? 1 : 0.6), f);
  }

  /** What magic does where it lands: pieces of its kind burst out of the place, and some fly on past it. */
  function burstOn(at: Place, way: Place, full: number, { shape, tones }: Magic): void {
    const others = lands.filter(
      (l) => Math.hypot(l.at[0] - at[0], l.at[2] - at[2]) < CROWDED,
    ).length;
    const size = full * roomBeside(others);
    const [, bit] = piecesOf(shape);
    const far = Math.hypot(way[0], way[2]) || 1;
    const [right, up] = onScreen(...way);
    lands.push({ at, turn: Math.atan2(-right, up), size, kind: { shape, tones }, age: 0 });
    if (shape === "crescents" && others === 0) broken.push({ at, ring: 3, age: 0, tones });
    const count = others > 0 ? 2 : size < 0.9 ? 5 : 7;
    for (let i = 0; i < count; i++) {
      const side = (i / (count - 1)) * 2 - 1;
      const out = side * (3 + Math.random() * 1.6);
      bits.push({
        from: at,
        speed: [
          RIGHT[0] * out + (way[0] / far) * 2.4,
          (1 - Math.abs(side)) * 3.6 + Math.random() * 1.8,
          RIGHT[1] * out + (way[2] / far) * 2.4,
        ],
        to: null,
        age: -0.03,
        life: 0.3 + Math.random() * 0.16,
        size: (0.17 + 0.17 * Math.random()) * size,
        seed: Math.random(),
        tones,
        // Petals come off the blades of light.
        piece: bit === "blade" ? "scrap" : bit,
        weight: FALLS[shape] ?? 0,
      });
    }
  }

  /** One drawing of it. Its middle opens at once, so that whoever is struck can be seen. */
  function landed(l: (typeof lands)[number], air: Cutout[]): SpellLight | null {
    const drawing = Math.floor(l.age * TWOS + 1e-6);
    const step = LANDS[drawing];
    if (!step) return null;
    const [large, out, torn] = step;
    const { at, size, turn } = l;
    const { shape, tones } = l.kind;
    const seed = fract(at[0] * 0.37 + at[2] * 0.59);
    const heat = drawing < 2 ? 1 : 0;
    /** A piece that points away from the middle, `a` from the way the bolt went; `spin` turns it on its place. */
    const ray = (
      kind: Piece,
      a: number,
      high: number,
      wide: number,
      from: number,
      own: number,
      spin = 0,
    ) => {
      const [x, y] = [-Math.sin(turn + a) * from, Math.cos(turn + a) * from];
      air.push({
        kind,
        at: [at[0] + RIGHT[0] * x, at[1] + y / Math.cos(ELEVATION), at[2] + RIGHT[1] * x],
        wide,
        high,
        turn: turn + a + spin,
        seed: own,
        heat,
        torn,
        tones,
      });
    };
    switch (shape) {
      case "tongues":
        // It flares up over whoever is struck and leans the way it came.
        for (const [side, share] of [
          [0, 1],
          [-0.62, 0.62],
          [0.58, 0.7],
        ] as const)
          air.push({
            kind: "crown",
            at: [
              at[0] + RIGHT[0] * side * size * out,
              Math.max(0, at[1] - 0.75 * size),
              at[2] + RIGHT[1] * side * size * out,
            ],
            wide: 0.72 * size * large * share,
            high: 1.75 * size * large * share,
            turn: Math.sin(-turn) * 0.45 + side * 0.5,
            seed: fract(seed + side),
            heat: heat * 0.8,
            torn: Math.max(torn, drawing === 1 ? 0.12 : 0),
            tones,
          });
        break;
      case "splinters":
        // Long splinters all round, the longest ahead.
        for (let i = 0; i < 9; i++) {
          const own = chance(seed + i * 1.3);
          const a = ((i + 0.6 * (own - 0.5)) / 9) * Math.PI * 2;
          const high = size * large * (0.34 + 0.3 * own + 0.22 * Math.max(0, Math.cos(a)));
          ray("splinter", a, high, high * 0.34, 0.12 + high * out, own);
        }
        break;
      case "fork":
        // Forks that strike out, others at every drawing.
        for (let i = 0; i < 6; i++) {
          const own = chance(seed + i * 1.3 + drawing * 5.1);
          const a = ((i + 0.8 * (own - 0.5)) / 6) * Math.PI * 2;
          const high = size * large * (0.5 + 0.42 * own);
          if (drawing > 1 && own < 0.4) continue;
          ray("fork", a, high, 0.42 * size, 0.38 * size + high * Math.min(1, out), own);
        }
        break;
      case "crescents":
        // A ring that breaks into crescents, which turn as they go out.
        for (let i = 0; i < 5; i++) {
          const a = (i / 5 + seed) * Math.PI * 2 + drawing * 0.3;
          const high = size * large * 0.27;
          ray("crescent", a, high, high * 1.1, size * (0.34 + 0.42 * out), fract(seed + i * 0.3));
        }
        break;
      case "blades":
        // A cross of light, upright however it was struck.
        for (const [a, high, wide] of [
          [0, 1.25, 0.2],
          [Math.PI, 0.7, 0.2],
          [Math.PI / 2, 0.6, 0.15],
          [-Math.PI / 2, 0.6, 0.15],
        ] as const) {
          const long = size * high * large;
          ray("blade", a - turn, long, size * wide * (1.15 - out * 0.6), long * 0.8, seed);
        }
        break;
      case "drops":
        // It splashes: heavy drops all round, and bubbles that stay behind.
        for (let i = 0; i < 7; i++) {
          const own = chance(seed + i * 1.3);
          const high = size * large * (0.2 + 0.24 * own);
          const from = size * (0.2 + 0.75 * out * (0.6 + 0.4 * own));
          if (i % 3) ray("drop", ((i + own * 0.6) / 7) * Math.PI * 2, high, high * 0.8, from, own);
          else ray("ring", i * 1.1, high * 0.8, high * 0.8, from * 0.8, own);
        }
        break;
      case "wisps":
        // Wisps run round whoever is struck and close in, instead of flying off.
        for (let i = 0; i < 6; i++) {
          const own = chance(seed + i * 1.3);
          const a = ((i + 0.4 * own) / 6) * Math.PI * 2 + drawing * 0.35;
          const high = size * (0.42 + 0.2 * own);
          ray("wisp", a, high, high * 0.5, size * (1.2 - 0.55 * out), own, 1.9);
        }
        break;
      case "lumps":
        for (let i = 0; i < 6; i++) {
          const own = chance(seed + i * 1.3);
          const high = size * large * (0.2 + 0.18 * own);
          const [kind, wide] = i % 2 ? (["slab", 1] as const) : (["dust", 1.5] as const);
          ray(kind, ((i + own * 0.6) / 6) * Math.PI * 2, high, high * wide, size * 0.7 * out, own);
        }
        break;
      default: {
        if (drawing > 1) break;
        const wide = 0.62 * size * (STAR[drawing] ?? 0);
        air.push({ kind: "star", at, wide, high: wide, turn: 0.3, seed: 0, heat, tones });
      }
    }
    const power = 0.45 * size * (LIGHT[drawing] ?? 0);
    return { at, color: tones.color, core: tones.core, power, glow: power * 2, reach: 1.8 };
  }

  function aiding(a: Aid & { age: number; seed: number }, air: Cutout[]): void {
    const drawing = RISE[Math.floor(a.age * TWOS + 1e-6)];
    if (!drawing) return;
    const [tall, wide] = drawing;
    const [, piece] = piecesOf(a.shape);
    const feet = a.feet();
    const count = a.closes ? 4 : 3;
    for (let i = 0; i < count; i++) {
      const own = chance(a.seed + i);
      const side = (i / (count - 1)) * 2 - 1;
      // Behind whoever is helped, so that they stay in sight; a guard closes in from the sides.
      const near = a.closes ? 1.15 - 0.55 * Math.min(1, a.age / 0.17) : 0.62;
      const back = a.closes ? 0.25 * (1 - Math.abs(side)) : 0.55;
      const high = a.height * (a.closes ? 0.34 : i === 1 ? 0.62 : 0.36 + 0.12 * own) * tall;
      air.push({
        kind: piece,
        at: [
          feet[0] + RIGHT[0] * (side * near + 0.1 * (own - 0.5)) + RIGHT[1] * back,
          a.closes ? a.height * 0.5 : high * 0.9,
          feet[1] + RIGHT[1] * (side * near + 0.1 * (own - 0.5)) - RIGHT[0] * back,
        ],
        wide: 0.17 * wide * (a.quiet ? 0.8 : 1) * (0.8 + 0.4 * own),
        high,
        turn: a.closes ? side * 0.16 : 0,
        seed: own,
        heat: a.age < 0.17 ? 1 : 0,
        tones: a.tones,
      });
    }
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
          radius: markOf(lump.size),
          ...(lump.room ? { room: lump.room } : {}),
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

  function erupting(
    e: (typeof eruptions)[number],
    air: Cutout[],
    floor: Scorch[],
  ): SpellLight | null {
    const { sheet, cools, light } = KINDS[e.kind.shape]!;
    for (const s of e.stands) {
      const age = e.age - s.late;
      const drawing = age < 0 ? undefined : sheet[Math.floor(age * TWOS + 1e-6)];
      if (!drawing) continue;
      const [tall, wide, torn, heat] = drawing;
      const k = 1 - (1 - Math.min(1, age / SETTLES)) ** 2;
      const foot: Spot = [
        s.foot[0] + (s.to[0] - s.foot[0]) * k,
        s.foot[1] + (s.to[1] - s.foot[1]) * k,
      ];
      const high = s.high * tall;
      air.push({
        kind: s.piece,
        // Dust lies on the floor; its foot is not at its end.
        at: upright(foot, high * (s.piece === "dust" ? 0.6 : 1), s.turn),
        wide: s.wide * wide,
        high,
        turn: s.turn,
        seed: s.seed,
        heat,
        torn,
        drawn: 2 * s.curl,
        tones: e.kind.tones,
      });
    }
    const cooling = cools ? Math.ceil(Math.max(0, 1 - e.age / 0.95) * 8) / 8 : 1;
    const left = Math.ceil(Math.min(1, Math.max(0, (TRACE - e.age) / 0.3)) * 4) / 4;
    if (left > 0)
      for (const t of e.traces) floor.push({ ...t, glow: cooling, left, tones: e.mark });
    const power = (LIGHT[Math.floor(e.age * TWOS + 1e-6)] ?? 0) * light;
    if (power === 0) return null;
    const { tones } = e.kind;
    return {
      at: [e.at[0], 1.3, e.at[1]],
      color: tones.color,
      core: tones.core,
      power,
      glow: power * 4,
      reach: e.radius * 1.4,
    };
  }

  return {
    meshes: [...cutouts.meshes, grounds.mesh],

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

    burst(at, from, radius, kind, quiet, open) {
      const { tones } = kind;
      const other = KINDS[kind.shape];
      if (other) {
        const { flying: f, mark } = other;
        const made = erupt(kind.shape, at, from, radius, quiet, open);
        eruptions.push({ ...made, at, radius, kind, mark: mark(tones), age: 0 });
        const count = quiet ? Math.ceil(f.count / 2) : f.count;
        for (let i = 0; i < count; i++) {
          // Off one of the pieces that stand there, outwards.
          const s = made.stands[Math.floor((i / count) * made.stands.length)];
          if (!s) break;
          const way = wayOf(at, s.to);
          const out = f.out * (0.6 + 0.8 * Math.random());
          bits.push({
            from: [s.to[0], s.high * (0.9 + 0.8 * Math.random()), s.to[1]],
            speed: [way[0] * out, f.up * (0.6 + 0.7 * Math.random()), way[1] * out],
            to: null,
            age: -0.05 - Math.random() * 0.08,
            life: 0.34 + Math.random() * 0.12,
            size: f.size * (0.6 + 0.8 * Math.random()),
            seed: Math.random(),
            tones,
            piece: f.piece,
            weight: f.weight,
          });
        }
        return;
      }
      const way = wayOf(from, at);
      // A small fire is lower, and has fewer of them.
      const bulk = Math.min(1, 0.45 + 0.1 * radius);
      const lumps = lumpsOf(at, from, radius, open)
        .slice(0, bulk < 0.8 ? 4 : undefined)
        .map((l) => ({ ...l, size: l.size * bulk }))
        .map((l) => ({ ...l, room: roomAt(l.at, markOf(l.size), open) }));
      bursts.push({ at, way, lumps, radius, open, tones, age: 0 });
      // Scraps torn off the crown, large and uneven, up and away from the caster.
      const scraps = bulk < 0.8 ? 5 : 9;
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

    strike(from, to, tones, quiet) {
      strikes.push({ from, to, tones, size: quiet ? 0.7 : 1, age: 0 });
    },

    sweep([x, z], angle, reach, half, { tones, heavy, quiet, rough = false }) {
      const size = rough ? 1.05 : quiet ? 0.7 : 1;
      sweeps.push({
        heavy: heavy && !quiet,
        rough,
        age: 0,
        cut: {
          kind: "sweep",
          at: [x, 0.95, z],
          wide: reach * (heavy ? 0.92 : 0.82) * (rough ? 0.8 : quiet ? 0.85 : 1),
          high: 0.28,
          turn: angle,
          half: half * (rough ? 0.75 : 0.92),
          drawn: (heavy ? 0.36 : 0.24) * size * (half > WIDE ? 0.75 : 1),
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

    bite(at, { tones, heavy, quiet }) {
      const size = (heavy ? 0.5 : 0.4) * (quiet ? 0.8 : 1);
      bites.push({ at, size, turn: (Math.random() - 0.5) * 0.7, tones, age: 0 });
    },

    shoot(flight) {
      // A volley from one place: each of its bolts is drawn smaller.
      const others = flights.filter(
        (f) =>
          !isMissile(f.shape) &&
          Math.hypot(f.from[0] - flight.from[0], f.from[2] - flight.from[2]) < CROWDED,
      ).length;
      flights.push({ ...flight, age: 0, room: roomBeside(others) });
    },

    land: burstOn,

    lie(all) {
      lying = all;
    },

    aid(aid) {
      aids.push({ ...aid, age: 0, seed: Math.random() });
      const { height } = aid;
      const feet = aid.feet();
      for (let i = aid.closes ? 0 : aid.quiet ? 4 : 6; i > 0; i--) {
        const side = Math.random() * 1.5 - 0.75;
        bits.push({
          from: [
            feet[0] + RIGHT[0] * side + RIGHT[1] * 0.4,
            height * (0.75 + 0.35 * Math.random()),
            feet[1] + RIGHT[1] * side - RIGHT[0] * 0.4,
          ],
          // Petals sink.
          speed: [RIGHT[0] * side * 0.5, -1.3 - Math.random() * 0.6, RIGHT[1] * side * 0.5],
          to: null,
          age: -0.08 - Math.random() * 0.15,
          life: 0.5 + Math.random() * 0.2,
          size: 0.1 + 0.05 * Math.random(),
          seed: Math.random(),
          tones: aid.tones,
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
      flights = flights.filter((f) => {
        f.age += seconds;
        if (f.age >= f.life && f.age - seconds < f.life) landing(f);
        if (f.age >= f.life + (isMissile(f.shape) ? 0 : LINGERS)) return false;
        flying(f, air);
        return true;
      });
      lands = lands.filter((l) => {
        const light = landed(l, air);
        shine(light);
        l.age += seconds;
        return light !== null;
      });
      flares = flares.filter((f) => {
        const size = STAR[Math.floor(f.age * TWOS + 1e-6)];
        f.age += seconds;
        if (size === undefined) return false;
        const { at, tones } = f;
        const heat = size === 1 ? 1 : 0;
        air.push({
          kind: "star",
          at,
          wide: f.size * size,
          high: f.size * size,
          turn: 0.3,
          seed: 0,
          heat,
          tones,
        });
        const power = 0.24 * size * f.size;
        shine({ at, color: tones.color, core: tones.core, power, glow: 0, reach: 1 });
        return true;
      });
      bites = bites.filter((b) => {
        const apart = JAWS[Math.floor(b.age * TWOS + 1e-6)];
        b.age += seconds;
        if (apart === undefined) return false;
        for (const side of [1, -1]) {
          const off = side * apart;
          const turn = b.turn + (side < 0 ? Math.PI : 0);
          const small = b.size * (apart === JAWS[2] ? 0.7 : 1);
          air.push({
            kind: "crescent",
            at: [
              b.at[0] - RIGHT[0] * Math.sin(b.turn) * off,
              b.at[1] + (Math.cos(b.turn) * off) / Math.cos(ELEVATION),
              b.at[2] - RIGHT[1] * Math.sin(b.turn) * off,
            ],
            wide: small,
            high: small * 0.7,
            turn,
            seed: 0,
            heat: apart === JAWS[2] ? 0 : 1,
            tones: b.tones,
          });
        }
        return true;
      });
      aids = aids.filter((a) => {
        aiding(a, air);
        a.age += seconds;
        return a.age < RISE.length / TWOS;
      });
      bursts = bursts.filter((b) => {
        shine(bursting(b, air, floor));
        b.age += seconds;
        return b.age < TRACE + 0.2;
      });
      eruptions = eruptions.filter((e) => {
        shine(erupting(e, air, floor));
        e.age += seconds;
        return e.age < TRACE;
      });
      strikes = strikes.filter((s) => {
        const torn = STRIKE[Math.floor(s.age * TWOS + 1e-6)];
        s.age += seconds;
        if (torn === undefined) return false;
        const { from, to, tones, size } = s;
        const [right, up] = onScreen(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
        const at = [0, 1, 2].map((i) => (from[i]! + to[i]!) / 2) as [number, number, number];
        const heat = torn < 0.1 ? 1 : 0;
        air.push({
          kind: "strike",
          at,
          wide: 0.85 * size,
          high: Math.hypot(right, up) / 2,
          turn: Math.atan2(-right, up),
          seed: fract(from[0] * 0.37 + to[2] * 0.71),
          heat,
          torn,
          tones,
        });
        const power = (heat ? 0.7 : 0.25) * size;
        shine({ at, color: tones.color, core: tones.core, power, glow: power * 3, reach: 5 });
        return true;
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
        const fallen = (b.weight ?? 0) * b.age * b.age;
        const at: Place = end
          ? [
              from[0] + (end[0] - from[0]) * pull,
              from[1] + (end[1] - from[1]) * (0.35 * k + 0.65 * pull),
              from[2] + (end[2] - from[2]) * pull,
            ]
          : [
              from[0] + speed[0] * slow,
              Math.max(0.05, from[1] + speed[1] * slow - fallen),
              from[2] + speed[2] * slow,
            ];
        const beat = Math.floor(b.age * TWOS);
        const [right, up] = end
          ? onScreen(end[0] - from[0], end[1] - from[1], end[2] - from[2])
          : onScreen(...speed);
        const size = b.size * (end ? 1 - 0.5 * k : 1 - k * k);
        air.push({
          kind: b.piece ?? "scrap",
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
        const torn = s.age < 0.2 ? sheet(s)[drawing] : undefined;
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
        grounds.show(lying).sort((a, b) => back(b.at) - back(a.at)),
      );
      lying = [];
      return light;
    },
  };
}
