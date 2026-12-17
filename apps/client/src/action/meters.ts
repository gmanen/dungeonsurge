/** Numbers of the action HUD: cooldowns in seconds, the action point bar, cast progress. Pure. */
import type { Content } from "@dungeonsurge/content";
import type { Cast } from "@dungeonsurge/core";

/**
 * Seconds left on a cooldown. Cooldowns are kept in turns, as in turn-based
 * combat; in real time a turn lasts `rules.action.secondsPerTurn`.
 */
export function cooldownSeconds(content: Content, turns: number | undefined): number {
  if (!turns || turns <= 0) return 0;
  return turns * content.rules.action.secondsPerTurn;
}

/** "2.4 s" under ten seconds, "12 s" above; "" when ready. */
export function secondsText(seconds: number): string {
  if (seconds <= 0) return "";
  if (seconds < 10) return `${(Math.ceil(seconds * 10) / 10).toFixed(1)} s`;
  return `${Math.ceil(seconds)} s`;
}

/** The share of a cooldown still to run (1 just used, 0 ready), for the sweep on a skill button. */
export function cooldownShare(left: number, total: number): number {
  if (left <= 0 || total <= 0) return 0;
  return Math.min(1, left / total);
}

/**
 * The action point bar: one segment per point the unit can hold (`apCap`),
 * each filled from 0 to 1. The segment being refilled is partly filled.
 */
export function apSegments(ap: number, cap: number): number[] {
  const count = Math.max(0, Math.round(cap));
  return Array.from({ length: count }, (_, i) => Math.max(0, Math.min(1, ap - i)));
}

/** How far a blow is wound up, 0 at its start to 1 when it lands. */
export function castProgress(cast: Pick<Cast, "startedAt" | "resolvesAt">, time: number): number {
  const total = cast.resolvesAt - cast.startedAt;
  if (total <= 0) return 1;
  return Math.max(0, Math.min(1, (time - cast.startedAt) / total));
}

/** "1:05" for the fight's clock. */
export function clockText(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

/** "after 1 min 5 s" / "after 42 s": how long a fight in real time lasted. */
export function durationText(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(whole / 60);
  const rest = whole % 60;
  if (minutes === 0) return `${rest} s`;
  return rest === 0 ? `${minutes} min` : `${minutes} min ${rest} s`;
}

/** "1.6 s": the seconds before a blow being wound up goes off (fight seconds). */
export function countdownText(cast: Pick<Cast, "resolvesAt">, time: number): string {
  return secondsText(Math.max(0, cast.resolvesAt - time)) || "0.0 s";
}
