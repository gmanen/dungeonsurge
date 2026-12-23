/**
 * The biome look test (`pnpm dev`, then /look/): one room with every surface
 * and the reference props, under the game's own light. Only served in
 * development; it is not part of the build. `?q=&r=&zoom=` aims the camera;
 * `?who=<ready-made build>&fq=&fr=&angle=` puts one on that hex, on guard, or `&cast=0..1` that far into a spell.
 */
import { loadContent, readyBuilds } from "@dungeonsurge/content";
import { hexKey, type Hex, type HexKey } from "@dungeonsurge/core";
import { hexToPixel } from "../src/layout.ts";
import { characterFigure } from "../src/scene/appearance.ts";
import { rockAround, type PropPlacement } from "../src/scene/dungeon.ts";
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

const archive = query.get("scene") === "archive";
if (archive) {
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
  ["banner", 3, -2],
  ["bookcase", 3, -1],
  ["papers", 2, -1],
  ["crate", 3, 1],
  ["pier", 3, 0],
  ["wall-lantern", 2, 2],
  ["wall-lantern", 3, -3],
  ["wall-lantern", 3, 0],
  ["crate", -3, -1],
  ["papers", 0, -2],
  ["rug", -2, 0],
  ["fallen-bookcase", 2, 1],
  ["buttress", -2, -2],
];

const props: PropPlacement[] = (
  archive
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
        ["crate", -3, -1],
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
const place = stage.buildPlace(floor, rockAround(floor), {
  floorColor: color(biome.floorColor),
  wallColor: color(biome.wallColor),
});
const built = performance.now();
place.setProps(props);
console.info(
  `place ${Math.round(built - began)} ms, props ${Math.round(performance.now() - built)} ms`,
);
const at = hexToPixel({ q: asked("q", 0), r: asked("r", -1) }, WORLD_HEX);
const content = loadContent();
const build = readyBuilds(content).find((b) => b.id === query.get("who"));
const figure = build && characterFigure(content, build);
const stand = hexToPixel({ q: asked("fq", 0), r: asked("fr", 0) }, WORLD_HEX);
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
  for (const { at, flame } of place.flames)
    stage.fire({ ...flame, at, radius: 2 + flame.size * 2.4, weight: 1 });
});
if (archive) {
  const chest = hexToPixel({ q: 2, r: -2 }, 1);
  stage.onFrame(() => stage.shaft([chest.x, chest.y], asked("hole", 1.25)));
}
await stage.prepare([]);
console.info(`ready ${Math.round(performance.now() - began)} ms`);
Object.assign(globalThis, { lookReady: true });
