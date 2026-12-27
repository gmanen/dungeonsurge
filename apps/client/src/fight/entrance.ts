/**
 * How a boss comes in: before the fight the view goes to it, it draws back for a blow of its own
 * and lets it go at nobody, its name appears, and the view comes back. The fight stands still
 * meanwhile. Pure: what is on at which moment.
 */

/** Seconds from the start. */
const DRAWS = 0.3;
const DRAWN = 1.15;
const STRIKES = 1.3;
const LEAVES = 2.1;
const OVER = 2.55;
/** The view takes so long to get there. */
const ARRIVES = 0.45;
/** Whoever was tapping when the fight began does not mean to miss it. */
const DEAF = 0.35;

export interface Entrance {
  /** `seconds` later; true in the one moment it lets go. */
  next(seconds: number): boolean;
  /** The player has seen enough: the view goes back. */
  skip(): void;
  /** How far the blow is drawn back, 0 to 1; null before and after. */
  readonly drawn: number | null;
  /** The view: 0 is where it was, 1 on the boss. */
  readonly close: number;
  readonly named: boolean;
  /** The view is on its way back. */
  readonly leaving: boolean;
  readonly over: boolean;
}

const smooth = (t: number): number => {
  const k = Math.max(0, Math.min(1, t));
  return k * k * (3 - 2 * k);
};

export function createEntrance(): Entrance {
  let t = 0;
  /** Skipped before the view was all the way there, it goes back from where it is. */
  let from = 1;
  const close = (): number =>
    t < LEAVES ? smooth(t / ARRIVES) : from * (1 - smooth((t - LEAVES) / (OVER - LEAVES)));
  return {
    next(seconds) {
      const before = t;
      t += seconds;
      return before < STRIKES && t >= STRIKES && t < LEAVES;
    },
    skip() {
      if (t < DEAF || t >= LEAVES) return;
      from = close();
      t = LEAVES;
    },
    get drawn() {
      return t < DRAWS || t >= STRIKES ? null : Math.min(1, (t - DRAWS) / (DRAWN - DRAWS));
    },
    get close() {
      return close();
    },
    get named() {
      return t >= STRIKES && t < LEAVES;
    },
    get leaving() {
      return t >= LEAVES;
    },
    get over() {
      return t >= OVER;
    },
  };
}
