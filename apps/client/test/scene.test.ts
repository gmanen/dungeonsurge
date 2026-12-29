/// <reference types="node" />
/** The 3D view: its maths, and that every look named in the data has a model. */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { describe, expect, it, vi } from "vitest";
import { type BufferGeometry, Euler, MeshBasicMaterial, Vector3 } from "three";
import { loadCity, loadContent, readyBuilds } from "@dungeonsurge/content";
import {
  createRng,
  generateDungeon,
  hexDistance,
  hexKey,
  hexNeighbors,
  type Hex,
} from "@dungeonsurge/core";
import { hexToPixel, pixelToHex } from "../src/layout.ts";
import {
  characterFigure,
  eliteLook,
  jobColors,
  monsterFigure,
  packTurns,
} from "../src/scene/appearance.ts";
import { folkFigure } from "../src/town/folk.ts";
import { createShaft, paintLamps } from "../src/scene/lamplight.ts";
import {
  drains,
  foreground,
  MIDDLE,
  rockAround,
  stretches,
  wallMount,
} from "../src/scene/dungeon.ts";
import { HIGH_WALL, isLowWall, openings, TALL_WALL, WALL_HEIGHT } from "../src/scene/stonework.ts";
import { blocks } from "../src/scene/masonry.ts";
import { PALE, struckLook } from "../src/scene/struck.ts";
import { createPools } from "../src/scene/cel.ts";
import { createFogField } from "../src/scene/shade.ts";
import { BODY_NAMES, createFigure } from "../src/scene/figure.ts";
import { ACTIVITIES, activityOf, FRAME, LAID, limb, type Activity } from "../src/scene/idles.ts";
import { createFrameList } from "../src/scene/frames.ts";
import {
  arenaZoom,
  AWAY,
  figureAt,
  groundToScreen,
  screenToGround,
  viewToWorld,
  WORLD_HEX,
  worldToView,
  type IsoView,
} from "../src/scene/iso.ts";
import { MODEL_BONES } from "../src/scene/models/character.ts";
import {
  KIT_ARMOR,
  KIT_CROWD,
  clothesFile,
  clothesParts,
  creatureParts,
  kitParts,
  partNames,
  pickParts,
  type KitLook,
} from "../src/scene/models/kit.ts";
import { heroFiles } from "../src/scene/models/heroes.ts";
import { LANDMARK_MODELS } from "../src/scene/models/landmarks.ts";
import { RECESS_MODELS } from "../src/scene/models/recesses.ts";
import { placedRecesses, recesses } from "../src/scene/recesses.ts";
import { unsqueeze } from "../src/scene/models/squeezed.ts";
import { chanceLook, FIRST_LOOK } from "../src/wardrobe/looks.ts";
import { HELD, isHeld } from "../src/scene/models/gear.ts";
import { HAIR_STYLES, WORN_MODELS } from "../src/scene/models/humanoid.ts";
import { DRESSING } from "../src/scene/models/dressing.ts";
import { LITTER, WALL_FOOT, WALL_TOPS, WALL_WEAR } from "../src/scene/models/wear.ts";
import {
  FLOOR_DRESSING,
  LOW_PROPS,
  PROP_MODELS,
  UNKNOWN_PROP,
  WALL_DRESSING,
} from "../src/scene/models/props.ts";
import { BOOKS, SceneryBuilder, type PropModel } from "../src/scene/models/scenery.ts";
import { shapesNamed, shapesOf } from "../src/scene/models/needs.ts";
import { packedIn, readWorn, wornFiles } from "../src/scene/models/worn.ts";
import WORN_FILES from "../src/scene/models/wornFiles.json" with { type: "json" };
import { floorSlab } from "../src/scene/textures.ts";
import { separate } from "../src/scene/hud.ts";
import {
  ACTION_GESTURES,
  poseCrouched,
  poseHumanoid,
  poseStooped,
  poseRat,
  poseSpider,
  type Motion,
} from "../src/scene/pose.ts";

const content = loadContent();
const folder = new URL("../public/characters/", import.meta.url);
/** Every character file, unpacked as the game does it. */
const files = new Map<string, ArrayBuffer>();
for (const name of readdirSync(folder)) {
  const bytes = new Uint8Array(readFileSync(new URL(name, folder)));
  files.set(name.replace(".glb", ""), await unsqueeze(bytes.buffer));
}
const heroes = new URL("../public/heroes/", import.meta.url);
/** The heads, eyes and hair a player chooses from. */
const chosen = new Map<string, ArrayBuffer>();
for (const name of readdirSync(heroes).filter((n) => n.endsWith(".glb"))) {
  const bytes = new Uint8Array(readFileSync(new URL(name, heroes)));
  chosen.set(name.replace(".glb", ""), await unsqueeze(bytes.buffer));
}
const wardrobe = new URL("../public/clothes/", import.meta.url);
/** The sets of armour, a file each. */
const sets = new Map<string, ArrayBuffer>();
for (const name of readdirSync(wardrobe)) {
  const bytes = new Uint8Array(readFileSync(new URL(name, wardrobe)));
  sets.set(name.replace(".glb", ""), await unsqueeze(bytes.buffer));
}
function character(name: string): ArrayBuffer {
  const file = files.get(name);
  if (!file) throw new Error(`no character file "${name}"`);
  return file;
}
/** What a character file says about itself (the JSON part of a binary glTF). */
const jsonOf = (file: ArrayBuffer) =>
  JSON.parse(
    new TextDecoder().decode(new Uint8Array(file, 20, new DataView(file).getUint32(12, true))),
  );
const view: IsoView = { x: 120, y: -40, zoom: 1.5, width: 800, height: 600 };

describe("the isometric view", () => {
  it("turns ground points into view points and back", () => {
    for (const at of [
      { x: 0, y: 0 },
      { x: 300, y: 75 },
      { x: -90, y: 210 },
    ]) {
      const back = viewToWorld(view, worldToView(view, at));
      expect(back.x).toBeCloseTo(at.x);
      expect(back.y).toBeCloseTo(at.y);
    }
  });

  it("what it looks at is in the middle, and what is raised is higher on screen", () => {
    expect(worldToView(view, view)).toEqual({ x: 400, y: 300 });
    expect(worldToView(view, view, 30).y).toBeLessThan(300);
  });

  it("walking up the screen goes away from the camera, straight up the view", () => {
    const step = { x: view.x + AWAY.x * 100, y: view.y + AWAY.y * 100 };
    const at = worldToView(view, step);
    expect(at.x).toBeCloseTo(400);
    expect(at.y).toBeLessThan(300);
    const round = groundToScreen(screenToGround({ x: 0.3, y: -0.7 }));
    expect(round.x).toBeCloseTo(0.3);
    expect(round.y).toBeCloseTo(-0.7);
  });

  it("the whole arena fits on the canvas", () => {
    const radius = 6;
    const fit: IsoView = { ...view, x: 0, y: 0, zoom: arenaZoom(800, 600, radius) };
    for (const corner of [
      { q: radius, r: 0 },
      { q: 0, r: radius },
      { q: -radius, r: radius },
      { q: 0, r: -radius },
    ]) {
      const p = worldToView(fit, hexToPixel(corner, WORLD_HEX));
      expect(p.x).toBeGreaterThan(0);
      expect(p.x).toBeLessThan(800);
      expect(p.y).toBeGreaterThan(0);
      expect(p.y).toBeLessThan(600);
    }
  });

  it("a click on somebody's body means them; at somebody's feet means the one standing there", () => {
    const front = { id: "front", at: { x: 120, y: -40 }, scale: 1 };
    const behind = {
      id: "behind",
      at: { x: 120 + AWAY.x * 52, y: -40 + AWAY.y * 52 },
      scale: 1,
    };
    const chest = worldToView(view, front.at, 30);
    expect(figureAt(view, chest, [front])).toBe("front");
    expect(figureAt(view, worldToView(view, behind.at), [front, behind])).toBe("behind");
    expect(figureAt(view, { x: 20, y: 20 }, [front, behind])).toBeNull();
  });
});

