/**
 * What the world screen's panels say about the run: a member's health,
 * where the leader stands, what the prop next to it offers, why the pack
 * cannot be used now. Pure. The core still accepts or refuses every
 * command; these only pick what the screen offers.
 */
import { indexContent, type Content } from "@dungeonsurge/content";
import {
  hexDistance,
  hexKey,
  hexToWorld,
  idleOf,
  inReach,
  isLooking,
  lookFor,
  memberMaxHp,
  worldToHex,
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

/** A prop next to the leader that can be used: a chest to open, a camp to rest at, something to look at. */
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

/** What lies before the leader counts as so much nearer than what lies behind it (hexes). */
const AHEAD = 0.35;

/**
 * What the leader may look at where it stands, or the fire it may warm its hands at: what it has looked at least
 * often, then the nearest, what it faces first. Null while it is still busy with the last thing.
 */
export function lookOffer(content: Content, state: RunState): PropOffer | null {
  const leader = state.party[0];
  if (!leader || state.fight !== null || state.outcome !== null || isLooking(state)) return null;
  const warming = idleOf(state, 0) !== null ? state.roam[0]?.prop : null;
  const cost = ({ hex }: PlacedProp): number => {
    const at = hexToWorld(hex);
    const [x, y] = [at.x - leader.pos.x, at.y - leader.pos.y];
    const far = Math.hypot(x, y);
    const ahead = far > 0 ? (x * Math.cos(leader.angle) + y * Math.sin(leader.angle)) / far : 0;
    return far - AHEAD * ahead;
  };
  const times = ({ id }: PlacedProp): number => state.looked[id] ?? 0;
  const [best] = state.map.props
    .filter((placed) => {
      const what = lookFor(content, placed);
      return what && inReach(content, state, placed) && !(what === "warm" && placed.id === warming);
    })
    .sort((a, b) => times(a) - times(b) || cost(a) - cost(b) || a.id.localeCompare(b.id));
  return best ? offerToLook(content, best) : null;
}

function offerToLook(content: Content, placed: PlacedProp): PropOffer | null {
  const prop = indexContent(content).props.get(placed.prop);
  const what = lookFor(content, placed);
  if (!prop || !what) return null;
  return {
    prop: placed.id,
    label: what === "warm" ? "Warm your hands" : `Look at the ${prop.name}`,
    title: prop.name,
    command: { type: "lookAt", prop: placed.id },
  };
}

/**
 * What a tap on a prop asks for once the leader stands beside it; null when the ground is meant. A camp's one rest is
 * never taken by a tap, and what one can walk over is looked at once: from then on a tap walks there.
 */
export function tapCommand(
  content: Content,
  state: RunState,
  placed: PlacedProp,
): RunCommand | null {
  const prop = indexContent(content).props.get(placed.prop);
  if (prop?.chest) return placed.used ? null : { type: "useProp", prop: placed.id };
  if (prop && !prop.blocksMove && !prop.warm && state.looked[placed.id]) return null;
  return offerToLook(content, placed)?.command ?? null;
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
