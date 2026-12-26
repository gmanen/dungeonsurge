/**
 * The town: a fixed place, not a generated one. Every place in it is
 * `[right, away]` in hexes' sides, as the camera sees it, from the middle of
 * the dungeon's entrance; `turn` is how many degrees a front looks to the
 * right of the camera.
 */
import { z } from "zod";
import city from "../data/city.json" with { type: "json" };

const Place = z.tuple([z.number(), z.number()]);
const Color = z.string().regex(/^#[0-9a-f]{6}$/);

export const TownLightSchema = z.strictObject({
  /** What the sun falls on, and what it does not; `sky`: what lies in the shade but looks up. */
  sun: Color,
  sunLight: z.number().positive(),
  /** Where it stands: degrees to the right of the camera, and above the ground. */
  sunFrom: z.number(),
  sunHigh: z.number().min(15).max(80),
  /** The thin edge where light turns to shade. */
  edge: Color,
  shade: Color,
  sky: Color,
  shadeLight: z.number().positive(),
  /** Down in the dungeon's entrance. */
  deep: Color,
  /** How strong the colours of houses and ground are: 1 as they are painted, 0 grey. Fire and people keep theirs. */
  colour: z.number().min(0).max(1),
  /** What the farthest houses fade into, and how far they do (0: not at all). */
  haze: Color,
  hazy: z.number().min(0).max(1),
  /** Round fires and lanterns. */
  lamp: Color,
  lampLight: z.number().nonnegative(),
  /** The same light as the figures are lit by. */
  figures: z.strictObject({
    sky: Color,
    ground: Color,
    skyLight: z.number().positive(),
    sun: Color,
    sunLight: z.number().positive(),
    /** What people's colours are multiplied by in the evening, away from every lamp and window. */
    dusk: Color,
  }),
});

const Standing = { id: z.string(), name: z.string(), at: Place, turn: z.number() };

/** What people of the town may do (the figures' activities). To practise one needs something in hand. */
export const FOLK_DOING = [
  "fold-arms",
  "scan",
  "sit",
  "sit-read",
  "stretch",
  "trace",
  "warm-hands",
  "practise",
] as const;
/** What they may carry: at the belt or on the back, and in hand when they practise. */
export const FOLK_HOLDS = [
  "sword",
  "dagger",
  "mace",
  "hammer",
  "greatsword",
  "spear",
  "staff",
  "shortbow",
  "longbow",
  "round-shield",
] as const;

/** Somebody who lives here: one of the general bodies, dressed for the work. */
const FolkSchema = z
  .strictObject({
    id: z.string(),
    at: Place,
    /** Degrees to the right of the camera, as for the houses. */
    turn: z.number(),
    doing: z.enum(FOLK_DOING).optional(),
    holds: z.array(z.enum(FOLK_HOLDS)).min(1).max(2).optional(),
    /** Walks there and back, by these places, instead of standing. */
    way: z.array(Place).min(1).optional(),
    hair: z.string(),
    face: z.string(),
    wears: z.enum([
      "plain",
      "cloth",
      "leather",
      "plate",
      "town:shirt",
      "town:apron",
      "town:skirt",
      "town:housework",
    ]),
    colors: z.strictObject({
      skin: Color,
      hair: Color,
      eyes: Color,
      main: Color,
      trim: Color,
      legs: Color,
      boots: Color,
    }),
  })
  .refine(({ doing, holds }) => doing !== "practise" || holds, "practises with nothing in hand")
  .refine(({ doing, way }) => !doing || !way, "cannot walk and do something else");

export const TownSchema = z
  .strictObject({
    id: z.string(),
    name: z.string(),
    /** The files its models are in, in `props/`. */
    files: z.array(z.string()).min(1),
    /** The way down. `model`: the temple in the mountain, level with the ground. */
    entrance: z.strictObject({
      model: z.literal("cliff"),
      at: Place,
      radius: z.number().positive(),
    }),
    /** How far one gets: in a half circle before the entrance. */
    edge: z.strictObject({
      round: z.number().positive(),
      /** Round places beyond it one may step out to, through a gate: `[right, away, how wide to either side]`. */
      beyond: z.array(z.tuple([z.number(), z.number(), z.number().positive()])).optional(),
    }),
    /** From where on things turn pale in the distance, and where they are as pale as they get. */
    air: z
      .strictObject({ from: z.number().positive(), to: z.number().positive() })
      .refine(({ from, to }) => from < to, "it ends before it begins"),
    /** Where the party arrives. */
    start: Place,
    buildings: z.array(z.strictObject({ ...Standing, craft: z.string().optional() })).min(1),
    stalls: z.array(z.strictObject(Standing)),
    /** Grass instead of paving: round patches that run together, `[right, away, how wide to either side]`. */
    lawns: z.array(z.tuple([z.number(), z.number(), z.number().positive()])),
    /** The ways most people take: there the paving is trodden pale. `wide`: to either side. */
    paths: z.array(z.strictObject({ way: z.array(Place).min(2), wide: z.number().positive() })),
    /** What stands about: a well, carts, trees. */
    props: z.array(z.strictObject({ model: z.string(), at: Place, turn: z.number() })),
    folk: z.array(FolkSchema),
    /** Houses, walls and towers behind the square: nobody goes there. */
    background: z.array(z.strictObject({ model: z.string(), at: Place, turn: z.number() })),
    /** Which of `lights` it is seen in. */
    light: z.string(),
    lights: z.record(z.string(), TownLightSchema),
  })
  .superRefine((town, ctx) => {
    if (!town.lights[town.light])
      ctx.addIssue({ code: "custom", path: ["light"], message: `no light "${town.light}"` });
    const twice = (ids: readonly string[], path: string) => {
      for (const id of new Set(ids.filter((id, i) => ids.indexOf(id) !== i)))
        ctx.addIssue({ code: "custom", path: [path], message: `"${id}" is there twice` });
    };
    twice(
      [...town.buildings, ...town.stalls].map((b) => b.id),
      "buildings",
    );
    twice(
      town.folk.map((f) => f.id),
      "folk",
    );
  });

export type Town = z.infer<typeof TownSchema>;
export type TownFolk = Town["folk"][number];
export type TownLight = z.infer<typeof TownLightSchema>;

/** The city's plan. Throws when the data file is not valid. */
export const loadCity = (): Town => TownSchema.parse(city);