describe("the frame", () => {
  it("a fight that ends during a frame does not draw again over the dungeon", () => {
    const frames = createFrameList();
    const drawn: string[] = [];
    let over = false;
    frames.add(() => {
      if (over) stopFight();
      drawn.push("dungeon");
    });
    const stopFight = frames.add(() => drawn.push("fight"));
    frames.run(16);
    over = true;
    frames.run(16);
    frames.run(16);
    expect(drawn).toEqual(["dungeon", "fight", "dungeon", "dungeon"]);
  });

  it("a fight that starts during a frame draws from the next one", () => {
    const frames = createFrameList();
    let fights = 0;
    let started = false;
    frames.add(() => {
      if (!started) frames.add(() => fights++);
      started = true;
    });
    frames.run(16);
    expect(fights).toBe(0);
    frames.run(16);
    expect(fights).toBe(1);
  });
});

describe("walls", () => {
  it("a wall between the camera and a floor is cut low; one behind the floor stands", () => {
    const floor: Hex = { q: 0, r: 0 };
    const isFloor = (h: Hex) => hexKey(h) === hexKey(floor);
    // The view is turned so that a hex direction goes straight up the screen.
    expect(isLowWall({ q: -1, r: 1 }, isFloor)).toBe(true);
    expect(isLowWall({ q: 1, r: -1 }, isFloor)).toBe(false);
  });

  it("a wall that shows only its dark back is cut low for a floor behind its edge; one with a floor before it stands", () => {
    const wall: Hex = { q: 0, r: 0 };
    // Behind it (up the screen) and to its right.
    const aside: Hex = { q: 2, r: -1 };
    const before: Hex = { q: -1, r: 1 };
    const among = (floors: Hex[]) => (h: Hex) => floors.some((f) => hexKey(f) === hexKey(h));
    expect(isLowWall(wall, among([aside]))).toBe(true);
    expect(isLowWall(wall, among([aside, before]))).toBe(false);
  });

  it("goes on with ever darker rock in front of a room, and leaves its back alone", () => {
    const floor = new Set<string>();
    for (let q = -3; q <= 3; q++)
      for (let r = -3; r <= 3; r++) if (Math.abs(q + r) <= 3) floor.add(hexKey({ q, r }));
    const rock = rockAround(floor);
    const beyond = foreground(floor, rock);
    expect(beyond.size).toBeGreaterThan(0);
    for (const [key, { from, light }] of beyond) {
      expect(floor.has(key) || rock.has(key), key).toBe(false);
      expect(rock.has(from), key).toBe(true);
      expect(light).toBeLessThan(1);
    }
    expect(beyond.has(hexKey({ q: -5, r: 5 }))).toBe(true);
    expect(beyond.has(hexKey({ q: 5, r: -5 }))).toBe(false);
  });
});

describe("the floor's slabs", () => {
  it("every point of a slab finds the same slab, and a point past its edge the next", () => {
    for (const [x, z] of [
      [0, 0],
      [7.3, -4.1],
      [-12.8, 9.6],
    ] as const) {
      const slab = floorSlab(x, z);
      expect(slab.minX).toBeLessThanOrEqual(x);
      expect(slab.maxX).toBeGreaterThanOrEqual(x);
      expect(slab.minZ).toBeLessThanOrEqual(z);
      expect(slab.maxZ).toBeGreaterThanOrEqual(z);
      const corner = floorSlab(slab.minX + 0.05, slab.maxZ - 0.05);
      expect(corner.minX).toBeCloseTo(slab.minX);
      expect(corner.maxZ).toBeCloseTo(slab.maxZ);
      expect(corner.whole).toBe(slab.whole);
      expect(floorSlab(slab.maxX + 0.05, z).minX).toBeCloseTo(slab.maxX);
    }
  });

  it("some are broken, most are whole", () => {
    let whole = 0;
    for (let i = 0; i < 400; i++) if (floorSlab(i * 1.37, i * 0.91).whole) whole++;
    expect(whole).toBeGreaterThan(200);
    expect(whole).toBeLessThan(370);
  });
});

describe("drains in the floor", () => {
  it("are one to a room at most, on slabs, and never two in sight", () => {
    const content = loadContent();
    let all = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const { map } = generateDungeon(content, "upper-warrens", createRng(seed));
      const rooms = Object.values(map.rooms).map((r) => ({
        hexes: r.hexes,
        floor: content.rooms.find((t) => t.id === r.template)?.floor,
      }));
      const found = drains(new Set(map.floor), rooms);
      all += found.length;
      const lies = found.map((d) => hexKey(pixelToHex(d.x, d.z, 1)));
      for (const room of rooms) {
        const here = lies.filter((key) => room.hexes.includes(key)).length;
        expect(here).toBeLessThanOrEqual(room.floor && room.floor !== "slabs" ? 0 : 1);
      }
      for (const [i, a] of found.entries())
        for (const b of found.slice(i + 1))
          expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(14);
    }
    expect(all).toBeGreaterThan(12);
  });
});

describe("stretches of wall", () => {
  const side = (from: number, to: number, x = 0.75) => ({
    wall: { q: Math.round(from), r: 0 },
    out: 0,
    a: [x, from] as [number, number],
    b: [x, to] as [number, number],
  });
  it("join sides that lie in one line and touch, whatever their order", () => {
    // Off by a hair, as sums of roots are: still one line.
    const found = stretches([side(1, 2, 0.7500001), side(0, 1, 0.7499999), side(2, 3)]);
    expect(found.map(({ from, to, walls }) => [from, to, walls.length])).toEqual([[0, 3, 3]]);
  });
  it("end at a gap and at a step in the wall", () => {
    expect(stretches([side(0, 1), side(2, 3)])).toHaveLength(2);
    expect(stretches([side(0, 1), side(1, 2, 1.5)])).toHaveLength(2);
  });
});

describe("blocks of a wall", () => {
  const line = 215;
  const high = 0.68;
  it("are the same whichever part of the wall asks: they run on from face to face", () => {
    for (let course = 0; course < 6; course++) {
      const inside = (runs: ReturnType<typeof blocks>) =>
        runs.filter((r) => r.to > 2 && r.from < 3).map((r) => [r.from, r.to, r.tall]);
      const near = inside(blocks(line, course, high, 2, 3));
      expect(near.length).toBeGreaterThan(0);
      expect(inside(blocks(line, course, high, -4, 9))).toEqual(near);
    }
  });
  it("fill each course, tall ones both of theirs, with no slivers", () => {
    let tall = 0;
    for (let course = 0; course < 20; course += 2) {
      const lower = blocks(line, course, high, 0, 20).filter((r) => r.from < 20 && r.to > 0);
      const over = lower.filter((r) => r.tall);
      const upper = blocks(line, course + 1, high, 0, 20).filter((r) => r.from < 20 && r.to > 0);
      tall += over.length;
      for (const r of [...lower, ...upper]) expect(r.to - r.from).toBeGreaterThan(0.3);
      const both = [...upper, ...over].sort((p, q) => p.from - q.from);
      both.slice(1).forEach((r, i) => expect(r.from).toBeCloseTo(both[i]!.to));
    }
    expect(tall).toBeGreaterThan(5);
  });
});

describe("small lamps on walls", () => {
  const lamp = (x: number, onWall?: readonly [number, number]) => ({
    at: [x, 1.6, 0] as const,
    radius: 3,
    ...(onWall && { onWall }),
  });
  const lit = (fires: Parameters<typeof paintLamps>[1], most?: number) => {
    const { value } = createShaft().lamps;
    paintLamps(value, fires, 0, 0, 0, most);
    return value.filter((v, i) => i % 2 === 1 && v.w > 0).length;
  };
  it("leave other fires to the real lights, and are dark far away", () => {
    expect(lit([lamp(1), lamp(2, [0, 1]), lamp(40, [0, 1])])).toBe(1);
  });
  it("a flame that reaches nowhere is only drawn", () => {
    expect(lit([{ ...lamp(1, [0, 1]), radius: 0 }, lamp(2, [0, 1])], 1)).toBe(1);
    expect(lit([{ ...lamp(1, [0, 1]), radius: 0 }])).toBe(0);
  });
  it("are only so many at once, the nearest ones", () => {
    expect(lit(Array.from({ length: 12 }, (_, i) => lamp(i, [0, 1])))).toBe(6);
    expect(lit([lamp(1, [0, 1]), lamp(2, [0, 1]), lamp(5, [0, 1])], 2)).toBe(2);
  });
});

