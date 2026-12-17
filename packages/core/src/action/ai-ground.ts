/**
 * What the turn AI cannot know: blows being wound up, painted on the ground
 * (`Body.cast`). Used by `ai.ts`.
 *
 * - Characters the AI plays (companions, the leader on autoplay) step out of
 *   an enemy's painted area, to the nearest free hex outside every one; when
 *   the blow is about to land and walking out would come too late, they dodge
 *   if their dodge is ready. A blow aimed at them follows them, so for that
 *   one "outside" also means out of the caster's reach.
 * - Monsters do not: the player has the edge.
 * - Nobody walks onto a hex an enemy has painted.
 */
import { indexContent, type Content } from "@dungeonsurge/content";
import { isFree, leaderOf } from "../combat/query.ts";
import type { Unit, UnitId } from "../combat/types.ts";
import { hexDistance, hexEquals, hexesWithin, hexKey, type Hex } from "../hex.ts";
import { distance, hexToWorld } from "./space.ts";
import type { ActionState, AiOrder, Cast, Vec } from "./types.ts";
import { walkSpeed } from "./view.ts";

/** How far (in hexes) a unit looks for a hex to step out to. */
const ESCAPE_RADIUS = 3;

/** An enemy's blow being wound up. */
export interface Danger {
  caster: Unit;
  cast: Cast;
  /** Hex keys of its painted area. */
  area: Set<string>;
}

/** The blows enemies of `unit` are winding up, soonest first. */
export function dangersFor(state: ActionState, unit: Unit): Danger[] {
  const out: Danger[] = [];
  for (const id of Object.keys(state.bodies).sort()) {
    const caster = state.combat.units[id];
    const cast = state.bodies[id]?.cast;
    if (!caster || caster.downed || caster.team === unit.team || !cast) continue;
    out.push({ caster, cast, area: new Set(cast.area.map(hexKey)) });
  }
  return out.sort((a, b) => a.cast.resolvesAt - b.cast.resolvesAt);
}

/** How far a blow reaches from its caster: the weapon's range, or the skill's. */
function reachOf(content: Content, danger: Danger): number {
  if (danger.cast.kind === "attack") return danger.caster.attack.range;
  const skill = danger.cast.skill ? indexContent(content).skills.get(danger.cast.skill) : undefined;
  return skill?.targeting?.range ?? danger.caster.attack.range;
}

/** Whether the blow would catch `unitId` standing on `h`. */
function catches(content: Content, danger: Danger, unitId: UnitId, h: Hex): boolean {
  if (danger.cast.targetUnit === unitId) {
    // Aimed at it: it follows it while it stays in reach.
    return hexDistance(danger.caster.position, h) <= reachOf(content, danger);
  }
  return danger.area.has(hexKey(h));
}

/** Whether `h` is painted by any of these blows. */
export const painted = (dangers: readonly Danger[], h: Hex): boolean =>
  dangers.some((d) => d.area.has(hexKey(h)));

/**
 * For a character the AI plays standing where an enemy's blow will land: how
 * it gets away (walk out, or dodge when walking is too slow). Null when
 * nothing threatens it, or there is no way out.
 */
export function escapeOrder(
  content: Content,
  state: ActionState,
  unit: Unit,
  dangers: readonly Danger[],
): AiOrder | null {
  const threats = dangers.filter((d) => catches(content, d, unit.id, unit.position));
  if (threats.length === 0) return null;
  const body = state.bodies[unit.id];
  if (!body) return null;
  const { action } = content.rules;
  const soonest = (threats[0] as Danger).cast.resolvesAt - state.time;
  const speed = walkSpeed(content, unit);
  // A dodge needs legs too: a stunned or rooted unit cannot dash.
  const canDodge = speed > 0 && state.time >= body.dodgeReadyAt;

  const leader = leaderOf(state.combat, unit);
  const safe = hexesWithin(unit.position, ESCAPE_RADIUS)
    .filter((h) => isFree(state.combat, h))
    .filter((h) => !painted(dangers, h) && !threats.some((d) => catches(content, d, unit.id, h)))
    .sort(
      (a, b) =>
        hexDistance(unit.position, a) - hexDistance(unit.position, b) ||
        (leader ? hexDistance(leader.position, a) - hexDistance(leader.position, b) : 0) ||
        a.q - b.q ||
        a.r - b.r,
    );
  const to = safe[0];

  // About to land: it lands before the next think or within a dodge's length.
  const aboutToLand = soonest <= action.dodge.seconds + action.aiThinkSeconds;
  const walkTime = to && speed > 0 ? distance(body.pos, hexToWorld(to)) / speed : Infinity;
  if (canDodge && aboutToLand && walkTime > soonest) {
    const away = to
      ? towards(body.pos, hexToWorld(to))
      : towards(hexToWorld((threats[0] as Danger).caster.position), body.pos);
    return {
      act: { type: "dodge", ...(away ? { direction: away } : {}) },
      ...(to ? { walkTo: to } : {}),
    };
  }
  if (to && speed > 0) return { walkTo: to };
  return null;
}

const towards = (from: Vec, to: Vec): Vec | null => {
  const len = Math.hypot(to.x - from.x, to.y - from.y);
  return len < 1e-9 ? null : { x: (to.x - from.x) / len, y: (to.y - from.y) / len };
};

/**
 * The order with its walk kept off painted ground: a `walkTo` an enemy has
 * painted becomes the nearest unpainted free hex to it (the nearer to the
 * walker the better), or no walk at all.
 */
export function offPaintedGround(
  state: ActionState,
  unit: Unit,
  dangers: readonly Danger[],
  order: AiOrder,
): AiOrder {
  const to = order.walkTo;
  if (!to || dangers.length === 0 || !painted(dangers, to)) return order;
  const { walkTo: _painted, ...rest } = order;
  const instead = hexesWithin(to, 2)
    .filter(
      (h) =>
        (hexEquals(h, unit.position) || isFree(state.combat, h)) &&
        !painted(dangers, h) &&
        hexDistance(h, to) > 0,
    )
    .sort(
      (a, b) =>
        hexDistance(a, to) - hexDistance(b, to) ||
        hexDistance(a, unit.position) - hexDistance(b, unit.position) ||
        a.q - b.q ||
        a.r - b.r,
    )[0];
  if (!instead || hexEquals(instead, unit.position)) return rest;
  return { ...rest, walkTo: instead };
}
