/**
 * Action combat events as log lines. The turn engine's events read as in
 * turn-based combat (`describeEvent`); what real time adds gets its own
 * sentences, and what only makes sense in turns is left out. Pure.
 */
import type { ActionEvent, Cast } from "@dungeonsurge/core";
import { describeEvent, type AnyEvent, type LogLine, type Names } from "../log.ts";
import { possessive } from "../text.ts";

/** Turn bookkeeping: in real time every unit has its own clock, and saying so would flood the log. */
const SILENT: ReadonlySet<string> = new Set([
  "roundStarted",
  "moved",
  "turnStarted",
  "turnEnded",
  "actionPointsChanged",
  "manaChanged",
  "refused",
]);

/** "Firebolt" or "attack": what a blow is, in a sentence. */
export function castName(cast: Cast, names: Names): string {
  return cast.kind === "skill" && cast.skill ? names.skill(cast.skill) : "attack";
}

/** True when a whiff came from a dodge rather than from stepping out of reach. */
export function isDodge(reason: string): boolean {
  return /dodg/i.test(reason);
}

export function describeActionEvent(
  input: ActionEvent | AnyEvent,
  names: Names,
  earlier: readonly AnyEvent[] = [],
): LogLine | null {
  const event = input as ActionEvent;
  if (SILENT.has(event.type)) return null;
  switch (event.type) {
    case "castStarted": {
      const aimed =
        event.cast.targetUnit !== undefined && names.isUnit(event.cast.targetUnit)
          ? ` at ${names.unit(event.cast.targetUnit)}`
          : "";
      return {
        tone: "minor",
        text: `${names.unit(event.unit)} winds up ${castName(event.cast, names)}${aimed}.`,
      };
    }
    case "whiffed": {
      // The engine's reason is already a whole sentence ("Grik's swing misses: Brakk dodged.").
      const reason = event.reason.trim();
      return {
        tone: "action",
        text:
          reason || `${possessive(names.unit(event.unit))} ${castName(event.cast, names)} misses.`,
      };
    }
    case "castCancelled":
      return {
        tone: "status",
        text: `${possessive(names.unit(event.unit))} ${castName(event.cast, names)} is broken off.`,
      };
    case "dodged":
      return { tone: "minor", text: `${names.unit(event.unit)} dodges.` };
    default:
      return describeEvent(input as AnyEvent, names, earlier);
  }
}

/** "Brakk stepped out of reach." → "brakk..." would lose the name: only lower a leading "The"/"It". */
function lower(sentence: string): string {
  const text = /[.!?]$/.test(sentence) ? sentence : `${sentence}.`;
  return /^(The|It|They|Its|Their) /.test(text) ? text[0]?.toLowerCase() + text.slice(1) : text;
}