describe("openings of rooms", () => {
  it("have a pier in the wall at each side, and stones across the floor between them", () => {
    const content = loadContent();
    let gates = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const { map } = generateDungeon(content, "upper-warrens", createRng(seed));
      const floor = new Set(map.floor);
      const { jambs, sills } = openings(floor, Object.values(map.rooms));
      gates += jambs.length / 2;
      for (const { wall, x, z } of jambs) {
        expect(floor.has(hexKey(wall))).toBe(false);
        // Its middle is in the rock: nobody walks through it.
        expect(floor.has(hexKey(pixelToHex(x, z, 1)))).toBe(false);
      }
      for (const { x, z } of sills) expect(floor.has(hexKey(pixelToHex(x, z, 1)))).toBe(true);
      // Every sill lies between two piers that are not far off.
      for (const s of sills)
        expect(
          jambs.filter((j) => Math.hypot(j.x - s.x, j.z - s.z) < 8).length,
        ).toBeGreaterThanOrEqual(2);
    }
    expect(gates).toBeGreaterThan(12 * 6);
  });

  it("no pier and no sill gives a shut way away: they stand as if there were none", () => {
    const content = loadContent();
    let ways = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const { map } = generateDungeon(content, "upper-warrens", createRng(seed));
      const rooms = Object.values(map.rooms);
      const doors = rooms.flatMap(
        ({ behind }) => map.props.find((p) => p.id === behind?.door)?.hex ?? [],
      );
      const shut = new Set(doors.map(hexKey));
      const beside = (door: Hex, { jambs, sills }: ReturnType<typeof openings>) => {
        const at = hexToPixel(door, 1);
        return [...jambs, ...sills]
          .filter((s) => Math.hypot(s.x - at.x, s.z - at.y) < 1.8)
          .map((s) => `${s.x.toFixed(2)},${s.z.toFixed(2)}`)
          .sort();
      };
      const floor = new Set(map.floor);
      const open = openings(floor, rooms);
      const kept = openings(floor, rooms, shut);
      const none = openings(new Set(map.floor.filter((key) => !shut.has(key))), rooms);
      for (const door of doors) {
        if (beside(door, open).length > beside(door, none).length) ways++;
        expect(beside(door, kept)).toEqual(beside(door, none));
      }
    }
    expect(ways).toBeGreaterThan(12);
  });
});

describe("recesses in corridors", () => {
  it("open into rock beside a corridor, apart from each other, and lead nowhere", () => {
    const content = loadContent();
    const models = new Set<string>();
    const kinds = content.biomes[0]!.look.corridors;
    for (let seed = 1; seed <= 12; seed++) {
      const { map } = generateDungeon(content, "upper-warrens", createRng(seed));
      const floor = new Set(map.floor);
      const rooms = new Set(Object.values(map.rooms).flatMap((r) => r.hexes));
      const hung = new Set(map.props.map((p) => hexKey(p.hex)).filter((k) => !floor.has(k)));
      const found = recesses(floor, rooms, hung, kinds);
      expect(found.length).toBeGreaterThan(2);
      expect(recesses(floor, rooms, hung, kinds)).toEqual(found);
      for (const [i, { hex, front, model }] of found.entries()) {
        models.add(model);
        expect(floor.has(hexKey(hex)) || hung.has(hexKey(hex))).toBe(false);
        expect(floor.has(front) && !rooms.has(front)).toBe(true);
        // Every floor it touches is the corridor's.
        const beside = hexNeighbors(hex).map(hexKey);
        expect(beside).toContain(front);
        expect(beside.some((key) => rooms.has(key))).toBe(false);
        for (const other of found.slice(i + 1))
          expect(hexDistance(hex, other.hex)).toBeGreaterThan(3);
      }
    }
    expect([...models].sort()).toEqual([...kinds].sort());
  });
});

describe("an arch in the wall of a room", () => {
  it("opens the wall it is put in, and only what is put in a wall", () => {
    const floor = new Set(["0,0", "1,0", "0,1", "1,1"]);
    const arch = { model: "book-arch", hex: { q: 1, r: -1 } };
    const [found, ...more] = placedRecesses(floor, [
      arch,
      { model: "book-arch", hex: { q: 0, r: 0 } },
      { model: "wall-torch", hex: { q: 0, r: -1 } },
    ]);
    expect(more).toEqual([]);
    expect(found).toMatchObject(arch);
    expect(floor.has(found!.front)).toBe(true);
    expect(hexNeighbors(arch.hex).map(hexKey)).toContain(found!.front);
  });
});

describe("a wall torch", () => {
  const room = new Set(["0,0", "1,0", "0,1", "1,1", "-1,1"]);
  const isFloor = (h: Hex) => room.has(hexKey(h));
  const tall = () => 2.5;
  const low = () => 0.4;

  it("hangs on the wall beside it, turned to the room", () => {
    const mount = wallMount({ q: 0, r: 0 }, isFloor, tall);
    expect(mount).not.toBeNull();
    // Near the edge of its hex, looking towards the middle.
    const { x, z, out } = mount!;
    expect(Math.hypot(x, z)).toBeGreaterThan(0.5);
    expect(Math.hypot(x, z)).toBeLessThan(1);
    expect(-(x * Math.cos(out) + z * Math.sin(out)) / Math.hypot(x, z)).toBeGreaterThan(0.8);
  });

  it("set in the wall of a corridor, hangs on the face that looks on the corridor", () => {
    const rock: Hex = { q: 1, r: -1 };
    const mount = wallMount(rock, isFloor, tall);
    expect(mount).not.toBeNull();
    const { x, z, out } = mount!;
    const front = pixelToHex(x + Math.cos(out) * 0.5, z + Math.sin(out) * 0.5, 1);
    expect(isFloor(front)).toBe(true);
    const behind = pixelToHex(x - Math.cos(out) * 0.5, z - Math.sin(out) * 0.5, 1);
    expect(behind).toEqual(rock);
  });

  it("a row of wall hexes is one straight wall", () => {
    const long = (h: Hex) => h.r >= 0;
    const faces = [0, 1, 2, 3].map((q) => wallMount({ q, r: 0 }, long, tall)!);
    for (const face of faces) {
      expect(face.z).toBeCloseTo(faces[0]!.z);
      expect(face.out).toBeCloseTo(Math.PI / 2);
    }
  });

  it("never floats: in the middle of a room, or by a wall cut low, it gets something to stand on", () => {
    const open = () => true;
    expect(wallMount({ q: 0, r: 0 }, open, tall)).toBeNull();
    expect(wallMount({ q: 0, r: 0 }, isFloor, low)).toBeNull();
    expect(wallMount({ q: 1, r: -1 }, isFloor, low)).toBeNull();
    const torch = PROP_MODELS["wall-torch"];
    expect(torch?.hung?.standing.flames).toHaveLength(1);
  });
});

