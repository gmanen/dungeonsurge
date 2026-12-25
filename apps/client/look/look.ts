/**
 * The biome look test (`pnpm dev`, then /look/): one room with every surface
 * and the reference props, under the game's own light. Only served in
 * development; it is not part of the build. `?q=&r=&zoom=` aims the camera;
 * `?who=<ready-made build>&fq=&fr=&angle=` puts one on that hex, on guard, or `&cast=0..1` that far into a spell.
 * `?dungeon=<seed>&at=<room id or template>` shows a room of a generated dungeon, all of it in view.
 */
import { loadContent, readyBuilds } from "@dungeonsurge/content";
import {
  createRng,
  generateDungeon,
  hexDistance,
  hexFromKey,
  hexKey,
  hexToWorld,
  type Hex,
  type HexKey,
} from "@dungeonsurge/core";
import { slide } from "../../../packages/core/src/combat/arena.ts";
import { hexToPixel } from "../src/layout.ts";
import { characterFigure, monsterFigure } from "../src/scene/appearance.ts";
import {
  foreground,
  rockAround,
  type FloorKind,
  type PropPlacement,
} from "../src/scene/dungeon.ts";
import { placedRecesses } from "../src/scene/recesses.ts";
import { WORLD_HEX } from "../src/scene/iso.ts";
import { createStage } from "../src/scene/stage.ts";

const query = new URLSearchParams(location.search);
const asked = (name: string, fallback: number): number => Number(query.get(name) ?? fallback);

const floor = new Set<HexKey>();
const room = (centre: Hex, radius: number) => {
  for (let q = -radius; q <= radius; q++)
    for (let r = -radius; r <= radius; r++)
      if (Math.abs(q + r) <= radius) floor.add(hexKey({ q: centre.q + q, r: centre.r + r }));
};

const store = query.get("scene") === "store";
const archive = store || query.get("scene") === "archive";
/** One prop: by a lamp, against the wall, and in the dark: `?prop=cage`. */
const single = query.get("prop");
/** Any props: `?props=table.0.0,chair.1.0&size=4` in a plain room, without `size` in two rooms and a corridor. */
const listed = query
  .get("props")
  ?.split(",")
  .map((p) => p.split("."))
  .map(([model, q, r]): [string, number, number] => [model!, Number(q), Number(r)]);
/** A room set out by hand, as in the game: `?scene=still-hall`. */
const template = loadContent().rooms.find((r) => r.id === query.get("scene"));
/** A whole dungeon, as a run would have it: `?dungeon=71&at=still-hall`. */
const generated = query.has("dungeon")
  ? generateDungeon(loadContent(), loadContent().territories[0]!.id, createRng(asked("dungeon", 1)))
      .map
  : null;
const shown =
  generated &&
  (Object.values(generated.rooms).find(
    (r) => r.id === query.get("at") || r.template === query.get("at"),
  ) ??
    generated.rooms[generated.entrance]!);
if (generated) for (const key of generated.floor) floor.add(key);
else if (template) room({ q: 0, r: 0 }, template.radius.max);
else if (listed && query.has("size")) room({ q: 0, r: 0 }, asked("size", 4));
else if (single) room({ q: 0, r: 0 }, 3);
else if (archive) {
  // One corner of a small room.
  for (let r = -3; r <= 2; r++)
    for (let q = -4; q <= 3; q++) if (q + r >= -4 && q + r <= 4) floor.add(hexKey({ q, r }));
} else {
  room({ q: 0, r: 0 }, 5);
  for (let i = 5; i < 11; i++) for (const r of [0, 1]) floor.add(hexKey({ q: i, r: r - 1 }));
  room({ q: 13, r: -2 }, 3);
}

const ARCHIVE: Array<[string, number, number]> = [
  ["wall-torch", -1, -3],
  ["archway", 0, -3],
  ["bookcase", 1, -3],
  ["crate-lantern", 2, -3],
  ["chest", 2, -2],
  ["buttress", 3, -2],
  ["bookcase", 3, -1],
  ["papers", 2, -1],
  ["barrel", 0, 2],
  ["pier", 3, 0],
  ["wall-lantern", 2, 2],
  ["niche", 3, -3],
  ["barrel", -3, -1],
  ["papers", 0, -2],
  ["rug", -1, -1],
  ["fallen-bookcase", 2, 1],
  ["banner", 3, 1],
  ["wall-lantern", 3, 0],
];

