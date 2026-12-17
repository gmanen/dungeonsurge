/** How long each event takes on screen, in milliseconds at speed 1. Pure. */
import type { CombatEvent } from "@dungeonsurge/core";
import type { AnyEvent } from "./log.ts";

export interface EventTiming {
  /** How long the event's animation runs. */
  anim: number;
  /** How long to wait before the next event starts; shorter than `anim` when they may overlap. */
  advance: number;
}

/** Walking speed: time per hex of a path. */
export const STEP_MS = 120;
/** Pause before an AI-controlled unit acts for the first time in its turn. */
export const AI_DELAY_MS = 320;
/**
 * Pause before its next command in the same turn (D29: a turn holds several
 * actions). Shorter: the unit is already the one being watched.
 */
export const AI_FOLLOW_MS = 140;
/**
 * Auto stops once the fight is past this round: two sides that cannot hurt
 * each other must not play for ever. Same length as a simulated fight
 * (`simulateFight`'s default `maxRounds`).
 */
export const AUTO_ROUND_CAP = 40;

export const SPEEDS: readonly number[] = [0.5, 1, 2, 4, 8];
export const MIN_SPEED = 0.25;
export const MAX_SPEED = 16;

export function clampSpeed(speed: number): number {
  if (!Number.isFinite(speed) || speed <= 0) return 1;
  return Math.min(MAX_SPEED, Math.max(MIN_SPEED, speed));
}

const FIXED: Record<string, EventTiming> = {
  roundStarted: { anim: 900, advance: 420 },
  turnStarted: { anim: 200, advance: 160 },
  turnEnded: { anim: 0, advance: 40 },
  attacked: { anim: 320, advance: 170 },
  skillUsed: { anim: 520, advance: 300 },
  damaged: { anim: 320, advance: 260 },
  healed: { anim: 320, advance: 260 },
  manaChanged: { anim: 0, advance: 0 },
  // The points tick on the display with whatever spent or returned them: no beat of their own.
  actionPointsChanged: { anim: 260, advance: 0 },
  paidOff: { anim: 460, advance: 240 },
  statusApplied: { anim: 300, advance: 200 },
  statusChargeUsed: { anim: 0, advance: 40 },
  statusExpired: { anim: 200, advance: 80 },
  resourceChanged: { anim: 200, advance: 80 },
  terrainChanged: { anim: 400, advance: 90 },
  pushed: { anim: 220, advance: 220 },
  reacted: { anim: 320, advance: 240 },
  downed: { anim: 500, advance: 380 },
  combatEnded: { anim: 300, advance: 500 },
};

/** Events this client does not know still get a beat, so their floating text can be read. */
const UNKNOWN: EventTiming = { anim: 300, advance: 180 };

export function eventTiming(input: AnyEvent): EventTiming {
  const event = input as CombatEvent;
  if (event.type === "moved") {
    const walk = Math.max(0, event.path.length - 1) * STEP_MS;
    return { anim: walk, advance: walk + 40 };
  }
  return FIXED[input.type] ?? UNKNOWN;
}