describe("looks", () => {
  it("every look the data names has a model", () => {
    const wearable = (model: string) => isHeld(model) || WORN_MODELS.includes(model);
    for (const item of content.items)
      if (item.model) expect(wearable(item.model), `${item.id}: ${item.model}`).toBe(true);
    for (const { id, figure } of content.monsters) {
      expect(BODY_NAMES, id).toContain(figure.body);
      for (const model of figure.gear) expect(wearable(model), `${id}: ${model}`).toBe(true);
    }
    for (const prop of content.props)
      expect(Object.keys({ ...PROP_MODELS, ...RECESS_MODELS })).toContain(prop.model);
    for (const preset of readyBuilds(content))
      if (preset.appearance) expect(HAIR_STYLES, preset.id).toContain(preset.appearance.hair);
  });

  it("the shaped props travel in a file any host knows: glTF, whose lengths are right", () => {
    for (const name of Object.keys(WORN_FILES)) {
      const file = readFileSync(new URL(`../public/props/${name}.glb`, import.meta.url));
      expect(file.toString("latin1", 0, 4)).toBe("glTF");
      expect(file.readUInt32LE(8)).toBe(file.length);
      const text = file.readUInt32LE(12);
      expect(28 + text + file.readUInt32LE(20 + text)).toBe(file.length);
      expect(JSON.parse(file.toString("utf8", 20, 20 + text)).asset.version).toBe("2.0");
    }
  });

  it("a prop whose shapes did not come is known to be empty: a box stands in for it", () => {
    const b = new SceneryBuilder();
    PROP_MODELS["crate-stack"]!.build(b, 0);
    expect(b.empty).toBe(true);
    UNKNOWN_PROP.build(b, 0);
    expect(b.empty).toBe(false);
  });

  it("everything a biome's look names is there", () => {
    const has = (known: object, names: readonly string[]) =>
      expect(names.filter((name) => !(name in known))).toEqual([]);
    for (const { look } of loadContent().biomes) {
      const { wall, wear, tops, litter, foot, floor, middle } = look.dressing;
      has(DRESSING, [...wall, ...wear, ...tops, ...litter, ...foot, ...floor, ...middle]);
      has(DRESSING, [...look.gate.stumps, ...look.gate.sills]);
      has(PROP_MODELS, [look.gate.pier]);
      const { pillars, arch, great, lamp } = look.bays;
      has(DRESSING, [...Object.values(pillars), arch, ...great, lamp]);
      has(RECESS_MODELS, look.corridors);
    }
    // Two pieces of the same name would hide each other.
    const parts = [WALL_DRESSING, WALL_WEAR, WALL_TOPS, LITTER, WALL_FOOT, FLOOR_DRESSING];
    const names = parts.flatMap((models) => Object.keys(models));
    expect(new Set(names).size).toBe(names.length);
  });

  it("somebody new does not fetch the props of dungeons further on", () => {
    const { territory } = content.registration;
    const models = new Map(content.props.map((prop) => [prop.id, prop.model]));
    const files = new Set<string>();
    for (let seed = 1; seed <= 20; seed++) {
      const { map } = generateDungeon(content, territory, createRng(seed));
      const here = map.props.flatMap(({ prop }) => models.get(prop) ?? []);
      for (const url of wornFiles(shapesNamed(here))) files.add(url);
    }
    const size = (urls: Iterable<string>) =>
      [...urls].reduce(
        (sum, url) => sum + statSync(new URL(`../public/${url}`, import.meta.url)).size,
        0,
      );
    const all = Object.keys(WORN_FILES).map((name) => `./props/${name}.glb`);
    // Too much? Move props between the files of wornFiles.json, then `python tools/props/split.py`.
    expect(size(files) / size(all)).toBeLessThan(0.6);
  });

  it("every shaped prop a model asks for is in the file, and small enough", () => {
    const props = new Map(
      Object.entries(WORN_FILES).flatMap(([name, names]) => {
        const { buffer } = Uint8Array.from(
          readFileSync(new URL(`../public/props/${name}.glb`, import.meta.url)),
        );
        const file = inflateSync(packedIn(buffer));
        const held = readWorn(file.buffer.slice(file.byteOffset, file.byteOffset + file.length));
        expect([...held.keys()].sort(), name).toEqual([...names].sort());
        return [...held];
      }),
    );
    const asked = new Set(Array.from({ length: BOOKS }, (_, i) => `book-${i}`));
    const all = { ...PROP_MODELS, ...RECESS_MODELS, ...LANDMARK_MODELS, ...DRESSING };
    for (const model of Object.values(all))
      if (model) for (const name of shapesOf(model)) asked.add(name);
    expect([...props.keys()].sort()).toEqual([...asked].sort());
    // What a lamp hangs above does not reach up to it.
    for (const name of LOW_PROPS) {
      let top = 0;
      const reach = (g: BufferGeometry, how?: { at?: readonly number[]; scale?: unknown }) => {
        g.computeBoundingBox();
        const scale = typeof how?.scale === "number" ? how.scale : 1;
        top = Math.max(top, g.boundingBox!.max.y * scale + (how?.at?.[1] ?? 0));
      };
      const tape = {
        add: (_: string, g: BufferGeometry, __: string, how?: object) => (reach(g, how), tape),
        worn(part: string, how?: object) {
          for (const [, g] of props.get(part) ?? []) reach(g, how);
          return tape;
        },
      } as unknown as SceneryBuilder;
      const model = PROP_MODELS[name];
      expect(model, name).toBeDefined();
      for (let i = 0; i < (model!.variants ?? 1); i++) model!.build(tape, i);
      expect(top, name).toBeLessThan(1.4);
    }
    for (const [name, parts] of props) {
      let triangles = 0;
      for (const [, g] of parts) {
        triangles += g.index!.count / 3;
        g.computeBoundingBox();
        const { min, max } = g.boundingBox!;
        // Only the heaviest thing on a wall is wider than a hex, along the wall.
        const wide = name.startsWith("great-") ? 1.95 : 1.1;
        // A landmark has a hollow of its own (landmarks.ts): no more than that, or the floor before it shows it.
        const landmark = name in LANDMARK_MODELS;
        expect(Math.max(max.x, -min.x), name).toBeLessThan(landmark ? 2.9 : wide);
        expect(max.z, name).toBeLessThan(landmark ? 1.35 : 1.1);
        expect(-min.z, name).toBeLessThan(landmark ? 2 : 1.1);
        // The fight draws its warnings on the floor 0.03 up: a higher stone would hide them.
        if (name.startsWith("inlay-")) expect(max.y * MIDDLE, name).toBeLessThan(0.026);
        // Nothing stands taller than a wall, or than the walls it is made for.
        const wall = {
          "pilaster-high": HIGH_WALL,
          "pilaster-tall": TALL_WALL,
          "crypt-stair": TALL_WALL + 0.5,
          "den-totem": TALL_WALL + 0.5,
        }[name];
        expect(max.y, name).toBeLessThan(wall ?? WALL_HEIGHT);
        // Some are hung on a wall by their middle; everything else stands on the floor.
        expect(min.y, name).toBeGreaterThan(
          name === "lantern-arm" ? -0.3 : name === "trophy" ? -0.6 : -0.1,
        );
      }
      expect(triangles, name).toBeLessThan(80_000);
    }
  });

  it("a character wears its gear in its job's colours, and looks the same every time", () => {
    for (const preset of readyBuilds(content)) {
      const figure = characterFigure(content, preset);
      expect(figure).toEqual(characterFigure(content, preset));
      expect(figure.colors).toEqual(jobColors(content, preset.jobs));
      expect(HAIR_STYLES).toContain(figure.face?.hair);
      const { appearance: _, ...faceless } = preset;
      expect(HAIR_STYLES).toContain(characterFigure(content, faceless).face?.hair);
    }
  });

  it("an elite is bigger than its kin", () => {
    const id = content.monsters[0]!.id;
    // One that is known by something of its own wears its colour.
    const kind = content.elites[0]!;
    const look = eliteLook(content, kind.monsters[0]!, kind.extraSkills)!;
    expect(monsterFigure(content, kind.monsters[0]!, look).colors.main).not.toBe(
      monsterFigure(content, kind.monsters[0]!, true).colors.main,
    );
    expect(monsterFigure(content, id, true).scale).toBeGreaterThan(
      monsterFigure(content, id, false).scale,
    );
  });
});

