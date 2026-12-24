/**
 * The town: a fixed place, not a generated one. Every place in it is
 * `[right, away]` in hexes' sides, as the camera sees it, from the middle of
 * the dungeon's entrance; `turn` is how many degrees a front looks to the
 * right of the camera.
 */
import { z } from "zod";
import data from "../data/town.json" with { type: "json" };

const Place = z.tuple([z.number(), z.number()]);
const Color = z.string().regex(/^#[0-9a-f]{6}$/);

const TownLightSchema = z.strictObject({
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
  }),
});

const Standing = { id: z.string(), name: z.string(), at: Place, turn: z.number() };

export const TownSchema = z
  .strictObject({
    id: z.string(),
    name: z.string(),
    /** The way down. `model`: the open court ("entrance") or the shrine over the stair ("gatehouse"). */
    entrance: z.strictObject({
      model: z.enum(["entrance", "gatehouse"]),
      at: Place,
      radius: z.number().positive(),
    }),
    /** Where the party arrives. */
    start: Place,
    buildings: z.array(z.strictObject({ ...Standing, craft: z.string().optional() })).min(1),
    stalls: z.array(z.strictObject(Standing)),
    /** What stands about: a well, carts, trees. */
    props: z.array(z.strictObject({ model: z.string(), at: Place, turn: z.number() })),
    /** Houses, walls and towers behind the square: nobody goes there. */
    background: z.array(z.strictObject({ model: z.string(), at: Place, turn: z.number() })),
    /** Which of `lights` it is seen in. */
    light: z.string(),
    lights: z.record(z.string(), TownLightSchema),
  })
  .superRefine((town, ctx) => {
    if (!town.lights[town.light])
      ctx.addIssue({ code: "custom", path: ["light"], message: `no light "${town.light}"` });
    const ids = [...town.buildings, ...town.stalls].map((b) => b.id);
    for (const id of new Set(ids.filter((id, i) => ids.indexOf(id) !== i)))
      ctx.addIssue({ code: "custom", path: ["buildings"], message: `"${id}" is there twice` });
  });

export type Town = z.infer<typeof TownSchema>;
export type TownLight = z.infer<typeof TownLightSchema>;

/** The town's plan. Throws when the data file is not valid. */
export const loadTown = (): Town => TownSchema.parse(data);
