/**
 * The action queue of real time with pause (Baldur's Gate, Pillars of
 * Eternity): orders the player gives while paused, or while their character
 * is busy, wait here and go to the engine one at a time, in order, as soon as
 * it can take them. Pure: what "can take" means is read from the state (a
 * blow being wound up, a dodge under way, action points short of the price,
 * a target out of reach), and the engine still has the last word: an order
 * it refuses is dropped, with its sentence.
 */
import { indexContent, type Content } from "@dungeonsurge/content";
import {
  attackCost,
  hasLineOfSight,
  hexDistance,
  hexToWorld,
  unitAt,
  type ActionState,
  type Hex,
  type UnitId,
  type Vec,
} from "@dungeonsurge/core";
import { skillName } from "../describe.ts";
import type { Act } from "./aim.ts";
import { towards } from "./input.ts";

/** The most orders the queue holds. */
export const QUEUE_LIMIT = 3;

/** How close to a walk destination counts as there, in hexes. */
export const ARRIVED = 0.15;

export interface Order {
  id: number;
  act: Act;
  /**
   * A skill aimed at a unit follows that unit while it waits: it is sent at
   * the hex the unit stands on then.
   */
  targetUnit?: UnitId;
  /** It has waited at least a step: a refusal then says it was dropped from the queue. */
  waited?: boolean;
}

/** Plain orders replace the queue while the fight runs; Shift, or a pause, adds them at the end. */
export type OrderMode = "replace" | "append";

/** The queue with `order` given, or why it cannot take it. */
export function addOrder(
  orders: readonly Order[],
  order: Order,
  mode: OrderMode,
): { orders: Order[]; error?: string } {
  if (mode === "replace") return { orders: [order] };
  if (orders.length >= QUEUE_LIMIT) {
    return {
      orders: [...orders],
      error: `The queue already holds ${QUEUE_LIMIT} orders: clear it with Backspace, or wait.`,
    };
  }
  return { orders: [...orders, order] };
}

/** An order from an act: a skill aimed at a unit remembers who. */
export function makeOrder(id: number, state: ActionState, act: Act): Order {
  if (act.type === "skill") {
    const aimed = unitAt(state.combat, act.target);
    if (aimed && !aimed.downed) return { id, act, targetUnit: aimed.id };
  }
  return { id, act };
}

/** "Attack", "Firebolt", "Dodge": an order's name, for the queue and for sentences. */
export function orderName(content: Content, order: Pick<Order, "act">): string {
  switch (order.act.type) {
    case "attack":
      return "Attack";
    case "dodge":
      return "Dodge";
    case "skill":
      return skillName(content, order.act.skill);
  }
}

/** The hex an order lands on now, and the unit it is aimed at; null for a dodge. */
export function orderTarget(state: ActionState, order: Order): { hex: Hex; unit?: UnitId } | null {
  const act = order.act;
  if (act.type === "dodge") return null;
  const aimed = act.type === "attack" ? act.target : order.targetUnit;
  if (aimed !== undefined) {
    const unit = state.combat.units[aimed];
    return unit ? { hex: unit.position, unit: unit.id } : null;
  }
  // An attack on a unit no longer in the fight has nothing to land on.
  return act.type === "skill" ? { hex: act.target } : null;
}

/** What to do with the order at the head of the queue this step. */
export type Readiness =
  /** Send it to the engine now. */
  | { kind: "send"; act: Act }
  /** Keep it: the character is busy, or its action points are still refilling. */
  | { kind: "wait" }
  /** Walk towards `to` (world units): the target is out of reach. */
  | { kind: "approach"; to: Vec; hex: Hex }
  /** It can no longer be done: drop it and say why. */
  | { kind: "drop"; error: string };

const EPS = 1e-9;

export function readiness(
  content: Content,
  state: ActionState,
  leaderId: UnitId,
  order: Order,
  /** How to name a unit in a sentence ("Giant Rat B"); its plain name otherwise. */
  name?: (id: UnitId) => string,
): Readiness {
  const leader = state.combat.units[leaderId];
  const body = state.bodies[leaderId];
  if (!leader || !body || leader.downed) return { kind: "drop", error: "Your character is down." };
  if (body.cast) return { kind: "wait" };
  if (body.dodge && body.dodge.until > state.time + EPS) return { kind: "wait" };

  const act = order.act;
  if (act.type === "dodge") {
    return body.dodgeReadyAt > state.time + EPS ? { kind: "wait" } : { kind: "send", act };
  }

  const target = orderTarget(state, order);
  if (target?.unit !== undefined) {
    const unit = state.combat.units[target.unit];
    if (!unit || unit.downed) {
      const who = unit ? (name?.(unit.id) ?? unit.name) : "The target";
      return { kind: "drop", error: `${who} is already down.` };
    }
  }

  let reach: number;
  let price: number;
  let sent: Act;
  if (act.type === "attack") {
    reach = leader.attack.range;
    price = attackCost(leader);
    sent = act;
  } else {
    const skill = indexContent(content).skills.get(act.skill);
    reach = skill?.targeting?.target === "self" ? Infinity : (skill?.targeting?.range ?? Infinity);
    price = skill?.cost?.ap ?? 0;
    sent = { ...act, target: target?.hex ?? act.target };
  }

  // Out of reach, or in reach but behind a wall: walk on until the shot is clear.
  const blocked =
    target !== null &&
    reach !== Infinity &&
    !hasLineOfSight(state.combat, leader.position, target.hex);
  if (target && (hexDistance(leader.position, target.hex) > reach || blocked)) {
    const to = target.unit
      ? (state.bodies[target.unit]?.pos ?? hexToWorld(target.hex))
      : hexToWorld(target.hex);
    return { kind: "approach", to, hex: target.hex };
  }
  if (body.ap + EPS < price) return { kind: "wait" };
  return { kind: "send", act: sent };
}

/** The walking direction towards a point, or null once within `stop` of it. */
export function steer(from: Vec, to: Vec, stop = ARRIVED): Vec | null {
  if (Math.hypot(to.x - from.x, to.y - from.y) <= stop) return null;
  return towards(from, to);
}

/** "Firebolt was dropped from the queue: Firebolt is ready in 2.4 s." */
export function droppedSentence(content: Content, order: Order, error: string): string {
  const why = /[.!?]$/.test(error.trim()) ? error.trim() : `${error.trim()}.`;
  return order.waited ? `${orderName(content, order)} was dropped from the queue: ${why}` : why;
}
