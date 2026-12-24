/**
 * Where a single fight takes place: a room furnished after who is met there.
 * Its floor is the arena's. What blocks the way in the rules is a piece of
 * furniture, one of them alight; arches open in the two walls the camera
 * sees; the corners are alcoves. Past the walls it fades into the dark.
 */
import type { Encounter } from "@dungeonsurge/content";
import { hexDistance, hexFromKey, hexKey, type Hex, type HexKey } from "@dungeonsurge/core";
import { rockAround, type FloorKind, type Place, type PropPlacement } from "../scene/dungeon.ts";
import type { Stage } from "../scene/stage.ts";

interface Haunt {
  floor: FloorKind;
  /** Higher walls, for arches of full height. */
  tall?: boolean;
  /** In the wall at the back left, and at the back right. */
  arches: readonly [string, string];
  /** What burns in the middle of the fight, and what else stands in the way. */
  fire: string;
  blocks: readonly string[];
  /** In the corners: right, front right, front, left, back left, back. The party starts at the left. */
  corners: readonly [string, string, string, string, string, string];
}

/** By the monster met first, or by the first part of its id. */
const HAUNTS: Readonly<Record<string, Haunt>> = {
  giant: {
    floor: "cobbles",
    arches: ["rat-hole", "dug-way"],
    fire: "crate-lantern",
    blocks: ["barrel", "crate-stack", "rat-heap", "crate"],
    corners: ["brazier", "urns", "brazier", "brazier", "crate-stack", "wood-pile"],
  },
  goblin: {
    floor: "broken",
    arches: ["watch-recess", "bunk-recess"],
    fire: "bonfire",
    blocks: ["fallen-beams", "crate-stack", "cage", "barrel"],
    corners: ["brazier", "weapon-rack", "brazier", "brazier", "cage", "chief-seat"],
  },
  cave: {
    floor: "broken",
    tall: true,
    arches: ["webbed-arch", "fallen-recess"],
    fire: "lit-cocoon",
    blocks: ["pillar", "web-curtain", "fallen-pillar", "pillar", "cocoons"],
    corners: ["glowcaps", "cocoons", "brazier", "glowcaps", "cocoons", "glowcaps"],
  },
  skeleton: {
    floor: "slabs",
    tall: true,
    arches: ["barred-tomb", "burial-arch"],
    fire: "brazier",
    blocks: ["sarcophagus", "pillar", "urns", "statue", "fallen-pillar"],
    corners: ["brazier", "urns", "brazier", "brazier", "candles", "statue"],
  },
};

export interface Setting {
  /** All that is drawn as floor: the arena, what blocks it, the alcoves and the recesses. */
  floor: Set<HexKey>;
  recesses: Set<HexKey>;
  props: PropPlacement[];
  look: Pick<Haunt, "floor" | "tall">;
}

const CENTRE: Hex = { q: 0, r: 0 };

export function settingOf(encounter: Encounter): Setting {
  const kind = encounter.monsters[0]?.monster.split("-")[0] ?? "";
  const haunt = HAUNTS[kind] ?? HAUNTS["skeleton"]!;
  const r = encounter.arenaRadius + 1;
  const half = Math.ceil(r / 2);
  const corners: readonly Hex[] = [
    { q: r, r: 0 },
    { q: 0, r },
    { q: -r, r },
    { q: -r, r: 0 },
    { q: 0, r: -r },
    { q: r, r: -r },
  ];
  const arches: readonly Hex[] = [
    { q: half, r: -r },
    { q: r, r: -half },
  ];
  // Nearest to the middle first: there it is darkest.
  const blocked = [...encounter.blocked].sort(
    (a, b) => hexDistance(CENTRE, a) - hexDistance(CENTRE, b),
  );
  const props: PropPlacement[] = [
    ...corners.map((hex, i) => ({ model: haunt.corners[i]!, hex })),
    ...arches.map((hex, i) => ({ model: haunt.arches[i]!, hex })),
    ...blocked.map((hex, i) => ({
      model: i === 0 ? haunt.fire : haunt.blocks[(i - 1) % haunt.blocks.length]!,
      hex,
    })),
  ];
  const floor = new Set([...corners, ...arches, ...encounter.blocked].map(hexKey));
  for (let q = 1 - r; q < r; q++)
    for (let s = Math.max(1 - r, 1 - r - q); s <= Math.min(r - 1, r - 1 - q); s++)
      floor.add(hexKey({ q, r: s }));
  return {
    floor,
    recesses: new Set([...corners, ...arches].map(hexKey)),
    props,
    look: { floor: haunt.floor, ...(haunt.tall && { tall: true }) },
  };
}

/** How much of the light is left on the walls' far side. */
const PAST = 0.32;

export function buildSetting(
  stage: Stage,
  encounter: Encounter,
  colors: { floorColor: number; wallColor: number },
): Place {
  const { floor, recesses, props, look } = settingOf(encounter);
  const rock = rockAround(floor);
  const place = stage.buildPlace(floor, rock, {
    ...colors,
    rooms: [{ hexes: [...floor], ...look }],
    recesses,
  });
  place.setProps(props);
  const edge = encounter.arenaRadius + 4;
  stage.fog.setBounds(-edge, -edge, edge, edge);
  for (const key of floor) stage.fog.set(hexFromKey(key), 1, 1);
  for (const key of rock) stage.fog.set(hexFromKey(key), PAST, 1);
  stage.fog.setOn(true);
  return place;
}
