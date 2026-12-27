/**
 * The quality of picture a machine kept up with, kept between visits, so that
 * the next one begins with it behind the cover instead of searching anew in
 * the middle of a fight. There is a way back up, as a bad moment must not
 * leave a good machine with a poor picture: a visit a day later begins one
 * better. If that holds, it is the new one; if not, the next try waits twice
 * as long.
 */
import type { StorageLike } from "../setup/library.ts";

export const QUALITY_KEY = "dungeonsurge.quality.v1";
const DAY = 24 * 60 * 60 * 1000;
/** A machine gets faster now and then (a new browser, no saving of power): it is tried again at least this often. */
const MOST_DAYS = 16;

/** Where a machine should not go below, since that did not help: for each kind of place. */
export type Floors = Readonly<Record<string, number>>;

interface Kept {
  /** 0 is the best. */
  level: number;
  floors: Floors;
  /** When it was found, and after how many days something better is tried. */
  since: number;
  days: number;
}

export interface Remembered {
  /** What this visit begins with. */
  readonly level: number;
  readonly floors: Floors;
  /** This visit has shown what the machine keeps up with. */
  learn(level: number, floors: Floors): void;
}

const isLevel = (x: unknown, last: number): x is number =>
  Number.isInteger(x) && (x as number) >= 0 && (x as number) <= last;

/** What an earlier visit left; null for none, or for anything that is not one (old or damaged data). */
function read(storage: StorageLike | null, last: number): Kept | null {
  try {
    const kept = JSON.parse(storage?.getItem(QUALITY_KEY) ?? "null") as Partial<Kept> | null;
    if (!kept || !isLevel(kept.level, last)) return null;
    const { level, since, days } = kept;
    if (!Number.isFinite(since) || !Number.isFinite(days)) return null;
    const floors = Object.entries(kept.floors ?? {}).filter(([, at]) => isLevel(at, last));
    return {
      level,
      floors: Object.fromEntries(floors),
      since: since!,
      days: Math.min(MOST_DAYS, Math.max(1, days!)),
    };
  } catch {
    return null;
  }
}

/** `last`: the simplest quality there is. */
export function rememberQuality(
  storage: StorageLike | null,
  last: number,
  now: () => number = Date.now,
): Remembered {
  let kept = read(storage, last);
  const poorer = kept !== null && (kept.level > 0 || Object.keys(kept.floors).length > 0);
  // A clock that was set back must not put the next try off for years.
  const due = poorer && Math.abs(now() - kept!.since) >= kept!.days * DAY;
  /** What had been good enough, while this visit tries something better. */
  let before = due ? kept : null;
  const level = Math.max(0, (kept?.level ?? 0) - (due ? 1 : 0));
  const floors = due ? {} : (kept?.floors ?? {});

  return {
    level,
    floors,
    learn(found, where) {
      const same =
        kept !== null &&
        before === null &&
        kept.level === found &&
        JSON.stringify(kept.floors) === JSON.stringify(where);
      if (same) return;
      const failed = before !== null && found >= before.level;
      const days = failed ? Math.min(MOST_DAYS, before!.days * 2) : 1;
      kept = { level: found, floors: { ...where }, since: now(), days };
      // One try is one try, however much more this visit shows.
      if (failed) before = { ...before!, level: found };
      else before = null;
      try {
        storage?.setItem(QUALITY_KEY, JSON.stringify(kept));
      } catch {
        // Full, or not allowed: the next visit searches anew.
      }
    },
  };
}