describe("poses", () => {
  const rest: Motion = {
    time: 1,
    stride: 0,
    pace: 0,
    windup: null,
    gesture: null,
    guard: true,
    down: false,
    asleep: false,
    stunned: false,
    hold: { style: "slash", both: false, shield: false },
  };

  it("every movement of every body is a finite pose", () => {
    const styles = ["slash", "thrust", "heavy", "shoot", "magic", "claw"] as const;
    const kinds = [
      "strike",
      "cast",
      "hit",
      "block",
      "dodge",
      "reach",
      "read",
      "rummage",
      "kick",
      "inspect",
      "drink",
    ] as const;
    for (const pose of [poseHumanoid, poseStooped, poseRat, poseSpider])
      for (const style of styles)
        for (const kind of kinds)
          for (const t of [0, 0.3, 0.7, 1]) {
            const p = pose({ ...rest, gesture: { kind, style, t }, windup: { style, t } });
            for (const turn of Object.values(p.turns))
              for (const angle of turn) expect(Number.isFinite(angle)).toBe(true);
          }
  });

  it("legs of any length run without coming out of their joints", () => {
    for (const legs of [0.15, 0.2, 0.3, FRAME.thigh, 0.6])
      for (const robed of [false, true])
        for (const pose of [poseHumanoid, poseStooped, poseCrouched])
          for (const pace of [0.1, 0.5, 1, 1.5])
            for (let stride = 0; stride < Math.PI * 2; stride += 0.2) {
              const frame = { ...FRAME, thigh: legs, shin: legs };
              const p = pose({ ...rest, pace, stride, robed, frame });
              expect(Number.isFinite(p.lift)).toBe(true);
              for (const turn of Object.values(p.turns))
                for (const angle of turn) expect(Number.isFinite(angle)).toBe(true);
            }
  });

  it("a walk swings the legs in turn, and a fallen figure lies flat", () => {
    const walking = poseHumanoid({ ...rest, guard: false, pace: 1, stride: Math.PI / 2 });
    const left = walking.turns.thighL?.[0] ?? 0;
    const right = walking.turns.thighR?.[0] ?? 0;
    expect(left * right).toBeLessThan(0);
    expect(poseHumanoid({ ...rest, down: true }).tip).toBeCloseTo(Math.PI / 2);
  });
});

