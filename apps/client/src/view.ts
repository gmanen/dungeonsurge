/**
 * The fight as it is drawn. While the events of a command play back, the
 * screen shows a `CombatState` that lags behind the real one and catches up
 * one event at a time; when playback ends it is replaced by the real state.
 *
 * `applyEvent` only copies what an event says. It decides nothing: anything
 * an event does not carry is taken from `final`, the real state after the
 * command, from the data (a status's flags, a terrain's move cost: the rules
 * core copies those the same way), or left alone until playback ends.
 */
import { indexContent, type Content } from "@dungeonsurge/content";
import {
  hexDirection,
  hexKey,
  type CombatEvent,
  type CombatState,
  type StatusInstance,
  type TerrainInstance,
  type Unit,
} from "@dungeonsurge/core";
import type { AnyEvent } from "./log.ts";

/** The fight as shown before its opening events play: nobody's turn yet. */
export function openingView(state: CombatState): CombatState {
  return { ...state, round: 0, order: [], turnIndex: -1, turn: null, winner: null };
}

/**
 * The view after one more event has played. Does not modify `view`. With
 * `content`, a status or terrain that is already gone from `final` still gets
 * what the data says about it (hidden, stunned, a move cost).
 */
export function applyEvent(
  view: CombatState,
  input: AnyEvent,
  final: CombatState,
  content?: Content,
): CombatState {
  const event = input as CombatEvent;
  switch (event.type) {
    case "roundStarted":
      return { ...view, round: event.round, order: [...event.order], turnIndex: -1 };
    case "turnStarted": {
      // The points are the event's (D29); movement is not in the events.
      const turn = {
        unit: event.unit,
        movementLeft: final.turn?.unit === event.unit ? final.turn.movementLeft : 0,
        actionPoints: event.actionPoints,
      };
      return { ...view, turn, turnIndex: view.order.indexOf(event.unit) };
    }
    case "actionPointsChanged":
      // A cost paid, a refund, a status gained in one's own turn: the display follows step by step.
      return view.turn?.unit === event.unit
        ? { ...view, turn: { ...view.turn, actionPoints: event.actionPoints } }
        : view;
    case "moved": {
      const to = event.path[event.path.length - 1];
      const before = event.path[event.path.length - 2];
      if (!to) return view;
      return patchUnit(view, final, event.unit, (u) => ({
        position: to,
        facing: before ? hexDirection(before, to) : u.facing,
      }));
    }
    case "attacked": {
      const target = view.units[event.target];
      return patchUnit(withFocus(view, final), final, event.unit, (u) =>
        target ? { facing: hexDirection(u.position, target.position) } : {},
      );
    }
    case "skillUsed":
      return withFocus(view, final);
    case "damaged":
    case "healed":
      return patchUnit(view, final, event.unit, () => ({ hp: event.hpAfter }));
    case "manaChanged":
      return patchUnit(view, final, event.unit, () => ({ mana: event.mana }));
    case "statusApplied":
      return patchUnit(view, final, event.unit, (u) => {
        const known = final.units[event.unit]?.statuses.find((s) => s.status === event.status);
        const flags = content ? indexContent(content).statuses.get(event.status)?.flags : undefined;
        const instance: StatusInstance = known
          ? { ...known }
          : {
              status: event.status,
              turnsLeft: event.turns,
              potency: event.potency,
              ...(flags ? { flags: [...flags] } : {}),
            };
        // The charges are the ones just given, not what is left of them later on.
        if (event.charges !== undefined) instance.charges = event.charges;
        return { statuses: [...u.statuses.filter((s) => s.status !== event.status), instance] };
      });
    case "statusChargeUsed":
      return patchUnit(view, final, event.unit, (u) => ({
        statuses: u.statuses.map((s) =>
          s.status === event.status ? { ...s, charges: event.charges } : s,
        ),
      }));
    case "statusExpired":
      return patchUnit(view, final, event.unit, (u) => ({
        statuses: u.statuses.filter((s) => s.status !== event.status),
      }));
    case "resourceChanged":
      return patchUnit(view, final, event.unit, (u) => ({
        resources: { ...u.resources, [event.resource]: event.value },
      }));
    case "terrainChanged": {
      const key = hexKey(event.hex);
      const terrain = { ...view.arena.terrain };
      if (event.terrain === null) delete terrain[key];
      else {
        const known = final.arena.terrain[key];
        const moveCost = content
          ? indexContent(content).terrains.get(event.terrain)?.moveCost
          : undefined;
        const instance: TerrainInstance =
          known?.terrain === event.terrain
            ? { ...known }
            : {
                terrain: event.terrain,
                turnsLeft: 0,
                potency: 0,
                ...(moveCost !== undefined ? { moveCost } : {}),
              };
        terrain[key] = instance;
      }
      return { ...view, arena: { ...view.arena, terrain } };
    }
    case "pushed":
      return patchUnit(view, final, event.unit, () => ({ position: event.to }));
    case "downed":
      return patchUnit(view, final, event.unit, () => ({ downed: true, hp: 0, statuses: [] }));
    case "combatEnded":
      return { ...view, winner: event.winner, turn: null };
    default:
      return view;
  }
}

/**
 * The scale of the action point display (D29) after one more event: the most
 * points the acting unit has had this turn. A turn starts it at the points
 * the unit gets; a refund or a status that takes the unit above it stretches
 * it. `after` is the view once the event has played.
 */
export function turnPointsAfter(scale: number, input: AnyEvent, after: CombatState): number {
  const left = after.turn?.actionPoints ?? 0;
  return input.type === "turnStarted" ? left : Math.max(scale, left);
}

/**
 * The view when a playback begins. Movement left is not in the events: when
 * the turn stays with the same unit it is shown right away, while the action
 * points wait for their own events.
 */
export function viewAtPlayback(view: CombatState, final: CombatState): CombatState {
  if (!view.turn || !final.turn || view.turn.unit !== final.turn.unit) return view;
  return { ...view, turn: { ...final.turn, actionPoints: view.turn.actionPoints } };
}

/**
 * The leader's focus is not in the events: it is shown as the command left it
 * once the attack or the skill that may have set it plays.
 */
function withFocus(view: CombatState, final: CombatState): CombatState {
  if (view.focus === final.focus) return view;
  const { focus: _old, ...rest } = view;
  return final.focus === undefined ? rest : { ...rest, focus: final.focus };
}

/** Replaces one unit. A unit the view has never seen (a summon, say) is taken from `final`. */
function patchUnit(
  view: CombatState,
  final: CombatState,
  id: string,
  patch: (unit: Unit) => Partial<Unit>,
): CombatState {
  const unit = view.units[id] ?? final.units[id];
  if (!unit) return view;
  return { ...view, units: { ...view.units, [id]: { ...unit, ...patch(unit) } } };
}
