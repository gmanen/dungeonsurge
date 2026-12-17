/**
 * The fixed-step clock of action combat. Real time comes in uneven frames;
 * the engine moves in fixed steps of `rules.action.tickSeconds`. Pure.
 */

/** Most steps run in one frame: after a stall the fight slows down rather than jumping ahead. */
export const MAX_STEPS_PER_FRAME = 5;

export interface Clock {
  /** Real seconds not yet turned into steps. */
  carry: number;
}

/**
 * Adds a frame's real seconds and says how many steps to run now. Never more
 * than `maxSteps`: time beyond that is dropped, not owed.
 */
export function tick(
  clock: Clock,
  seconds: number,
  step: number,
  maxSteps = MAX_STEPS_PER_FRAME,
): number {
  if (!(seconds > 0) || !(step > 0)) return 0;
  const carry = clock.carry + seconds;
  // A hair of slack so that 0.05 + 0.05 + ... does not lose a step to rounding.
  const due = Math.floor(carry / step + 1e-9);
  const steps = Math.min(due, maxSteps);
  clock.carry = steps < due ? 0 : Math.max(0, carry - steps * step);
  return steps;
}

/** How far between the last two steps the frame is drawn (0 to 1), for smooth movement. */
export function blend(clock: Clock, step: number): number {
  return step > 0 ? Math.max(0, Math.min(1, clock.carry / step)) : 1;
}
