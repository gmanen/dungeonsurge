/**
 * Callouts: what characters say as they set an ally up and as they cash in
 * (D28), shown as log lines and, in action combat, speech bubbles. The lines
 * and who says them come from core (`setupCallout`, `payoffCallout`, reading
 * `statuses.json`); this only decides which events ask for one and how it
 * reads. Pure.
 */
import type { Content } from "@dungeonsurge/content";
import {
  payoffCallout,
  setupCallout,
  type Callout,
  type CombatEvent,
  type CombatState,
  type NameOf,
} from "@dungeonsurge/core";
import type { AnyEvent, LogLine, Names } from "./log.ts";

/**
 * The callout a turn-based event asks for: a setup line as a skill is used,
 * a payoff line as one pays off. `state` is the fight just before the event;
 * `pick` chooses among the lines (the event's place in the fight keeps it
 * the same on every replay).
 */
export function turnCallout(
  content: Content,
  state: CombatState,
  event: AnyEvent,
  pick: number,
  name?: NameOf,
): Callout | null {
  const e = event as CombatEvent;
  if (e.type === "skillUsed")
    return setupCallout(content, state, e.unit, e.skill, e.target, pick, name);
  if (e.type === "paidOff") return payoffCallout(content, state, e, pick, name);
  return null;
}

/** `Dorn: "Armour's down on Grik!"`: a callout as a log line. */
export function calloutLine(callout: Callout, names: Pick<Names, "unit">): LogLine {
  return { tone: "speech", text: `${names.unit(callout.unit)}: “${callout.text}”` };
}
