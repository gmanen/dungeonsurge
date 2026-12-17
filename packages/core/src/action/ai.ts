/**
 * The AI in real time: what a unit nobody controls wants to do now
 * (monsters, companions, the leader on autoplay). GDD 6.8, "Action combat".
 *
 * It does not rethink the fight: it asks the turn AI (`rankCommands`, the
 * same judgement as in turns: monster profiles, companion rules (D23), setups
 * only for what the leader's loadout exploits (D28, D30), the leader's focus)
 * what it would do if it were this unit's turn now with a full turn of action
 * points and movement (`ai-plan.ts`), and translates:
 *
 * - `move` to a hex: walk there. The engine asks again on the way and on
 *   arrival, and the turn AI, asked from the new hex, says what to do there.
 * - `attack` or `skill`: do it. The turn AI only offers them from where the
 *   unit stands, so there is nowhere to walk. When the unit does not hold the
 *   action points yet it stands and waits for its bar, unless a cheaper
 *   choice of the turn AI fits in what it holds and the two fit together in
 *   one turn's worth: then it does that first (a cheap setup now, the big
 *   blow when the bar is back), as it could in a turn.
 * - `endTurn`: nothing worth doing now. A companion stays within
 *   `rules.companions.followDistance` of its leader; anybody else holds.
 *
 * On top, what turns never had (`ai-ground.ts`): characters step out of
 * enemies' painted areas or dodge the blow about to land, monsters do not
 * (the player has the edge), nobody walks onto painted ground, and nobody
 * interrupts its own windup.
 *
 * Deterministic (no randomness, no clock: the answer depends on the state
 * alone) and never changes the state.
 */
import type { Content } from "@dungeonsurge/content";
import { actionPointsPerTurn } from "../combat/statuses.ts";
import { enemiesOf, isFree, leaderOf } from "../combat/query.ts";
import type { Command, Unit, UnitId } from "../combat/types.ts";
import { hexDistance, hexesWithin, hexEquals } from "../hex.ts";
import { dangersFor, escapeOrder, offPaintedGround } from "./ai-ground.ts";
import { commandCost, turnPlan } from "./ai-plan.ts";
import { hexToWorld } from "./space.ts";
import type { ActionState, AiOrder } from "./types.ts";

export function aiOrder(content: Content, state: ActionState, unitId: UnitId): AiOrder {
  const unit = state.combat.units[unitId];
  const body = state.bodies[unitId];
  if (!unit || unit.downed || !body || state.combat.winner !== null) return {};
  // Its own windup and its dodge run their course.
  if (body.cast) return {};
  if (body.dodge && state.time < body.dodge.until) return {};

  const dangers = dangersFor(state, unit);
  if (unit.kind !== "monster") {
    const escape = escapeOrder(content, state, unit, dangers);
    if (escape) return escape;
  }
  const order = fromPlan(content, state, unit, turnPlan(content, state, unitId));
  return offPaintedGround(state, unit, dangers, order);
}

/** The turn AI's choices (best first), as an order for now. */
function fromPlan(content: Content, state: ActionState, unit: Unit, plan: Command[]): AiOrder {
  const first = plan[0] ?? { type: "endTurn" };
  if (first.type === "move") return { walkTo: first.to };
  if (first.type === "endTurn") return idle(content, state, unit);

  const held = state.bodies[unit.id]?.ap ?? 0;
  const cost = commandCost(content, unit, first);
  if (cost > held + 1e-9) {
    const perTurn = actionPointsPerTurn(content, unit);
    const filler = plan
      .slice(1)
      .find(
        (c) =>
          (c.type === "attack" || c.type === "skill") &&
          commandCost(content, unit, c) <= held + 1e-9 &&
          commandCost(content, unit, c) + cost <= perTurn,
      );
    if (filler) return actOrder(state, filler);
  }
  return actOrder(state, first);
}

function actOrder(state: ActionState, command: Command): AiOrder {
  if (command.type === "attack") {
    const target = state.bodies[command.target];
    return {
      act: { type: "attack", target: command.target },
      ...(target ? { faceTo: target.pos } : {}),
    };
  }
  if (command.type === "skill") {
    return {
      act: { type: "skill", skill: command.skill, target: command.target },
      faceTo: hexToWorld(command.target),
    };
  }
  return {};
}

/**
 * Nothing worth doing now: a companion keeps near its leader, everybody
 * looks at the nearest enemy.
 */
function idle(content: Content, state: ActionState, unit: Unit): AiOrder {
  const nearest = enemiesOf(state.combat, unit).sort(
    (a, b) =>
      hexDistance(a.position, unit.position) - hexDistance(b.position, unit.position) ||
      (a.id < b.id ? -1 : 1),
  )[0];
  const faceTo = nearest ? state.bodies[nearest.id]?.pos : undefined;
  const order: AiOrder = faceTo ? { faceTo } : {};
  if (unit.role !== "companion") return order;
  const leader = leaderOf(state.combat, unit);
  const keep = content.rules.companions.followDistance;
  if (!leader || leader.id === unit.id || hexDistance(leader.position, unit.position) <= keep) {
    return order;
  }
  const to = hexesWithin(leader.position, keep)
    .filter((h) => !hexEquals(h, leader.position) && isFree(state.combat, h))
    .sort(
      (a, b) =>
        hexDistance(a, unit.position) - hexDistance(b, unit.position) || a.q - b.q || a.r - b.r,
    )[0];
  return to ? { ...order, walkTo: to } : order;
}
