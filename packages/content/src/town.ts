/**
 * The town: a fixed place, not a generated one. Every place in it is
 * `[right, away]` in hexes' sides, as the camera sees it, from the middle of
 * the dungeon's entrance; `turn` is how many degrees a front looks to the
 * right of the camera.
 */
import { z } from "zod";
import { BodySchema } from "./schemas/bodies.ts";
import { StanceSchema } from "./schemas/builds.ts";
import city from "../data/city.json" with { type: "json" };
import crafts from "../data/crafts.json" with { type: "json" };
import guilds from "../data/guilds.json" with { type: "json" };
import idles from "../data/idles.json" with { type: "json" };
import interests from "../data/interests.json" with { type: "json" };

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

/** The heads there are for them, by age and build: each with ears, a face and hair of its own. */
export const FOLK_FACES = ["elder", "granny", "heavy", "matron", "lad", "lass"] as const;
/** What else than the usual build they may have. */
export const FOLK_BUILDS = ["broad", "stooped"] as const;

/** What the button says that opens it. */
const Label = { label: z.string().min(1) };

/** What opens over the city when the player uses a thing or speaks to somebody: the page of a guild, or of a craft. */
export const OpensSchema = z.discriminatedUnion("panel", [
  /** What the guild's quartermaster has for sale. */
  z.strictObject({ panel: z.literal("shop"), guild: z.string(), ...Label }),
  /** The guild's quests. */
  z.strictObject({ panel: z.literal("quests"), guild: z.string(), ...Label }),
  /** Where the player makes what their own craft knows. */
  z.strictObject({ panel: z.literal("craft"), craft: z.string(), ...Label }),
]);

/** One of many of its kind. `opens`: what using this one opens, instead of what its kind does. */
const StandsAboutSchema = z.strictObject({
  model: z.string(),
  at: Place,
  turn: z.number(),
  opens: OpensSchema.optional(),
});

/** Somebody who lives here: one of the general bodies, dressed for the work, or a character drawn on their own (`who`). */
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
    /** Drawn on their own: the file with their head and clothes (`public/characters`), in place of `face` and `wears`. */
    who: z.string().optional(),
    /** The body of somebody drawn on their own (bodies.json), in place of `build` and `tall`. */
    body: BodySchema.optional(),
    /** How somebody drawn on their own stands. */
    stance: StanceSchema.optional(),
    face: z.enum(FOLK_FACES).optional(),
    build: z.enum(FOLK_BUILDS).optional(),
    /** How tall, beside most people: children do not work here, and nobody is a giant. */
    tall: z.number().min(0.88).max(1.08).optional(),
    wears: z
      .enum([
        "plain",
        "cloth",
        "leather",
        "plate",
        "town:shirt",
        "town:apron",
        "town:skirt",
        "town:housework",
        "town:tunic",
        "town:jerkin",
        "town:guard",
      ])
      .optional(),
    colors: z.strictObject({
      skin: Color,
      hair: Color,
      eyes: Color,
      main: Color,
      trim: Color,
      /** Not for somebody drawn on their own: theirs are painted. */
      legs: Color.optional(),
      boots: Color.optional(),
    }),
    /** What speaking to them opens, instead of a greeting. */
    opens: OpensSchema.optional(),
  })
  .refine(
    ({ who, body, stance, face, build, tall, wears, colors }) =>
      who
        ? body && stance && !face && !build && !tall && !wears && !colors.legs && !colors.boots
        : !body && !stance && face && wears && colors.legs && colors.boots,
    "needs a face, clothes and all colours, or `who` with a body and a stance",
  )
  .refine(({ doing, holds }) => doing !== "practise" || holds, "practises with nothing in hand")
  .refine(({ doing, way }) => !doing || !way, "cannot walk and do something else");