/** Everything else that was shaped, side by side: `?scene=store`. */
const STORE: typeof ARCHIVE = [
  ["wall-lantern", -1, -3],
  ["sarcophagus", 0, -3],
  ["sarcophagus", 2, -3],
  ["wall-torch", 3, -3],
  ["weapon-rack", 3, -2],
  ["weapon-rack", 3, 0],
  ["wall-lantern", 3, -1],
  ["well", 1, -1],
  ["lectern", -1, -2],
  ["barrel", -1, 0],
  ["fallen-pillar", 1, 1],
  ["table", 0, 1],
  ["urns", -2, 0],
  ["candles", 0, 0],
  ["candles", -2, 1],
  ["pallet", -2, -1],
  ["barrel", -3, 0],
  ["fallen-beams", 1, 2],
  ["cocoons", 2, 0],
];

const model = (id: string) => loadContent().props.find((p) => p.id === id)?.model ?? "";
const props: PropPlacement[] = generated
  ? generated.props.map((p) => ({ model: model(p.prop), hex: p.hex, faces: p.faces }))
  : (template
      ? [
          ...(template.furniture ?? []).map((f): [string, number, number] => [
            f.prop,
            f.at.q,
            f.at.r,
          ]),
          ...(template.camp ? [[template.camp, 0, 0] as [string, number, number]] : []),
        ]
      : listed
        ? listed
        : single
          ? ([
              ["wall-torch", 1, -3],
              ["candles", 0, 0],
              [single, 0, -1],
              [single, 1, -1],
              [single, 3, -2],
              [single, -2, 2],
            ] as Array<[string, number, number]>)
          : store
            ? STORE
            : archive
              ? ARCHIVE
              : ([
                  ["wall-torch", 0, -5],
                  ["wall-torch", 5, -5],
                  ["wall-torch", -2, 1],
                  ["wall-torch", 2, 2],
                  ["wall-torch", 13, -4],
                  ["pillar", -2, -1],
                  ["pillar", 2, -3],
                  ["pillar", 1, 1],
                  ["barrel", 4, -5],
                  ["barrel", 4, -3],
                  ["barrel", -1, -3],
                  ["crate", 3, -5],
                  ["crate", 0, -1],
                  ["crate", 3, -1],
                  ["rubble", -3, 1],
                  ["debris", -4, 1],
                  ["chest", 1, -5],
                  ["table", -1, 3],
                  ["barrel", -3, -1],
                  ["sack", -4, 0],
                  ["bookcase", 2, -5],
                  ["bones", 1, 3],
                  ["sarcophagus", 13, -2],
                  ["weapon-rack", 11, 0],
                  ["urns", 15, -4],
                ] as Array<[string, number, number]>)
    ).map(([model, q, r]) => ({ model, hex: { q, r } }));

const biome = loadContent().biomes.find((b) => b.id === (query.get("biome") ?? "dungeon"));
if (!biome) throw new Error("no such biome");
const color = (hex: string): number => Number.parseInt(hex.slice(1), 16);

const began = performance.now();
const stage = createStage();
document.body.append(stage.canvas);
const opened = placedRecesses(floor, props).map((r) => hexKey(r.hex));
const drawn = new Set([...floor, ...opened]);
const rock = rockAround(drawn);
const beyond = generated ? foreground(drawn, rock) : new Map<string, { light: number }>();
if (generated) {
  // As in a run, with everything in sight.
  const seen = [...drawn, ...rock, ...beyond.keys()].map(hexFromKey);
  const [q, r] = [seen.map((h) => h.q), seen.map((h) => h.r)];
  stage.fog.setBounds(Math.min(...q), Math.min(...r), Math.max(...q), Math.max(...r));
  for (const h of seen) stage.fog.set(h, beyond.get(hexKey(h))?.light ?? 1, 1);
  stage.fog.setOn(true);
}
const place = stage.buildPlace(drawn, new Set([...rock, ...beyond.keys()]), {
  beyond: new Set(beyond.keys()),
  recesses: new Set(opened),
  biome,
  pools: props.filter((p) => p.model === "still-water").map((p) => p.hex),
  // `?floor=cobbles`: any floor for any room.
  rooms: generated
    ? Object.values(generated.rooms).map((r) => {
        const t = loadContent().rooms.find((x) => x.id === r.template);
        return { hexes: r.hexes, floor: t?.floor, tall: t?.tall };
      })
    : [
        {
          hexes: [...drawn],
          tall: template?.tall,
          floor: (query.get("floor") as FloorKind | null) ?? template?.floor,
        },
      ],
});
const built = performance.now();
place.setProps(props);
console.info(
  `place ${Math.round(built - began)} ms, props ${Math.round(performance.now() - built)} ms`,
);
const middle = shown?.centre ?? { q: 0, r: 0 };
const lookedAt = { q: middle.q + asked("q", 0), r: middle.r + asked("r", shown ? 0 : -1) };
const at = hexToPixel(lookedAt, WORLD_HEX);
const content = loadContent();
const build = readyBuilds(content).find((b) => b.id === query.get("who"));
const figure = build && characterFigure(content, build);
const stand = hexToPixel({ q: asked("fq", 0), r: asked("fr", 0) }, WORLD_HEX);
/** Only the strongest few flames are drawn: in a whole dungeon, take those nearest to what is looked at. */
const burning = () =>
  shown
    ? [...place.flames]
        .sort((a, b) => hexDistance(a.hex, lookedAt) - hexDistance(b.hex, lookedAt))
        .filter(({ flame }, i) => flame.onWall || i < 12)
    : place.flames;