describe("what companions do at rest", () => {
  const rest: Motion = {
    time: 1,
    stride: 0,
    pace: 0,
    windup: null,
    gesture: null,
    guard: false,
    down: false,
    asleep: false,
    stunned: false,
    hold: { style: "slash", both: false, shield: false },
  };
  const activities = Object.keys(ACTIVITIES) as Activity[];
  /** A person with longer legs, as the VRoid characters have. */
  const tall = { ...FRAME, hip: 1.12, thigh: 0.43, shin: 0.5, upper: 0.24, fore: 0.28 };

  it("everything companions can do at rest has its movement", () => {
    for (const idle of content.idles) expect(activityOf(idle.action), idle.id).not.toBeNull();
    expect(activityOf("juggle")).toBeNull();
    expect(activityOf(null)).toBeNull();
  });

  it("each is a finite pose at any moment, for short and tall people", () => {
    for (const doing of activities)
      for (const frame of [FRAME, tall])
        for (let since = 0; since < 12; since += 0.37) {
          const p = poseHumanoid({ ...rest, time: since * 1.3, since, doing, frame });
          for (const n of [p.lift, p.forward, ...Object.values(p.turns).flat()])
            expect(Number.isFinite(n), `${doing} at ${since}`).toBe(true);
        }
  });

  it("whoever sits down sits on the ground, however long their legs", () => {
    for (const frame of [FRAME, tall])
      for (const doing of ["sit", "sit-read", "meditate", "brood", "ache"] as const) {
        const { lift } = poseHumanoid({ ...rest, since: 3, doing, frame });
        expect(frame.hip + lift).toBeCloseTo(0.17);
      }
  });

  it.each(activities.filter((a) => ACTIVITIES[a].handsFree))(
    "a torch is laid flat on the ground for %s, and never hangs in the air",
    (doing) => {
      // The shadow under its feet is painted: any pen will do.
      const pen = { createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} };
      vi.stubGlobal("document", { createElement: () => ({ getContext: () => pen }) });
      const ink = { fog: createFogField(createShaft()) };
      const spec = {
        body: "human",
        scale: 1,
        skin: "#caa",
        colors: { main: "#456", trim: "#ccc" },
      };
      const figure = createFigure({ ...spec, gear: ["sword"] }, ink);
      const flame = new Vector3();
      const step = (what: Activity | null, seconds: number, x = 0) => {
        const state = { x, y: 0, angle: 0, guard: false, down: false, doing: what };
        for (let t = 0; t < seconds; t += 1 / 60) {
          figure.update(state, 1 / 60);
          expect(figure.torch(flame), doing).not.toBeNull();
          const torch = figure.root.getObjectByName("torch");
          if (!torch || torch.parent !== figure.root) continue;
          // Out of the hand, or on its way: near the ground, the whole time.
          expect(torch.position.y, `${doing}: height of the torch`).toBeLessThan(0.35);
          expect(torch.position.distanceTo(new Vector3(...LAID)), doing).toBeLessThan(0.35);
        }
      };
      step(null, 1);
      const held = figure.torch(new Vector3())?.y ?? 0;
      expect(held).toBeGreaterThan(1);
      step(doing, 3);
      expect(flame.y, `${doing}: the flame`).toBeLessThan(0.3);
      step(null, 3);
      expect(flame.y, `${doing}: picked up again`).toBeGreaterThan(1);
      // Called away, it has the torch in hand from the first steps on.
      step(doing, 3);
      step(null, 0.2, 60);
      expect(figure.root.getObjectByName("torch")?.parent).not.toBe(figure.root);
      figure.dispose();
    },
  );

  it("a portrait shows nobody's torch, which is back in hand right after it", () => {
    const pen = { createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} };
    vi.stubGlobal("document", { createElement: () => ({ getContext: () => pen }) });
    const ink = { fog: createFogField(createShaft()) };
    const colors = { main: "#456", trim: "#ccc" };
    const figure = createFigure({ body: "human", scale: 1, skin: "#caa", colors, gear: [] }, ink);
    figure.update({ x: 0, y: 0, angle: 0, guard: false, down: false }, 1 / 60);
    const torch = figure.root.getObjectByName("torch");
    expect(torch?.visible).toBe(true);
    const unpose = figure.poseForPortrait();
    expect(torch?.visible).toBe(false);
    unpose();
    expect(torch?.visible).toBe(true);
    figure.dispose();
  });

  it("a portrait has the arms down, which are raised again right after it", () => {
    const pen = { createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} };
    vi.stubGlobal("document", { createElement: () => ({ getContext: () => pen }) });
    const ink = { fog: createFogField(createShaft()) };
    const colors = { main: "#456", trim: "#ccc" };
    const gear = ["greatsword"];
    const figure = createFigure({ body: "human", scale: 1, skin: "#caa", colors, gear }, ink);
    for (let i = 0; i < 30; i++)
      figure.update({ x: 0, y: 0, angle: 0, guard: true, down: false }, 1 / 60);
    const hands = ["handR", "handL"].map((name) => figure.root.getObjectByName(name));
    const heights = () =>
      hands.map((hand) => {
        figure.root.updateMatrixWorld(true);
        return hand?.getWorldPosition(new Vector3()).y ?? NaN;
      });
    const before = heights();
    const unpose = figure.poseForPortrait();
    const face = figure.head()?.at.y ?? NaN;
    for (const hand of heights()) expect(hand).toBeLessThan(face * 0.75);
    unpose();
    expect(heights()).toEqual(before);
    figure.dispose();
  });

  it("a portrait is drawn without fog, which is back right after it", () => {
    const fog = createFogField(createShaft());
    const uniforms: Record<string, { value: unknown }> = {};
    const shader = { uniforms, vertexShader: "", fragmentShader: "" };
    fog.patch(new MeshBasicMaterial()).onBeforeCompile(shader as never, null as never);
    const on = () => uniforms.uFogOn!.value;
    fog.setOn(true);
    let during: unknown;
    fog.without(() => (during = on()));
    expect([during, on()]).toEqual([0, 1]);
    expect(() =>
      fog.without(() => {
        throw new Error("lost");
      }),
    ).toThrow("lost");
    expect(on()).toBe(1);
    fog.setOn(false);
    fog.without(() => {});
    expect(on()).toBe(0);
  });

  it("a portrait has none of the lamplight of the place somebody stands in, which is back right after it", () => {
    const pools = createPools();
    const fog = createFogField(createShaft(), undefined, undefined, undefined, pools);
    pools.uPoolsStrong.value = 0.8;
    let during: unknown;
    fog.without(() => (during = pools.uPoolsStrong.value));
    expect([during, pools.uPoolsStrong.value]).toEqual([0, 0.8]);
  });

  it("no lamplight is painted anywhere until a place brings its picture", () => {
    expect(createPools().uPoolsStrong.value).toBe(0);
  });

  it("what the fallen held lies flat on the floor, however they fell", () => {
    const pen = { createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} };
    vi.stubGlobal("document", { createElement: () => ({ getContext: () => pen }) });
    const ink = { fog: createFogField(createShaft()) };
    const spec = {
      body: "goblin",
      scale: 1.15,
      skin: "#674",
      colors: { main: "#456", trim: "#ccc" },
    };
    const state = { x: 0, y: 0, angle: 0, guard: true, down: false };
    const chance = vi.spyOn(Math, "random");
    for (const [gear, thin] of [
      ["greatsword", new Vector3(0, 1, 0)],
      ["shortbow", new Vector3(1, 0, 0)],
    ] as const)
      for (const how of [0.1, 0.4, 0.6, 0.9]) {
        chance.mockReturnValue(how);
        const figure = createFigure({ ...spec, gear: [gear] }, ink);
        const hands = ["handR", "handL"].map((name) => figure.root.getObjectByName(name)!);
        const empty = hands.map((hand) => hand.children.length);
        for (let t = 0; t < 1; t += 1 / 60) figure.update(state, 1 / 60);
        const held = hands.flatMap((hand, i) => hand.children.slice(empty[i]));
        expect(held, gear).toHaveLength(1);
        const [thing] = held;
        const home = thing!.position.clone();
        for (let t = 0; t < 2; t += 1 / 60) figure.update({ ...state, down: true }, 1 / 60);
        figure.root.updateMatrixWorld(true);
        const up = thin.clone().transformDirection(thing!.matrixWorld);
        expect(Math.abs(up.y), `${gear}, ${how}`).toBeGreaterThan(0.99);
        expect(thing!.getWorldPosition(new Vector3()).y, `${gear}, ${how}`).toBeLessThan(0.1);
        // Back on its feet, it has it in hand as before.
        for (let t = 0; t < 2; t += 1 / 60) figure.update(state, 1 / 60);
        expect(thing!.position.distanceTo(home), `${gear}, ${how}`).toBeLessThan(1e-6);
        figure.dispose();
      }
    chance.mockRestore();
  });

  it("a hand rests on a weapon at the belt, but never covers the light of a wand", () => {
    const pen = { createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} };
    vi.stubGlobal("document", { createElement: () => ({ getContext: () => pen }) });
    const ink = { fog: createFogField(createShaft()) };
    const content = loadContent();
    const thessaly = readyBuilds(content).find((b) => b.id === "thessaly")!;
    const spec = characterFigure(content, thessaly);
    const at = (...gear: string[]) => {
      const figure = createFigure({ ...spec, gear }, ink);
      const state = { x: 0, y: 0, angle: 0, guard: false, free: true, down: false };
      for (let t = 0; t < 2; t += 1 / 60) figure.update(state, 1 / 60);
      figure.root.updateMatrixWorld(true);
      const hand = figure.root.getObjectByName("handL")!.getWorldPosition(new Vector3());
      figure.dispose();
      return hand;
    };
    const bare = at();
    expect(at("mace").distanceTo(bare)).toBeGreaterThan(0.03);
    expect(at("wand").distanceTo(bare)).toBeLessThan(0.01);
  });

  it("a limb reaches the point it is sent to", () => {
    const lengths = [0.4, 0.35] as const;
    const end = [0.15, -0.3, 0.35] as const;
    for (const joint of ["elbow", "knee"] as const) {
      const [upper, lower] = limb([0, 0, 0], end, lengths, [0.4, 0.2, 1], joint);
      const tip = new Vector3(0, -lengths[1], 0)
        .applyEuler(new Euler(...lower))
        .add(new Vector3(0, -lengths[0], 0))
        .applyEuler(new Euler(...upper));
      expect(tip.distanceTo(new Vector3(...end))).toBeLessThan(1e-6);
      // Knees bend one way, elbows the other.
      expect(Math.sign(lower[0])).toBe(joint === "knee" ? 1 : -1);
    }
  });

  it("the beasts' files have every bone their movements turn", () => {
    const bite = { ...rest, windup: { style: "claw", t: 0.5 } } as const;
    for (const [name, pose] of [
      ["giant-rat", poseRat],
      ["cave-spider", poseSpider],
    ] as const) {
      const json = jsonOf(character(name));
      const bones = json.nodes.map((n: { name: string }) => n.name);
      for (const m of [rest, bite, { ...rest, down: true }])
        expect(bones, name).toEqual(expect.arrayContaining(Object.keys(pose(m).turns)));
    }
  });

  it("a rat that is hit bends away from the blow, and shows its own blow all the same", () => {
    const hit = (left: number, more = {}) =>
      poseRat({
        ...rest,
        blow: { ahead: 0, left, hard: 1 },
        gesture: { kind: "hit", style: "claw", t: 0.3 },
        ...more,
      });
    expect(hit(1).turns.body![1]).toBeLessThan(-0.2);
    expect(hit(-1).turns.body![1]).toBeGreaterThan(0.2);
    expect(hit(1).aside).toBeLessThan(0);
    const windup = { style: "claw", t: 1 } as const;
    const warned = poseRat({ ...rest, windup }).turns;
    expect(hit(1, { windup }).turns.body).toEqual(warned.body);
    expect(hit(1, { windup }).turns.jaw).toEqual(warned.jaw);
  });

  it("a rat's legs give way before it rolls over, to either side", () => {
    const at = (t: number, side: 1 | -1) =>
      poseRat({ ...rest, down: true, fall: { how: "side", side, t } }).turns.body![2];
    for (const side of [1, -1] as const) {
      expect(Math.abs(at(0.05, side))).toBeLessThan(0.3);
      expect(at(2, side)).toBeCloseTo(1.45 * side);
    }
  });

  it("a spider that is hit drops low, and one that dies curls its legs in after it has turned over", () => {
    const gesture = { kind: "hit", style: "claw", t: 0.3 } as const;
    const blow = { ahead: 1, left: 0, hard: 1 };
    expect(poseSpider({ ...rest, gesture, blow }).lift).toBeLessThan(poseSpider(rest).lift - 0.1);
    const at = (t: number) =>
      poseSpider({ ...rest, down: true, fall: { how: "back", side: 1, t } });
    expect(at(0.05).tip).toBe(0);
    expect(at(0.3).tip).toBeCloseTo(Math.PI);
    for (const leg of ["L0", "L3", "R0", "R3"]) {
      const bent = (t: number) => Math.abs(at(t).turns[`knee${leg}`]![2]);
      expect(bent(3)).toBeGreaterThan(bent(0.2) + 0.7);
      expect(at(9).turns[`hip${leg}`]).toEqual(at(5).turns[`hip${leg}`]);
    }
  });

  it("monsters wait with their weapon low, and draw it back all the same", () => {
    const pitch = (p: ReturnType<typeof poseStooped>) =>
      ["hips", "chest", "armR", "foreR", "handR"].reduce(
        (sum, b) => sum - (p.turns[b]?.[0] ?? 0),
        0,
      );
    const hold = { style: "slash", both: false, shield: true } as const;
    expect(pitch(poseHumanoid({ ...rest, guard: true, hold }))).toBeGreaterThan(0.8);
    expect(pitch(poseStooped({ ...rest, guard: true, hold }))).toBeLessThan(0.3);
    const windup = { style: "slash", t: 1 } as const;
    const own = poseHumanoid({ ...rest, guard: true, hold, windup }).turns;
    expect(poseStooped({ ...rest, guard: true, hold, windup }).turns.handR![0]).toBeCloseTo(
      own.handR![0],
      1,
    );
  });

  it("a fallen companion lies flat, whatever it was doing", () => {
    for (const doing of activities)
      expect(poseHumanoid({ ...rest, doing, down: true }).tip).toBeCloseTo(Math.PI / 2);
  });
});

