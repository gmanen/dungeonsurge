/**
 * Combat events as sentences for the log. Pure, and tolerant: an event type
 * this client has never seen still gets a readable line.
 */
import type { CombatEvent, Hex } from "@dungeonsurge/core";
import {
  actionPoints,
  andList,
  count,
  formatNumber,
  humanize,
  possessive,
  titleCase,
} from "./text.ts";

export type Tone =
  | "system"
  | "minor"
  | "action"
  | "harm"
  | "heal"
  | "status"
  | "payoff"
  /** A character speaking: a callout (`callouts.ts`). */
  | "speech";

export interface LogLine {
  text: string;
  tone: Tone;
}

/** How to name things in a sentence. Built from the data and the fight (see `names.ts`). */
export interface Names {
  unit(id: string): string;
  skill(id: string): string;
  status(id: string): string;
  terrain(id: string): string;
  resource(id: string): string;
  /** Name of the standing unit on a hex, if any. */
  unitAt(hex: Hex): string | undefined;
  /** True when the id is a unit in this fight. */
  isUnit(id: string): boolean;
  /** The unit's mana as shown before the event, when known: lets the log say "spends 5". */
  mana?(id: string): number | undefined;
  /** The action points of the unit whose turn it is, as shown before the event (D29). */
  actionPoints?(id: string): number | undefined;
  /** True when the unit, as shown before the event, bears a status with this flag ("stun"...). */
  hasFlag?(id: string, flag: string): boolean;
  /** What the unit is to the player: their own character ("leader"), a companion or an enemy. */
  part?(id: string): "leader" | "companion" | "enemy" | undefined;
  /**
   * Why a unit uses a skill on a hex: the skill's trigger from the data, in
   * the words of this fight ("it is Weak"). Undefined for a skill without one.
   */
  reason?(unit: string, skill: string, target: Hex): string | undefined;
  /** What the fight shows about an attack's target, for a companion: "Brakk's target". */
  attackNote?(unit: string, target: string): string | undefined;
  /** The rule a reaction skill follows in the data: "block", "guard", "intercept"... */
  reaction?(skill: string): string | undefined;
  /** The player's own character, when it is down: its fall is what loses a fight (D25). */
  fallenLeader?(): string | undefined;
}

/** Any event: the ones in the contract today, or one added later. */
export type AnyEvent = CombatEvent | { type: string; [key: string]: unknown };

const where = (h: Hex): string => `(${h.q}, ${h.r})`;

/**
 * The sentence for one event, or null for an event that deliberately gets
 * none: what it says is already on screen (the action points an attack or a
 * skill costs, D29). `earlier` are the events of the same command that came
 * before it: they tell a cost from a refund.
 */
