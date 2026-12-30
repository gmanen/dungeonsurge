/**
 * What the world screen's panels say about the run: a member's health,
 * where the leader stands, what the prop next to it offers, why the pack
 * cannot be used now. Pure. The core still accepts or refuses every
 * command; these only pick what the screen offers.
 */
import { indexContent, isGameplay, type Content } from "@dungeonsurge/content";
import {
  crafterOf,
  dialsOf,
  hexDistance,
  hexKey,
  isSpent,
  memberMaxHp,
  puzzleOf,
  riddle,
  worldToHex,
  type Hex,
  type HexKey,
  type PlacedProp,
  type RunCommand,
  type RunMember,
  type RunState,
  type UnitId,
} from "@dungeonsurge/core";
import type { Page } from "./choice.ts";
import { roomAt, roomName } from "./log.ts";

/** "18 / 30 HP", "Down · 0 / 30 HP". */
export function hpText(content: Content, member: RunMember): string {
  const max = Math.max(1, memberMaxHp(content, member.build));
  return member.downed ? `Down · ${member.hp} / ${max} HP` : `${member.hp} / ${max} HP`;
}

/** Where the leader stands: the room's name, or "A corridor". */
export function whereText(content: Content, state: RunState): string {
  const leader = state.party[0];
  if (!leader) return "";
  const room = roomAt(state, worldToHex(leader.pos));
  return room ? roomName(content, state, room) : "A corridor";
}

/** Whether the leader stands in a room, not in a corridor. */
export function inRoom(state: RunState): boolean {
  const leader = state.party[0];
  return !!leader && roomAt(state, worldToHex(leader.pos)) !== null;
}

/**
 * Why the pack, the gear and the supplies cannot be used now, in a
 * sentence; null when they can (out of combat, the run going on).
 */
export function packLocked(state: RunState): string | null {
  if (state.outcome !== null) return "The run is over.";
  if (state.fight !== null) return "Not during a fight: win it or get away first.";
  return null;
}

/** What a prop is used with: a command for the rules, or first a look at what there is to read and choose. */
export type PropUse = RunCommand | { type: "consider"; prop: string };

/** A prop next to the leader that can be used: a chest to open, a camp to rest at. */
export interface PropOffer {
  prop: string;
  label: string;
  title: string;
  command: PropUse;
}

/** The room the leader stands in can be surveyed with something the party has at hand. Null: it is done, or there is nothing to do it with. */
export interface SurveyOffer {
  command: RunCommand;
  label: string;
  title: string;
}

export function surveyOffer(content: Content, state: RunState): SurveyOffer | null {
  const leader = state.party[0];
  if (!leader || state.fight !== null || state.outcome !== null) return null;
  const room = state.map.rooms[roomAt(state, worldToHex(leader.pos)) ?? ""];
  if (!room || room.surveyed) return null;
  const supply = content.supplies.find(
    (s) => s.use.kind === "survey" && (state.supplies[s.id] ?? 0) > 0,
  );
  if (!supply) return null;
  return {
    command: { type: "useSupply", supply: supply.id },
    label: "Survey this room",
    title: `${supply.name}, ${state.supplies[supply.id]} left. ${supply.description}`,
  };
}

/** Whether somebody in the party can take this trap apart (`trap`: its id). */
function canDisarm(content: Content, state: RunState, trap: string): boolean {
  const craft = indexContent(content).traps.get(trap)?.craft;
  return craft !== undefined && crafterOf(state, craft) >= 0;
}