stage.onFrame(() => {
  if (figure)
    stage.figure("who", figure, {
      ...stand,
      angle: asked("angle", 1.2),
      guard: true,
      down: false,
      windup: query.has("cast") ? { skill: true, t: asked("cast", 1) } : null,
    });
  for (const { at, radius } of place.holes) stage.shaft(at, radius);
  stage.resize(innerWidth, innerHeight);
  stage.look(at, asked("zoom", 2));
  for (const { at, flame } of burning())
    stage.fire({ ...flame, at, radius: flame.reach ?? 2 + flame.size * 2.4, weight: 1 });
});
if (archive) {
  const chest = hexToPixel({ q: 2, r: -2 }, 1);
  stage.onFrame(() => stage.shaft([chest.x, chest.y], asked("hole", 1.25)));
}
// `?party=1`: people in the archive, by `&names=<ready-made build>,...` or the first four, or `&monsters=<id>,...`; `?party=2`: as close to the walls and corners as the rules let them.
const PEOPLE: Record<
  string,
  ReadonlyArray<readonly [q: number, r: number, x: number, y: number, angle: number]>
> = {
  "1": [
    [0, -1, 0, 0, 0.5],
    [1, -1, 0.3, 0, -0.6],
    [1, 0, 0, 0.2, 3.6],
    [-1, -2, 0.2, 0.2, 1],
  ],
  "2": [
    [3, -3, 1.5, -1.5, 2.4],
    [0, -3, 0.4, -2, 1.5],
    [3, -2, 2, 1, 3],
    [-1, -3, -2, 0, 0.6],
  ],
};
const arena = { floor: [...floor] };
const names = query.get("names")?.split(",");
const monsters = query.get("monsters")?.split(",") ?? [];
const builds = names
  ? names.flatMap((name) => readyBuilds(content).filter((b) => b.id === name))
  : readyBuilds(content);
const people = (archive ? (PEOPLE[query.get("party") ?? ""] ?? []) : []).map(
  ([q, r, x, y, angle], i) => {
    // Walked there, from the middle of the hex.
    let p = hexToWorld({ q, r });
    for (let step = 0; step < 40; step++)
      p = slide(arena, p, { x: p.x + x / 40, y: p.y + y / 40 }, content.combat.bodyRadius);
    const monster = monsters[i];
    // `<id>:<n>`: the n-th look of its kind.
    const [kind, turn] = monster?.split(":") ?? [];
    const spec = kind
      ? monsterFigure(content, kind, false, Number(turn ?? 0))
      : characterFigure(content, builds[i]!);
    return { spec, p, angle };
  },
);
// `&aim=0..1`: the monsters that far into a blow; `&down=1`: struck down.
const aims = query.get("aim");
stage.onFrame(() =>
  people.forEach(({ spec, p, angle }, i) => {
    stage.figure(`person ${i}`, spec, {
      x: p.x * Math.sqrt(3) * WORLD_HEX,
      y: p.y * Math.sqrt(3) * WORLD_HEX,
      angle,
      guard: aims !== null && !!monsters[i],
      windup: aims !== null && monsters[i] ? { skill: false, t: Number(aims) } : null,
      free: i > 0,
      down: query.has("down") && !!monsters[i],
    });
  }),
);
await stage.prepare([]);
console.info(`ready ${Math.round(performance.now() - began)} ms`);
Object.assign(globalThis, { lookReady: true });
