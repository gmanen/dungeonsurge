/**
 * Where a single fight takes place: a room furnished as its arena says (arenas.json).
 * Its floor is the arena's. What blocks the way in the rules is a piece of
 * furniture, one of them alight; arches open in the two walls the camera
 * sees; the corners are alcoves. Past the walls it fades into the dark.
 */
import type { Arena, Biome, Encounter } from "@dungeonsurge/content";
import { hexDistance, hexFromKey, hexKey, type Hex, type HexKey } from "@dungeonsurge/core";
import { rockAround, type Place } from "../scene/dungeon.ts";
import type { Stage } from "../scene/stage.ts";

export interface Setting {
  /** All that is drawn as floor: the arena, what blocks it, the alcoves and the recesses. */
  floor: Set<HexKey>;
  recesses: Set<HexKey>;
  props: Array<{ prop: string; hex: Hex }>;
  look: Pick<Arena, "floor" | "tall">;
}

const CENTRE: Hex = { q: 0, r: 0 };

/** How large it is, and what blocks the way. */
export type Ground = Pick<Encounter, "arenaRadius" | "blocked">;

export function settingOf(encounter: Ground, arena: Arena): Setting {
  const r = encounter.arenaRadius + 1;
  const half = Math.ceil(r / 2);
  const corners: Record<keyof Arena["corners"], Hex> = {
    right: { q: r, r: 0 },
    frontRight: { q: 0, r },
    front: { q: -r, r },
    left: { q: -r, r: 0 },
    backLeft: { q: 0, r: -r },
    back: { q: r, r: -r },
  };
  const arches: Record<keyof Arena["arches"], Hex> = {
    left: { q: half, r: -r },
    right: { q: r, r: -half },
  };
  const alcoves = [...Object.values(corners), ...Object.values(arches)];
  // Nearest to the middle first: there it is darkest.
  const blocked = [...encounter.blocked].sort(
    (a, b) => hexDistance(CENTRE, a) - hexDistance(CENTRE, b),
  );
  const put = <K extends string>(what: Record<K, string>, where: Record<K, Hex>) =>
    (Object.keys(where) as K[]).map((k) => ({ prop: what[k], hex: where[k] }));
  const props = [
    ...put(arena.corners, corners),
    ...put(arena.arches, arches),
    ...blocked.map((hex, i) => ({
      prop: i === 0 ? arena.fire : arena.blocks[(i - 1) % arena.blocks.length]!,
      hex,
    })),
  ];
  const floor = new Set([...alcoves, ...encounter.blocked].map(hexKey));
  for (let q = 1 - r; q < r; q++)
    for (let s = Math.max(1 - r, 1 - r - q); s <= Math.min(r - 1, r - 1 - q); s++)
      floor.add(hexKey({ q, r: s }));
  return {
    floor,
    recesses: new Set(alcoves.map(hexKey)),
    props,
    look: { floor: arena.floor, ...(arena.tall && { tall: true }) },
  };
}

/** How much of the light is left on the walls' far side. */
const PAST = 0.32;

export function buildSetting(
  stage: Stage,
  /** The model of a prop. */
  modelOf: (prop: string) => string,
  encounter: Ground,
  arena: Arena,
  biome: Biome,
): Place {
  const { floor, recesses, props, look } = settingOf(encounter, arena);
  const rock = rockAround(floor);
  const place = stage.buildPlace(floor, rock, {
    biome,
    rooms: [{ hexes: [...floor], ...look }],
    recesses,
  });
  place.setProps(props.map(({ prop, hex }) => ({ model: modelOf(prop), hex })));
  const edge = encounter.arenaRadius + 4;
  stage.fog.setBounds(-edge, -edge, edge, edge);
  for (const key of floor) stage.fog.set(hexFromKey(key), 1, 1);
  for (const key of rock) stage.fog.set(hexFromKey(key), PAST, 1);
  stage.fog.setOn(true);
  return place;
}