describe("character files", () => {
  it("travel squeezed, and unpack to whole meshes", () => {
    for (const [name, file] of files) {
      const packed = statSync(new URL(`${name}.glb`, folder)).size;
      expect(packed, name).toBeLessThan(file.byteLength / 2);
      const json = jsonOf(file);
      const start = 28 + new DataView(file).getUint32(12, true);
      const viewOf = (a: { bufferView: number }) => json.bufferViews[a.bufferView];
      for (const { primitives } of json.meshes)
        for (const { indices, attributes } of primitives) {
          const points = json.accessors[attributes.POSITION];
          const corners = json.accessors[indices];
          const Kind = corners.componentType === 5125 ? Uint32Array : Uint16Array;
          const at: Iterable<number> = new Kind(
            file,
            start + viewOf(corners).byteOffset,
            corners.count,
          );
          let last = 0;
          for (const i of at) last = Math.max(last, i);
          expect(last, name).toBeLessThan(points.count);
          const xyz = new Float32Array(file, start + viewOf(points).byteOffset, points.count * 3);
          for (const k of [0, 1, 2]) {
            const own = xyz.filter((_, i) => i % 3 === k);
            const [low, high] = [
              own.reduce((a, b) => Math.min(a, b)),
              own.reduce((a, b) => Math.max(a, b)),
            ];
            expect(low, name).toBeCloseTo(points.min[k], 5);
            expect(high, name).toBeCloseTo(points.max[k], 5);
          }
        }
    }
  });
});

describe("characters with a model file", () => {
  const models = readyBuilds(content).flatMap((p) => p.appearance?.model ?? []);
  const read = (model: string) => {
    return {
      bytes: statSync(new URL(`${model}.glb`, folder)).size,
      json: jsonOf(character(model)),
    };
  };

  it("everybody the data names as a person of their own has a small file with all the bones", () => {
    const people = readyBuilds(content).flatMap((p) => p.appearance?.parts?.who ?? []);
    expect(people.length).toBeGreaterThan(0);
    for (const who of people) {
      const { bytes, json } = read(who);
      expect(bytes, who).toBeLessThan(2_000_000);
      for (const image of json.images) expect(image.mimeType, who).toBe("image/webp");
      const bones = json.extensions.VRMC_vrm.humanoid.humanBones;
      for (const bone of MODEL_BONES) expect(bones, `${who}: ${bone}`).toHaveProperty(bone);
    }
  });

  // Nobody who comes with the game has a whole model any more; a build may still name one.
  it("every model named in the data has a file with all the bones the poses turn", () => {
    for (const model of models) {
      const bones = read(model).json.extensions.VRMC_vrm.humanoid.humanBones;
      for (const bone of MODEL_BONES) expect(bones, `${model}: ${bone}`).toHaveProperty(bone);
    }
  });

  it("is packed for the web: a few megabytes, WebP textures only", () => {
    for (const model of models) {
      const { bytes, json } = read(model);
      expect(bytes, model).toBeLessThan(5_000_000);
      for (const image of json.images) expect(image.mimeType).toBe("image/webp");
    }
  });

  it("the figure of a character carries the model its build names, and only then", () => {
    for (const preset of readyBuilds(content))
      expect(characterFigure(content, preset).model).toBe(preset.appearance?.model);
  });

  it("somebody kept with a model that has been drawn anew gets the new one", () => {
    const brakk = readyBuilds(content).find((b) => b.appearance?.parts?.who === "brakk")!;
    const { parts: _, ...look } = brakk.appearance!;
    const kept = characterFigure(content, { ...brakk, appearance: { ...look, model: "brakk" } });
    expect(kept.model).toBeUndefined();
    expect(kept.parts).toMatchObject({ who: "brakk", armor: "leather" });
  });
});

describe("companions busy with props", () => {
  const content = loadContent();

  it("every interest's action has its own gesture", () => {
    for (const interest of content.interests) {
      expect(ACTION_GESTURES[interest.action], interest.id).toBeDefined();
    }
  });
});

describe("speech bubbles", () => {
  const overlaps = (a: { x: number; bottom: number; w: number; h: number }, b: typeof a) =>
    Math.abs(a.x - b.x) * 2 < a.w + b.w && a.bottom > b.bottom - b.h && a.bottom - a.h < b.bottom;

  it("push each other apart so that every one stays readable", () => {
    const rects = [
      { x: 100, bottom: 200, w: 120, h: 30 },
      { x: 120, bottom: 205, w: 140, h: 30 },
      { x: 90, bottom: 198, w: 100, h: 45 },
      { x: 400, bottom: 200, w: 100, h: 30 },
    ];
    const out = separate(rects);
    for (let i = 0; i < out.length; i++)
      for (let j = i + 1; j < out.length; j++) expect(overlaps(out[i]!, out[j]!)).toBe(false);
    // Only moved up, never sideways; the one far away and the lowest keep their place.
    out.forEach((r, i) => {
      expect(r.x).toBe(rects[i]!.x);
      expect(r.bottom).toBeLessThanOrEqual(rects[i]!.bottom);
    });
    expect(out[3]).toEqual(rects[3]);
    expect(out[1]!.bottom).toBe(205);
  });

  it("keep clear of the health bars, which stay where they are", () => {
    const bars = [
      { x: 110, bottom: 195, w: 40, h: 20 },
      { x: 90, bottom: 170, w: 40, h: 8 },
    ];
    const [out] = separate([{ x: 100, bottom: 200, w: 120, h: 30 }], 4, bars);
    for (const bar of bars) expect(overlaps(out!, bar)).toBe(false);
    expect(out!.bottom).toBeLessThan(170);
  });
});

