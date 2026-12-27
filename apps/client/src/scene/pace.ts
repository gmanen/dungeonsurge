/**
 * How good a picture a machine can keep up with. Frames that take too long
 * for a while ask for a simpler picture; what is slow says which one. A slow
 * graphics chip is helped by every step down. A slow processor hardly minds
 * how fine the picture is, only how much there is to draw: it goes straight to
 * the first quality without shadows. Whatever is tried must make the frames
 * clearly shorter, or the picture goes back and that is the end of it for
 * places of this kind.
 *
 * What it finds is told on, for the next visit (remembered.ts).
 *
 * It only counts and decides. The stage gets the asked quality ready, and
 * says when it has changed to it.
 */

import type { Floors } from "./remembered.ts";

/** Slower than this many milliseconds a frame is too slow. */
const LAG_MS = 36;
/** For so many milliseconds, those that were faster taken off twice. */
const LAG_FOR = 1600;
/** One long frame is no slow machine: it counts for this much at most. */
const HITCH_MS = 400;
/** One frame so long is no frame: somebody just came back to the page. */
const AWAY_MS = 1500;
/** So many milliseconds and so many frames tell how long a frame takes at the moment. */
const RECENT_MS = 3000;
const RECENT_FRAMES = 14;
/** Where frames crawl, so many must do. */
const CRAWL_FRAMES = 5;
/** The page itself worked for more of a frame than this: the processor is slow, not the chip. */
const PAGE_SHARE = 0.5;
/** A frame so long that two steps down are right at once. */
const CRAWL_MS = 90;
/** Right after a change frames are not like the others. */
const SETTLE_MS = 700;
/** What a change must leave of a frame at most, or it was for nothing. */
const WORTH = 0.9;
/** The coarsest picture is seen to be coarse: it must be worth more. */
const COARSE_WORTH = 0.8;
/** Without frames like those before the change for so long, it is taken as it is. */
const UNLIKE_MS = 8000;
/** Quick enough for so long: the machine keeps up with this one. */
const STEADY_MS = 60_000;
/** Nobody wants another picture while a fight breaks out. */
const OUTBREAK_MS = 5000;

export interface Pace {
  /** The quality to get ready and change to; null: this one is right. */
  readonly wanted: number | null;
  /**
   * A frame: how long after the last one it came, for how long the page itself worked on it, and whether this is a
   * moment in which nobody may lose sight of anything (a fight).
   */
  frame(took: number, worked: number, tense: boolean): void;
  /** A frame that says nothing about the others, as there was more to do in it than to draw it. */
  pass(took: number, tense: boolean): void;
  /** Whether a change would disturb nobody now, or cannot wait. */
  readonly fits: boolean;
  /** It has changed to the wanted one. */
  changed(): void;
  /** Another place. What did not help is tried again only where places are of another `kind`: a town is no dungeon. */
  arrive(kind: string): void;
}

/** What an earlier visit found, and who is to know what this one finds. */
interface Knowing {
  floors: Floors;
  learned(level: number, floors: Floors): void;
}

/** `level`: the quality it begins with, 0 the best. `bare`: the first one without shadows. `last`: the coarsest. */
export function createPace(level: number, bare: number, last: number, knowing?: Knowing): Pace {
  let wanted: number | null = null;
  let lag = 0;
  /** How long this fight has been going on. */
  let fighting = 0;
  let recent: { took: number; worked: number }[] = [];
  /** The change that is on trial: from where, how long a frame was, and what it was like then. */
  let trial: { from: number; took: number; tense: boolean; settle: number; unlike: number } | null =
    null;
  /** Where not to go below, as it did not help: for each kind of place. */
  const floors = new Map<string, number>(Object.entries(knowing?.floors ?? {}));
  const learned = (): void => knowing?.learned(level, Object.fromEntries(floors));
  /** For how long it has kept up. */
  let steady = 0;
  let place = "";

  /** The usual one: a few long frames, as when somebody comes into view, say nothing. */
  function usual(of: "took" | "worked"): number {
    const sorted = recent.map((frame) => frame[of]).sort((a, b) => a - b);
    return sorted[sorted.length >> 1] ?? 0;
  }
  const length = (): number => recent.reduce((sum, { took }) => sum + took, 0);
  const known = (): boolean => recent.length >= RECENT_FRAMES && length() >= RECENT_MS;
  const crawls = (): boolean => recent.length >= CRAWL_FRAMES && usual("took") > CRAWL_MS;

  /** Which quality would help, if any. */
  function simpler(): number | null {
    const page = usual("worked") > usual("took") * PAGE_SHARE;
    const next = page && level < bare ? bare : level + (crawls() ? 2 : 1);
    const to = Math.min(next, floors.get(place) ?? last);
    return to > level ? to : null;
  }

  /** Minds the time. */
  function pass(took: number, tense: boolean): void {
    // A fight is slower than a walk: only like is held against like.
    if (tense !== fighting > 0) recent = [];
    fighting = tense ? fighting + took : 0;
  }

  return {
    pass,
    get wanted() {
      return wanted;
    },
    get fits() {
      return crawls() || (known() && (fighting === 0 || fighting > OUTBREAK_MS));
    },
    frame(took, worked, tense) {
      if (took > AWAY_MS) return;
      pass(took, tense);
      if (trial) {
        if (trial.settle > 0) {
          trial.settle -= took;
          return;
        }
        if (tense !== trial.tense) {
          trial.unlike += took;
          if (trial.unlike > UNLIKE_MS) trial = null;
          return;
        }
      }
      recent.push({ took, worked });
      while (recent.length > RECENT_FRAMES && length() - recent[0]!.took > RECENT_MS)
        recent.shift();
      if (trial) {
        if (!known()) return;
        if (usual("took") > trial.took * (level === last ? COARSE_WORTH : WORTH)) {
          wanted = trial.from;
          floors.set(place, trial.from);
        } else learned();
        trial = null;
        lag = 0;
        return;
      }
      lag = took > LAG_MS ? lag + Math.min(took, HITCH_MS) : Math.max(0, lag - 2 * took);
      steady = lag < LAG_FOR ? steady + took : 0;
      if (steady > STEADY_MS) {
        steady = -Infinity;
        learned();
      }
      if (lag < LAG_FOR || recent.length < CRAWL_FRAMES || wanted !== null) return;
      // A halt on a quick machine: the frames around it are short.
      if (usual("took") <= LAG_MS) return;
      lag = 0;
      wanted = simpler();
    },
    changed() {
      if (wanted === null) return;
      if (wanted > level)
        trial = {
          from: level,
          took: usual("took"),
          tense: fighting > 0,
          settle: SETTLE_MS,
          unlike: 0,
        };
      const better = wanted < level;
      level = wanted;
      wanted = null;
      lag = 0;
      steady = 0;
      if (better) learned();
      recent = [];
    },
    arrive(kind) {
      place = kind;
      wanted = null;
      trial = null;
      lag = 0;
      recent = [];
    },
  };
}