export function describeEvent(
  input: AnyEvent,
  names: Names,
  earlier: readonly AnyEvent[] = [],
): LogLine | null {
  const event = input as CombatEvent;
  switch (event.type) {
    case "roundStarted":
      return { tone: "system", text: `Round ${event.round} begins.` };
    case "turnStarted": {
      // A stunned unit's turn starts and ends by itself.
      if (names.hasFlag?.(event.unit, "stun")) {
        return { tone: "status", text: `${names.unit(event.unit)} is stunned and loses the turn.` };
      }
      // Companions play themselves: say so, or their moves look like the player's.
      const companion = names.part?.(event.unit) === "companion" ? " (companion)" : "";
      return { tone: "minor", text: `${names.unit(event.unit)}'s turn${companion}.` };
    }
    case "turnEnded":
      // Stunned in the middle of its own turn (charged ground): the turn is cut short.
      return names.hasFlag?.(event.unit, "stun")
        ? { tone: "status", text: `${names.unit(event.unit)} is stunned: the turn ends.` }
        : { tone: "minor", text: `${names.unit(event.unit)} ends the turn.` };
    case "moved": {
      const steps = Math.max(0, event.path.length - 1);
      return {
        tone: "action",
        text: `${names.unit(event.unit)} moves ${count(steps, "hex", "hexes")}.`,
      };
    }
    case "attacked": {
      const outcome = !event.hit ? "miss" : event.crit ? "critical hit!" : "hit";
      const note = names.attackNote?.(event.unit, event.target);
      return {
        tone: "action",
        text: `${names.unit(event.unit)} attacks ${names.unit(event.target)}${note ? ` (${note})` : ""}: ${outcome}`,
      };
    }
    case "skillUsed": {
      const user = names.unit(event.unit);
      const target = names.unitAt(event.target);
      const on =
        target === undefined
          ? ` at ${where(event.target)}`
          : target === user
            ? ""
            : ` on ${target}`;
      // A rule with a trigger (D23): the log says what set it off.
      const reason = names.reason?.(event.unit, event.skill, event.target);
      const why = reason ? `: ${reason}` : "";
      return { tone: "action", text: `${user} uses ${names.skill(event.skill)}${on}${why}.` };
    }
    case "damaged": {
      const from =
        event.source !== undefined && event.source !== event.unit
          ? ` from ${names.unit(event.source)}`
          : "";
      return {
        tone: "harm",
        text: `${names.unit(event.unit)} takes ${formatNumber(event.amount)} ${event.kind} damage${from} (${formatNumber(event.hpAfter)} HP left).`,
      };
    }
    case "healed": {
      const amount = formatNumber(event.amount);
      const hp = `(${formatNumber(event.hpAfter)} HP)`;
      const text =
        event.source !== undefined && event.source !== event.unit
          ? `${names.unit(event.source)} heals ${names.unit(event.unit)} for ${amount} ${hp}.`
          : `${names.unit(event.unit)} recovers ${amount} HP ${hp}.`;
      return { tone: "heal", text };
    }
    case "manaChanged": {
      const who = names.unit(event.unit);
      const before = names.mana?.(event.unit);
      const now = formatNumber(event.mana);
      const text =
        before === undefined || before === event.mana
          ? `${who} has ${now} mana.`
          : before > event.mana
            ? `${who} spends ${formatNumber(before - event.mana)} mana (${now} left).`
            : `${who} regains ${formatNumber(event.mana - before)} mana (${now}).`;
      return { tone: "minor", text };
    }
    case "actionPointsChanged": {
      const before = names.actionPoints?.(event.unit);
      if (before === undefined || before === event.actionPoints) return null;
      const who = names.unit(event.unit);
      const left = `(${formatNumber(event.actionPoints)} left)`;
      if (event.actionPoints < before) {
        // The price of an attack or a skill opens its command: the display says it, the log need not.
        // A stun empties the points too, and has a sentence of its own.
        if (earlier.length === 0 || names.hasFlag?.(event.unit, "stun")) return null;
        return {
          tone: "status",
          text: `${who} loses ${actionPoints(before - event.actionPoints)} ${left}.`,
        };
      }
      const gain = actionPoints(event.actionPoints - before);
      // After a payoff of its own (D28) the points are the ones it gives back.
      const refund = earlier.some((e) => e.type === "paidOff" && e.unit === event.unit);
      return refund
        ? { tone: "payoff", text: `${who} gets ${gain} back ${left}.` }
        : { tone: "status", text: `${who} gains ${gain} ${left}.` };
    }
    case "paidOff": {
      const user = names.unit(event.unit);
      const skill = `${possessive(user)} ${names.skill(event.skill)}`;
      const carried = andList(event.statuses.map((id) => names.status(id)));
      return {
        tone: "payoff",
        text:
          event.on === event.unit
            ? `${skill} pays off: ${user} is ${carried}.`
            : `${skill} pays off on ${names.unit(event.on)}: it is ${carried}.`,
      };
    }
    case "statusApplied": {
      const charges = event.charges !== undefined ? ` (${count(event.charges, "charge")})` : "";
      return {
        tone: "status",
        text: `${names.unit(event.unit)} is ${names.status(event.status)} for ${count(event.turns, "turn")}${charges}.`,
      };
    }
    case "statusChargeUsed":
      return {
        tone: "status",
        text:
          event.charges > 0
            ? `${names.unit(event.unit)}'s ${names.status(event.status)} has ${count(event.charges, "charge")} left.`
            : `${names.unit(event.unit)}'s ${names.status(event.status)} is used up.`,
      };
    case "statusExpired":
      return {
        tone: "status",
        text: `${names.unit(event.unit)} is no longer ${names.status(event.status)}.`,
      };
    case "resourceChanged":
      return {
        tone: "status",
        text: `${names.unit(event.unit)}: ${names.resource(event.resource).toLowerCase()} ${formatNumber(event.value)}.`,
      };
    case "terrainChanged":
      return {
        tone: "status",
        text:
          event.terrain === null
            ? `The ground at ${where(event.hex)} returns to normal.`
            : `${names.terrain(event.terrain)} at ${where(event.hex)}.`,
      };
    case "pushed":
      return { tone: "action", text: `${names.unit(event.unit)} is pushed to ${where(event.to)}.` };
    case "reacted": {
      const who = names.unit(event.unit);
      const skill = names.skill(event.skill);
      if (event.protects === undefined || event.protects === event.unit) {
        return { tone: "action", text: `${who} reacts with ${skill}.` };
      }
      // A reaction for somebody else: what it does comes from its rule in the data.
      const whom = names.unit(event.protects);
      const kind = names.reaction?.(event.skill);
      const text =
        kind === "intercept"
          ? `${who} steps in to take the hit for ${whom} (${skill}).`
          : kind === "guard"
            ? `${who} takes part of the hit for ${whom} (${skill}).`
            : `${who} reacts with ${skill} to protect ${whom}.`;
      return { tone: "action", text };
    }
    case "downed":
      return { tone: "harm", text: `${names.unit(event.unit)} is down.` };
    case "combatEnded":
      return { tone: "system", text: endSentence(event.winner, names.fallenLeader?.()) };
    default:
      return { tone: "status", text: describeUnknown(input as Record<string, unknown>, names) };
  }
}