/** Something to do at a thing of the town (idles.json `offered`): companions do while the party stands about, the player when they like. */
const OfferSchema = z.strictObject({
  idle: z.string(),
  /** Where one stands for it: along the thing's front from its middle, and before that. */
  at: Place,
  /** Looking at the thing, or with the back to it. */
  faces: z.enum(["it", "away"]),
  /** Whom it draws most: those with one of these interests or habits. */
  interests: z.array(z.string()).optional(),
  habits: z.array(z.string()).optional(),
  /** For what stands all over the town: only offered where no house hides whoever is there. */
  inSight: z.literal(true).optional(),
});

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
    props: z.array(StandsAboutSchema),
    folk: z.array(FolkSchema),
    /** What there is to do at a kind of thing, by its model or its id: wherever one stands, it is offered. */
    things: z.record(
      z.string(),
      z.strictObject({
        offers: z.array(OfferSchema).min(1),
        /** What the player reads or notices there, one after the other. Whatever one looks at has some. */
        lines: z.array(z.string().min(1)).min(1).optional(),
        /** What using it opens. */
        opens: OpensSchema.optional(),
      }),
    ),
    /** What companions and townspeople say in passing. It fits anybody and names nobody. */
    greetings: z.array(z.strictObject({ say: z.string().min(1), reply: z.string().min(1) })).min(1),
    /** Houses, walls and towers behind the square: nobody goes there. */
    background: z.array(StandsAboutSchema),
    /** Which of `lights` it is seen in. */
    light: z.string(),
    lights: z.record(z.string(), TownLightSchema),
  })
  .superRefine((town, ctx) => {
    if (!town.lights[town.light])
      ctx.addIssue({ code: "custom", path: ["light"], message: `no light "${town.light}"` });
    const wrong = (path: (string | number)[], message: string) =>
      ctx.addIssue({ code: "custom", path: ["things", ...path], message });
    const there = new Set([
      town.entrance.model,
      ...[...town.buildings, ...town.stalls].map((b) => b.id),
      ...[...town.props, ...town.background].map((b) => b.model),
    ]);
    for (const [thing, { offers, lines }] of Object.entries(town.things)) {
      if (!there.has(thing)) wrong([thing], `no "${thing}" stands in the town`);
      if (!lines && offers.some(({ faces }) => faces === "it"))
        wrong([thing], "one looks at it and there is nothing to say (`lines`)");
      offers.forEach((offer, i) => {
        if (!idles.some((d) => d.id === offer.idle && "offered" in d && d.offered))
          wrong([thing, i], `"${offer.idle}" is no idle that is offered`);
        for (const id of offer.interests ?? [])
          if (!interests.some((d) => d.id === id)) wrong([thing, i], `unknown interest "${id}"`);
        for (const id of offer.habits ?? [])
          if (!idles.some((d) => d.id === id)) wrong([thing, i], `unknown habit "${id}"`);
      });
    }
    const opens = [
      ...town.folk.map((f) => ({ path: ["folk", f.id], opens: f.opens })),
      ...Object.entries(town.things).map(([id, t]) => ({ path: ["things", id], opens: t.opens })),
      ...(["props", "background"] as const).flatMap((all) =>
        town[all].map((p, i) => ({ path: [all, i], opens: p.opens })),
      ),
    ];
    for (const { path, opens: page } of opens) {
      if (!page) continue;
      const known =
        page.panel === "craft"
          ? crafts.some((c) => c.id === page.craft && "player" in c)
          : guilds.some((g) => g.id === page.guild);
      const what =
        page.panel === "craft" ? `craft of the player's "${page.craft}"` : `guild "${page.guild}"`;
      if (!known)
        ctx.addIssue({ code: "custom", path, message: `opens the page of no known ${what}` });
    }
    for (const { id, hall } of guilds)
      if (!town.buildings.some((b) => b.id === hall))
        ctx.addIssue({
          code: "custom",
          path: ["buildings"],
          message: `the hall "${hall}" of the guild "${id}" is not there`,
        });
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
export type Opens = z.infer<typeof OpensSchema>;
export type TownFolk = Town["folk"][number];
export type TownLight = z.infer<typeof TownLightSchema>;

/** The city's plan. Throws when the data file is not valid. */
export const loadCity = (): Town => TownSchema.parse(city);
