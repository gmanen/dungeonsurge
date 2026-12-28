/**
 * What a click in the game may be meant for: first what it is on, then what
 * is around it, down to "something else". Pure.
 */
import { indexContent, type CharacterBuild, type Content } from "@dungeonsurge/content";
import {
  hexDistance,
  hexKey,
  hexNeighbors,
  type CombatState,
  type Hex,
  type HexKey,
  type RunState,
} from "@dungeonsurge/core";
import { roomAt, roomName } from "../run/log.ts";
import { memberKey, monsterKey } from "../run/keys.ts";
import type { Spot } from "../scene/pick.ts";
import { titleCase } from "../text.ts";
import type { Subject } from "./notes.ts";

export const OTHER: Subject = { kind: "other", id: "", name: "Something else" };

/** What lies and hangs about by itself (scene/dungeon.ts), in words. */
const SCENERY: Readonly<Record<string, string>> = {
  litter: "Litter",
  floor: "Things on the floor",
  web: "Cobweb",
  wall: "Wall decoration",
  wear: "Worn stones in the wall",
  top: "Broken top of the wall",
  fallen: "Fallen blocks",
  jamb: "Side of the doorway",
  sill: "Threshold",
  grate: "Drain",
};

/** Around the place clicked, props this many hexes away may be meant too. */
const NEAR = 1;

/** A character of the party and what it wears. A build of the player's own is no entry of the data. */
function person(content: Content, build: CharacterBuild): Subject[] {
  const { items, companions, builds } = indexContent(content);
  const kind = companions.has(build.id) ? "companions" : builds.has(build.id) ? "presets" : "build";
  return [
    { kind, id: build.id, name: build.name },
    ...build.equipment.map(({ item }) => ({
      kind: "items",
      id: item,
      name: items.get(item)?.name ?? item,
    })),
  ];
}

const monster = (
  content: Content,
  id: string,
  elite: string | undefined,
  which: string,
): Subject => ({
  kind: "monsters",
  id,
  name: elite ?? indexContent(content).monsters.get(id)?.name ?? id,
  which,
});

/** The props at the place clicked and near it, nearest first; and what is no prop there. */
function things(
  content: Content,
  props: ReadonlyArray<{ id?: string; prop: string; hex: Hex }>,
  { part, hex, key = "", prop }: Spot,
): Subject[] {
  if (!hex) return [];
  const index = indexContent(content);
  const named = (id: string, which?: string): Subject => ({
    kind: "props",
    id,
    name: titleCase(index.props.get(id)?.name ?? id),
    ...(which !== undefined && { which }),
  });
  const near = props
    .map((p) => ({ p, far: hexDistance(p.hex, hex) }))
    .filter(({ far }) => far <= NEAR)
    .sort((a, b) => a.far - b.far);
  const here = part === "thing" && prop ? near.filter(({ far }) => far === 0) : [];
  const around = near.filter((n) => !here.includes(n));
  const hits = here.map(({ p }) => named(p.prop, p.id));
  // Recesses of corridors, and what lies about by itself, are on no map.
  if (part === "thing" && hits.length === 0) {
    const model = key.replace(/(-(\d+|front|used|lit|standing))+$/, "");
    const like = prop && content.props.find((p) => p.model === model);
    hits.push(
      like
        ? named(like.id)
        : { kind: "scenery", id: key, name: SCENERY[model] ?? titleCase(model) },
    );
  }
  if (part === "wall") hits.push({ kind: "wall", id: "", name: "Wall" });
  if (part === "floor") hits.push({ kind: "floor", id: "", name: "Floor" });
  return [...hits, ...around.map(({ p }) => named(p.prop, p.id))];
}

/** Two of the same are one choice, the first. */
const distinct = (list: readonly Subject[]): Subject[] =>
  list.filter((a, i) => list.findIndex((b) => b.kind === a.kind && b.id === a.id) === i);

export function runSubjects(
  content: Content,
  state: RunState,
  explored: ReadonlySet<HexKey>,
  spot: Spot,
): Subject[] {
  const member = state.party.find((_, i) => memberKey(i) === spot.figure);
  const found = member ? person(content, member.build) : [];
  for (const group of state.groups.filter((g) => g.state !== "hidden"))
    group.monsters.forEach((m, i) => {
      if (monsterKey(group.id, i) === spot.figure)
        found.push(monster(content, m.monster, m.elite?.name, spot.figure));
    });
  const { hex } = spot;
  // What the party has not seen stays a secret.
  if (hex && [hex, ...hexNeighbors(hex)].some((h) => explored.has(hexKey(h)))) {
    found.push(...things(content, state.map.props, spot));
    const id = roomNear(state, hex);
    const room = id === null ? undefined : state.map.rooms[id];
    found.push(
      room
        ? {
            kind: "rooms",
            id: room.template,
            name: `Room: ${roomName(content, state, room.id)}`,
            which: room.id,
          }
        : { kind: "corridor", id: "", name: "Corridor" },
    );
  }
  return [...distinct(found), OTHER];
}

/** The room of a hex; of a wall, the room beside it. */
export function roomNear(state: RunState, hex: Hex): string | null {
  for (const h of [hex, ...hexNeighbors(hex)]) {
    const room = roomAt(state, h);
    if (room !== null) return room;
    if (state.map.floor.includes(hexKey(h))) return null;
  }
  return null;
}

export function fightSubjects(
  content: Content,
  state: CombatState,
  party: readonly CharacterBuild[],
  props: ReadonlyArray<{ prop: string; hex: Hex }>,
  encounter: string,
  spot: Spot,
): Subject[] {
  const { encounters } = indexContent(content);
  const unit = Object.values(state.units).find((u) => `unit:${u.id}` === spot.figure);
  const build = unit?.kind === "character" && party.find((b) => b.id === unit.sourceId);
  const found = build
    ? person(content, build)
    : unit
      ? [monster(content, unit.sourceId, unit.name, unit.id)]
      : [];
  found.push(...things(content, props, spot));
  const place = encounters.get(encounter);
  if (place)
    found.push(
      { kind: "arenas", id: place.arena, name: `Place: ${titleCase(place.arena)}` },
      { kind: "encounters", id: encounter, name: `Fight: ${place.name}` },
    );
  return [...distinct(found), OTHER];
}