/**
 * How a fight ended, in a sentence. With the player's own character down the
 * fight is lost whoever still stands (D25): `fallenLeader` is its name.
 */
export function endSentence(winner: string, fallenLeader?: string): string {
  if (winner === "players") return "The party wins.";
  if (winner === "draw") return "Nobody is left standing.";
  if (fallenLeader !== undefined) return `${fallenLeader} is down: the fight is lost.`;
  return winner === "monsters" ? "The monsters win." : `Winner: ${winner}.`;
}

/**
 * A line for an event type added after this client was written:
 * "Brakk: shield raised (amount 3)."
 */
function describeUnknown(event: Record<string, unknown>, names: Names): string {
  const what = humanize(String(event.type ?? "something happened"));
  const who = typeof event.unit === "string" && names.isUnit(event.unit) ? event.unit : undefined;
  const details = Object.entries(event)
    .filter(([key]) => key !== "type" && !(key === "unit" && who !== undefined))
    .map(([key, value]) => `${humanize(key)} ${detail(value, names)}`);
  const tail = details.length > 0 ? ` (${details.join(", ")})` : "";
  return who !== undefined ? `${names.unit(who)}: ${what}${tail}.` : `${titleCase(what)}${tail}.`;
}

function detail(value: unknown, names: Names): string {
  if (typeof value === "string") return names.isUnit(value) ? names.unit(value) : value;
  if (typeof value === "number") return formatNumber(value);
  if (isHex(value)) return where(value);
  return JSON.stringify(value);
}

export function isHex(value: unknown): value is Hex {
  if (typeof value !== "object" || value === null) return false;
  const h = value as Record<string, unknown>;
  return typeof h.q === "number" && typeof h.r === "number" && Object.keys(h).length === 2;
}