/** The props next to the leader (or under it) the party can use now, nearest first. */
export function propOffers(content: Content, state: RunState): PropOffer[] {
  const leader = state.party[0];
  if (!leader || state.fight !== null || state.outcome !== null) return [];
  const at = worldToHex(leader.pos);
  const known = indexContent(content);
  const { props } = known;
  const hurt = state.party.some((m) => !m.downed && m.hp < memberMaxHp(content, m.build));
  return state.map.props
    .filter((placed) => !placed.used && hexDistance(placed.hex, at) <= 1)
    .sort((a, b) => hexDistance(a.hex, at) - hexDistance(b.hex, at) || a.id.localeCompare(b.id))
    .flatMap((placed): PropOffer[] => {
      const prop = props.get(placed.prop);
      if (!prop) return [];
      if (prop.chest) {
        return [
          {
            prop: placed.id,
            label: `Open the ${prop.name}`,
            title: prop.description,
            command: { type: "useProp", prop: placed.id },
          },
        ];
      }
      // A camp is good for one rest: not worth a button while nobody needs it.
      if (prop.camp && hurt) {
        return [
          {
            prop: placed.id,
            label: `Rest at the ${prop.name}`,
            title: `${prop.description} A free rest, once: everyone standing gets health back.`,
            command: { type: "useProp", prop: placed.id },
          },
        ];
      }
      const considerIt = {
        prop: placed.id,
        command: { type: "consider", prop: placed.id },
      } as const;
      const useIt = { prop: placed.id, command: { type: "useProp", prop: placed.id } } as const;
      const puzzle = known.puzzles.get(prop.puzzle ?? "");
      if (puzzle && prop.door)
        return [{ ...considerIt, label: prop.door.label, title: prop.description }];
      if (puzzle) {
        if (isSpent(content, state, placed.id)) return [];
        const label = puzzle.rule.label.replaceAll("{piece}", prop.name);
        return [{ ...useIt, label, title: prop.description }];
      }
      if (prop.door) {
        const { craft, label } = prop.door;
        const opens = craft === undefined || crafterOf(state, craft) >= 0;
        // Whoever tries it without the right companion is told who it takes.
        return [
          { ...useIt, label: opens ? label : `Try the ${prop.name}`, title: prop.description },
        ];
      }
      if (prop.trap && placed.goesOffAt === undefined && canDisarm(content, state, prop.trap))
        return [{ ...useIt, label: `Take the ${prop.name} apart`, title: prop.description }];
      if (prop.event)
        return [{ ...considerIt, label: `Look at the ${prop.name}`, title: prop.description }];
      return [];
    });
}

/**
 * What a tap on a prop means: walk up to it and send `command`, or only walk up, for what asks for a second thought (a
 * camp has one rest). Null: the ground is meant, for there is nothing the player may do with it.
 */
export function tapped(
  content: Content,
  state: RunState,
  placed: PlacedProp,
): { command: PropUse | null } | null {
  const prop = indexContent(content).props.get(placed.prop);
  if (!prop || !isGameplay(prop) || placed.used) return null;
  // Without somebody for it, a trap is only ground to keep off.
  if (prop.trap && (placed.goesOffAt !== undefined || !canDisarm(content, state, prop.trap)))
    return null;
  if (prop.puzzle && !prop.door && isSpent(content, state, placed.id)) return null;
  if (prop.event || (prop.puzzle && prop.door))
    return { command: { type: "consider", prop: placed.id } };
  return { command: prop.camp ? null : { type: "useProp", prop: placed.id } };
}

/** What stands on that ground so that nobody else can: a tap there walks up to it. A hidden way is a wall like any other. */
export function inTheWay(content: Content, state: RunState, ground: Hex): PlacedProp | null {
  const { props } = indexContent(content);
  const at = hexKey(ground);
  const blocks = (id: string) => {
    const prop = props.get(id);
    return !!prop?.blocksMove && !prop.hidden;
  };
  return state.map.props.find((p) => hexKey(p.hex) === at && blocks(p.prop)) ?? null;
}

/**
 * The monsters of the fight on a hex out of the party's sight. Its own are
 * always drawn, and the fallen stay wherever the party has been.
 */
export function hiddenUnits(
  state: RunState,
  visible: ReadonlySet<HexKey>,
  explored: ReadonlySet<HexKey>,
): Set<UnitId> {
  const { fight } = state;
  return new Set(
    // Those called during the fight belong to no group of the dungeon's.
    Object.values(fight?.combat.units ?? {}).flatMap(({ id, team, downed: down }) => {
      const pos = fight?.combat.bodies[id]?.pos;
      if (team === "players" || !pos) return [];
      const key = hexKey(worldToHex(pos));
      return visible.has(key) || (down && explored.has(key)) ? [] : [id];
    }),
  );
}

/** The door of a puzzle as the player reads it: what is to be done, and its dials, if it has any. */
export function puzzlePage(content: Content, state: RunState, door: string): Page | null {
  const run = puzzleOf(state, door);
  const puzzle = indexContent(content).puzzles.get(run?.puzzle ?? "");
  if (!run || !puzzle || run.solved) return null;
  const dials = dialsOf(content, state, run);
  if (dials.length === 0) return { name: puzzle.name, text: riddle(content, state, run) };
  return {
    name: puzzle.name,
    text: riddle(content, state, run),
    answers: dials.map(
      ({ which, sign, carved }) =>
        `Turn the ${which} dial: ${sign}${carved === null ? "" : ` (carved: ${carved})`}`,
    ),
  };
}
