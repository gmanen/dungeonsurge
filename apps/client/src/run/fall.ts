/**
 * The player's character falls. The fight stops where it is, the view goes a
 * little closer and it grows dark, so that one sees what has happened before the
 * next thing comes: the end of the run, or a newcomer's waking up.
 */

/** Seconds it takes. */
export const FALL = 2;
/** Whoever was still striking when they fell has not asked to go on. */
const UNASKED = 0.6;
/** From when it grows dark, and when it is. */
const DUSK = { from: 0.7, to: 1.75 };
/** How far the view goes to who has fallen, of the way to a close look. */
const NEARER = 0.42;
/** Time goes on at this pace. */
export const FALLING_PACE = 0.6;

const smooth = (t: number): number => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};

export interface Fall {
  /** Seconds since. */
  readonly passed: number;
  readonly over: boolean;
  /** From 0 to 1. */
  readonly dark: number;
  /** How far the view has gone, for `towardsBoss`. */
  readonly close: number;
  /** How far they have come to the middle of the view, from 0 to 1. */
  readonly centred: number;
  pass(seconds: number): void;
  /** The player wants to go on. */
  skip(): void;
}

export function createFall(): Fall {
  let passed = 0;
  return {
    get passed() {
      return passed;
    },
    get over() {
      return passed >= FALL;
    },
    get dark() {
      return smooth((passed - DUSK.from) / (DUSK.to - DUSK.from));
    },
    get close() {
      return NEARER * smooth(passed / 1.2);
    },
    get centred() {
      return smooth(passed / 0.9);
    },
    pass(seconds) {
      passed += seconds;
    },
    skip() {
      if (passed >= UNASKED) passed = FALL;
    },
  };
}
