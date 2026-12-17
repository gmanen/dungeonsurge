/**
 * The action engine: real-time fights on the turn engine's rules.
 *
 * STUB, to be replaced by the full engine (see types.ts and GDD 6.8): this
 * version only starts a fight and lets the leader walk, so the client can be
 * built against the contract.
 */
import type { Content } from "@dungeonsurge/content";
import { createCombat } from "../combat/engine.ts";
import { cloneState } from "../combat/context.ts";
import { isFree } from "../combat/query.ts";
import type { CombatSetup } from "../combat/types.ts";
import { hexEquals } from "../hex.ts";
import { hexToWorld, worldToHex } from "./space.ts";
import type { ActionEvent, ActionInput, ActionState, ActionStep, Body } from "./types.ts";

export function createActionFight(content: Content, setup: CombatSetup): ActionStep {
  const { state: combat, events } = createCombat(content, setup);
  combat.turn = null;
  const bodies: Record<string, Body> = {};
  for (const unit of Object.values(combat.units)) {
    bodies[unit.id] = {
      pos: hexToWorld(unit.position),
      angle: 0,
      ap: unit.actionPoints,
      nextTurnIn: content.rules.action.secondsPerTurn,
      cast: null,
      dodge: null,
      dodgeReadyAt: 0,
    };
  }
  return {
    state: { version: 1, time: 0, combat, bodies },
    events: events.filter((e) => e.type !== "turnStarted" && e.type !== "roundStarted"),
  };
}

export function stepAction(content: Content, state: ActionState, input: ActionInput): ActionStep {
  const next = JSON.parse(JSON.stringify(state)) as ActionState;
  const events: ActionEvent[] = [];
  const dt = content.rules.action.tickSeconds;
  if (next.paused) return { state: next, events };
  next.time += dt;
  const leader = Object.values(next.combat.units).find((u) => u.role === "leader" && !u.downed);
  const body = leader ? next.bodies[leader.id] : undefined;
  if (leader && body && input.move && (input.move.x !== 0 || input.move.y !== 0)) {
    const len = Math.hypot(input.move.x, input.move.y);
    const speed = leader.movement * content.rules.action.speed.perMovement;
    const pos = {
      x: body.pos.x + (input.move.x / len) * speed * dt,
      y: body.pos.y + (input.move.y / len) * speed * dt,
    };
    const h = worldToHex(pos);
    if (hexEquals(h, leader.position) || isFree(next.combat, h)) {
      body.pos = pos;
      leader.position = h;
    }
  }
  if (leader && body && input.aim) {
    body.angle = Math.atan2(input.aim.y - body.pos.y, input.aim.x - body.pos.x);
  }
  void cloneState;
  return { state: next, events };
}

/**
 * Plays a whole fight with every unit on the AI, the player's character too
 * (simulations, tests). Stops when someone wins or after `maxSeconds`.
 */
export function runActionFight(
  content: Content,
  setup: CombatSetup,
  options: { maxSeconds?: number } = {},
): { state: ActionState; events: ActionEvent[] } {
  let { state, events } = createActionFight(content, setup);
  const all: ActionEvent[] = [...events];
  const limit = options.maxSeconds ?? 300;
  while (state.combat.winner === null && state.time < limit) {
    ({ state, events } = stepAction(content, state, {}));
    all.push(...events);
  }
  return { state, events: all };
}