describe("characters made of parts", () => {
  const kit = character("people");
  const made = readyBuilds(content).filter((b) => b.appearance?.parts);
  const [somebody] = made;
  if (!somebody) throw new Error("no preset is made of parts");
  const wearing = (item: string, rarity: string) =>
    characterFigure(content, { ...somebody, equipment: [{ item, rarity, affixes: [] }] }).parts;

  /** The names of all parts a look can be put together from: those of the body's file and those of its clothes. */
  const namesFor = (look: KitLook, body = kit): string[] => {
    const file = clothesFile(look);
    return [...partNames(body), ...(file ? partNames(sets.get(file)!) : [])];
  };
  const allParts = (look: KitLook): string[] => [
    ...kitParts(look),
    ...(clothesFile(look) ? clothesParts(look) : []),
  ];

  it("every armour that can be worn is in its file", () => {
    for (const armor of KIT_ARMOR)
      for (const fine of [false, true]) {
        const look = { ...FIRST_LOOK, armor, fine };
        expect(namesFor(look)).toEqual(expect.arrayContaining(allParts(look)));
      }
  });

  it("the file everybody needs holds no armour, but what a beginner wears", () => {
    const worn = partNames(kit).filter((name) =>
      /^outfit:(strap:)?(cloth|leather|plate)/.test(name),
    );
    expect(worn).toEqual([]);
    expect(partNames(kit)).toContain("outfit:plain");
    expect(clothesFile({ ...FIRST_LOOK, armor: "plain", fine: true })).toBeNull();
  });

  it("whoever is met in the street has a head, ears, hair and a face that blinks of one name", () => {
    const names = partNames(kit);
    for (const face of KIT_CROWD) {
      const parts = kitParts({ ...FIRST_LOOK, face, armor: "town:shirt" });
      expect(parts).toHaveLength(6);
      expect(parts).not.toContain("body");
      expect(names).toEqual(expect.arrayContaining(parts));
    }
  });

  it("the preset characters made of parts name parts that exist", () => {
    for (const build of made) {
      const { parts } = characterFigure(content, build);
      if (!parts) throw new Error(`${build.name} shows no parts`);
      const names = namesFor(parts, character(parts.who || "people"));
      expect(names).toEqual(expect.arrayContaining(allParts(parts)));
    }
  });

  it("a strap goes with what the player carries on the back, and is in the file", () => {
    const look = { ...FIRST_LOOK, eyes: "she-dewy", fine: false };
    for (const armor of ["plain", "cloth", "leather", "plate"] as const) {
      const bare = allParts({ ...look, armor });
      const loaded = allParts({ ...look, armor, strap: true });
      expect(loaded.length, armor).toBe(bare.length + 1);
      expect(namesFor({ ...look, armor })).toEqual(expect.arrayContaining(loaded));
    }
  });

  it("whoever the player made stands ready, and only the women's clothes are taken in", () => {
    const [builds, stances] = [new Set<string>(), new Set<string | undefined>()];
    for (const { id, build, gazes, faces, hair } of content.registration.sexes) {
      const look = {
        ...FIRST_LOOK,
        eyes: gazes[0]!.part,
        face: faces[0]!.part,
        hair: hair[0]!.part,
      };
      const { parts } = characterFigure(content, {
        ...somebody,
        appearance: { ...somebody.appearance!, parts: look },
      });
      expect(parts?.build, id).toBe(build);
      if (parts?.build) builds.add(id);
      stances.add(parts?.stance);
    }
    expect([...builds]).toEqual(["female"]);
    expect([...stances]).toEqual(["ready"]);
  });

  it("whoever signs up at the guild can be put together from files that are there", () => {
    for (const { faces, gazes, hair } of content.registration.sexes)
      for (const [face, eyes, style] of faces.flatMap((f) =>
        gazes.flatMap((g) => hair.map((h) => [f.part, g.part, h.part] as const)),
      )) {
        const files = heroFiles({ ...FIRST_LOOK, face, eyes, hair: style })!;
        const [head, painted, wig] = files.map((name) => partNames(chosen.get(name)!));
        expect(head).toEqual(["body", "ears:round", `face:${face}`, `side:${face}`]);
        expect(painted).toContain(`face:${eyes}`);
        expect(wig).toEqual([`hair:${style}`]);
      }
    const pictures = readdirSync(new URL("pictures/", heroes));
    for (const { faces, gazes, hair } of content.registration.sexes)
      for (const { part } of [...faces, ...gazes, ...hair]) {
        expect(pictures).toContain(`${part}.webp`);
      }
  });

  it("the people of the town are made of parts that exist", () => {
    const names = partNames(kit);
    for (const who of loadCity().folk) {
      const { parts, gear } = folkFigure(who, content.bodies);
      const has = who.who ? partNames(character(who.who)) : names;
      expect(has).toEqual(expect.arrayContaining(kitParts(parts!)));
      expect(gear.filter((model) => !isHeld(model))).toEqual([]);
    }
  });

  it("monsters with a model file name one that is there, and show only what they wear", () => {
    const looks = content.monsters.flatMap((m) => {
      const { parts } = monsterFigure(content, m.id, false);
      return parts && "file" in parts ? [parts] : [];
    });
    expect(looks.length).toBeGreaterThan(0);
    for (const look of looks) {
      const shown = creatureParts(look, partNames(character(look.file)));
      if (look.file === "giant-rat" || look.file === "cave-spider") {
        expect(shown.filter((name) => name.startsWith("face:"))).toHaveLength(2);
        expect(shown).toContain("body");
        continue;
      }
      expect(shown.filter((name) => name.startsWith("outfit:"))).toEqual([`outfit:${look.wears}`]);
      // The dead have eyes without lids; all others blink.
      const face = look.file === "skeletons" ? "face:lidless" : "face:goblin";
      expect(shown).toEqual(expect.arrayContaining(["body", face, `${face}:shut`]));
    }
  });

  it("the variants of a monster are drawn, and fight with the same hands and the same kind of blow", () => {
    const held = (gear: readonly string[]) =>
      gear.flatMap((g) =>
        HELD[g] ? [[HELD[g].hand, HELD[g].style, HELD[g].both, HELD[g].stow]] : [],
      );
    const varied = content.monsters.filter((m) => m.figure.variants);
    expect(varied.length).toBeGreaterThan(0);
    for (const { id, figure } of varied)
      for (let turn = 0; turn <= figure.variants!.length; turn++) {
        const look = monsterFigure(content, id, false, turn);
        expect(look.gear.every((g) => isHeld(g) || WORN_MODELS.includes(g))).toBe(true);
        expect(held(look.gear)).toEqual(held(figure.gear));
        const parts = look.parts!;
        if (!("file" in parts)) throw new Error(`${id} has no file`);
        // A beast may go as its body is; its variants may not, or they would look the same.
        if (turn === 0 && parts.wears === "plain") continue;
        expect(partNames(character(parts.file))).toContain(`outfit:${parts.wears}`);
      }
  });

  it("neighbours of a kind take turns with its looks, the same ones every time", () => {
    const pack = ["a", "b", "a", "a", "b"];
    const turns = packTurns(pack, "4:hall");
    expect(packTurns(pack, "4:hall")).toEqual(turns);
    expect([turns[2]! - turns[0]!, turns[3]! - turns[0]!, turns[4]! - turns[1]!]).toEqual([
      1, 2, 1,
    ]);
    const first = new Set(
      Array.from({ length: 30 }, (_, i) => packTurns(["a"], `${i}:hall`)[0]! % 3),
    );
    expect(first.size).toBe(3);
  });

  it("a character shows the armour it wears: cloth, leather or plate, and plain clothes without any", () => {
    expect(wearing("apprentice-robe", "common")?.armor).toBe("cloth");
    expect(wearing("leather-vest", "common")?.armor).toBe("leather");
    expect(wearing("plate-armor", "common")?.armor).toBe("plate");
    expect(wearing("leather-boots", "common")?.armor).toBe("plain");
  });

  it("rare armour looks finer than common armour", () => {
    expect(wearing("plate-armor", "common")?.fine).toBe(false);
    expect(wearing("plate-armor", "rare")?.fine).toBe(true);
  });

  it("only the parts shown are read from the file", () => {
    const wanted = kitParts(FIRST_LOOK);
    const picked = pickParts(kit, wanted);
    const head = new DataView(picked);
    expect(head.getUint32(8, true)).toBe(picked.byteLength);
    const json = JSON.parse(
      new TextDecoder().decode(new Uint8Array(picked, 20, head.getUint32(12, true))),
    );
    const shown = json.scenes[0].nodes
      .map((i: number) => json.nodes[i])
      .filter((n: { mesh?: number }) => n.mesh !== undefined)
      .map((n: { name: string }) => n.name);
    expect(shown.sort()).toEqual([...wanted].sort());
    const left = json.nodes.filter((n: { mesh?: number }) => n.mesh !== undefined);
    expect(left.length).toBe(wanted.length);
    expect(() => pickParts(kit, ["hair:none"])).toThrow("no such character parts: hair:none");
  });

  it("the same dice give the same stranger", () => {
    expect(chanceLook(createRng(7))).toEqual(chanceLook(createRng(7)));
    expect(chanceLook(createRng(7))).not.toEqual(chanceLook(createRng(8)));
  });
});

describe("how somebody just struck looks", () => {
  const at = (age: number, heavy = false, own = false) =>
    struckLook(age, { color: PALE, heavy, own });

  it("is two short drawings, the first held longer after a heavy blow", () => {
    expect(at(0)).toEqual({ flat: true, edge: 2 });
    expect(at(0.1)).toEqual({ flat: false, edge: 1 });
    expect(at(0.16)).toBeNull();
    expect(at(0.1, true)?.flat).toBe(true);
    expect(at(0.24, true)).toEqual({ flat: false, edge: 1 });
    expect(at(0.25, true)).toBeNull();
  });

  it("is thicker on the player's own character and always lasts a quarter of a second", () => {
    for (const heavy of [false, true]) {
      expect(at(0.24, heavy, true)?.edge).toBe(4);
      expect(at(0.25, heavy, true)).toBeNull();
    }
  });
});

describe("how somebody healed looks", () => {
  it("is a pale edge alone: nothing turns flat", () => {
    const mended = (age: number) =>
      struckLook(age, { color: PALE, heavy: false, own: false, healed: true });
    expect(mended(0)).toEqual({ flat: false, edge: 2 });
    expect(mended(0.3)).toEqual({ flat: false, edge: 1 });
    expect(mended(0.42)).toBeNull();
  });
});
