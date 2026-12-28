/**
 * What the world screen's panels say about the run: a member's health,
 * where the leader stands, what the prop next to it offers, why the pack
 * cannot be used now. Pure. The core still accepts or refuses every
 * command; these only pick what the screen offers.
 */
import { indexContent, isGameplay, type Content } from "@dungeonsurge/content";
import {
  hexDistance,
  hexKey,
  memberMaxHp,
  worldToHex,
  type Hex,
  type HexKey,
  type PlacedProp,
  type RunCommand,
  type RunMember,
  type RunState,
  type UnitId,
} from "@dungeonsurge/core";
import { count } from "../text.ts";
import { roomAt, roomName } from "./log.ts";

/** "18 / 30 HP", "Down · 0 / 30 HP". */
export function hpText(content: Content, member: RunMember): string {
  const max = Math.max(1, memberMaxHp(content, member.build));
  return member.downed ? `Down · ${member.hp} / ${max} HP` : `${member.hp} / ${max} HP`;
}

/** "Injured (2 runs): a broken arm". */
export function injuryText(injury: { runs: number; cause: string }): string {
  return `Injured (${count(injury.runs, "run")}): ${injury.cause}`;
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

/** A prop next to the leader that can be used: a chest to open, a camp to rest at. */
export interface PropOffer {
  prop: string;
  label: string;
  title: string;
  command: RunCommand;
}

/** The props next to the leader (or under it) the party can use now, nearest first. */
export function propOffers(content: Content, state: RunState): PropOffer[] {
  const leader = state.party[0];
  if (!leader || state.fight !== null || state.outcome !== null) return [];
  const at = worldToHex(leader.pos);
  const props = indexContent(content).props;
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
      return [];
    });
}

/**
 * What a tap on a prop means: walk up to it and send `command`, or only walk up, for what asks for a second thought (a
 * camp has one rest). Null: the ground is meant, for there is nothing the player may do with it.
 */
export function tapped(
  content: Content,
  placed: PlacedProp,
): { command: RunCommand | null } | null {
  const prop = indexContent(content).props.get(placed.prop);
  if (!prop || !isGameplay(prop) || placed.used) return null;
  return { command: prop.camp ? null : { type: "useProp", prop: placed.id } };
}

/** What stands on that ground so that nobody else can: a tap there walks up to it. */
export function inTheWay(content: Content, state: RunState, ground: Hex): PlacedProp | null {
  const { props } = indexContent(content);
  const at = hexKey(ground);
  return state.map.props.find((p) => hexKey(p.hex) === at && props.get(p.prop)?.blocksMove) ?? null;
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
    Object.entries(fight?.units ?? {}).flatMap(([id, who]) => {
      const pos = fight?.combat.bodies[id]?.pos;
      if ("member" in who || !pos) return [];
      const key = hexKey(worldToHex(pos));
      const down = fight?.combat.units[id]?.downed === true;
      return visible.has(key) || (down && explored.has(key)) ? [] : [id];
    }),
  );
}
