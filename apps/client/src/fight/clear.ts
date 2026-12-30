/**
 * Keeps the party in sight: what lies over the scene (the skills, the party's
 * cards, the stick) must not hide anybody of the party, so the view gives way
 * as far as it takes, and no farther. This comes on top of whatever else moves
 * the camera. Pure maths, but for `createClearing`, which measures the page.
 */
import type { Point } from "../layout.ts";
import { UNIT, viewToWorld, WORLD_HEX, worldToView, type IsoView } from "../scene/iso.ts";

/** A part of the view, in CSS pixels from its top left. */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** A figure with its health bar and the ring at its feet, in world pixels. */
const HALF_WIDTH = WORLD_HEX * 0.6;
const TALL = WORLD_HEX * 2.1;
const BELOW = WORLD_HEX * 0.45;
/** Somebody farther from the leader than this (world pixels) does not count; the nearer, the more. */
const REACH = 14 * UNIT;
/** The player's own figure matters this much more than a companion next to it. */
const LEADER = 3;
/** And so does the enemy they fight: companions who keep their distance must not pull it out of sight. */
const FOE = 3;
/** Any other enemy matters little: more would have the view run after each of them. */
const OTHER = 0.3;
/** On a small screen it is the other way round: one has to see every blow coming, wherever companions stand. */
const SMALL = { leader: 10, companion: 0.3, other: 1.2 };
const LARGE = { leader: LEADER, companion: 1, other: OTHER };
/** The one they fight has more room around and above it: what it swings and lifts is to be seen. */
const FOE_SIZE = { wide: 1.8, tall: 1.3 };
/** What a pixel of moving the view costs against a pixel of somebody hidden: it goes back when it can. */
const MOVING = 0.15;
/** The view gives way by no more than these shares of its width and height. */
export const GIVE_ROOM = { across: 0.2, up: 0.2 };
/** Across, for an enemy: a narrow view has hardly room for two who fight, and the leader may go near its edge. */
export const FOE_ROOM = 0.34;
/** About 1 - e^-k of the way each second, and never faster than this (CSS pixels a second). */
const RATE = 2.5;
const SPEED = 140;
/** While the player takes aim, what is under the pointer should hardly move. */
const AIMING_SPEED = 35;

/** An enemy to keep in sight, and how large it is beside others of its kind. */
export interface Foe {
  at: Point;
  size: number;
}

/** So much larger than the nearest enemy, it is the one to watch, wherever its helpers run. */
const TOWERS = 1.2;

/** The enemy to keep in sight: the nearest, or one within reach that towers over it. */
export function foeToWatch(leader: Point, foes: readonly Foe[]): Foe | null {
  const far = ({ at }: Foe): number => Math.hypot(at.x - leader.x, at.y - leader.y);
  const near = [...foes].sort((a, b) => far(a) - far(b));
  const [first] = near;
  if (!first) return null;
  return near.find((f) => f.size >= first.size * TOWERS && far(f) < REACH) ?? first;
}

const NOWHERE: Point = { x: 0, y: 0 };

/** How far a figure has to go to come out from under a panel; 0 when it is clear of it. */
function hiddenBy(panel: Box, who: Box): number {
  return Math.max(
    0,
    Math.min(
      who.right - panel.left,
      panel.right - who.left,
      who.bottom - panel.top,
      panel.bottom - who.top,
    ),
  );
}

/** How far a figure sticks out of the view. */
const outside = (view: IsoView, who: Box): number =>
  Math.max(0, -who.left, who.right - view.width) + Math.max(0, -who.top, who.bottom - view.height);

/**
 * How far, in CSS pixels, the scene should move on screen so that the leader and those with it
 * stand clear of the panels, and the enemy they fight (`foe`) too; `others` if that costs little.
 * `from` is the last answer: the search starts there, so that the view follows somebody who walks
 * instead of jumping to the other side.
 */
export function giveWay(
  view: IsoView,
  leader: Point,
  companions: readonly Point[],
  panels: readonly Box[],
  from: Point = NOWHERE,
  foe: Foe | null = null,
  others: readonly Point[] = [],
): Point {
  const weights = isSmall(view) ? SMALL : LARGE;
  const inSight = [leader, ...companions, ...(foe ? [foe.at] : []), ...others].map((at, i) => {
    const feet = worldToView(view, at);
    const far = Math.hypot(at.x - leader.x, at.y - leader.y);
    const watched = foe && i === companions.length + 1 ? Math.max(1, foe.size) : 0;
    const other = i > companions.length + (foe ? 1 : 0);
    const matters =
      i === 0 ? weights.leader : watched ? FOE : other ? weights.other : weights.companion;
    return {
      feet,
      wide: HALF_WIDTH * (watched ? FOE_SIZE.wide * watched : 1),
      tall: TALL * (watched ? FOE_SIZE.tall * watched : 1),
      weight: i === 0 ? matters : matters * Math.max(0, 1 - far / REACH),
    };
  });
  const cost = (by: Point): number => {
    let sum = MOVING * Math.hypot(by.x, by.y);
    for (const { feet, wide, tall, weight } of inSight) {
      const [x, y] = [feet.x + by.x, feet.y + by.y];
      const who = {
        left: x - wide * view.zoom,
        right: x + wide * view.zoom,
        top: y - tall * view.zoom,
        bottom: y + BELOW * view.zoom,
      };
      let hidden = outside(view, who);
      for (const panel of panels) hidden += hiddenBy(panel, who);
      sum += weight * hidden;
    }
    return sum;
  };
  const room = {
    x: (foe ? FOE_ROOM : GIVE_ROOM.across) * view.width,
    y: GIVE_ROOM.up * view.height,
  };
  const within = (by: Point): Point => ({
    x: Math.max(-room.x, Math.min(room.x, by.x)),
    y: Math.max(-room.y, Math.min(room.y, by.y)),
  });
  let best = within(from);
  let least = cost(best);
  for (let step = 64; step >= 1; step /= 2) {
    for (let moved = true, tries = 0; moved && tries < 12; tries++) {
      moved = false;
      const at = best;
      for (let turn = 0; turn < 8; turn++) {
        const a = (turn * Math.PI) / 4;
        const next = within({ x: at.x + Math.cos(a) * step, y: at.y + Math.sin(a) * step });
        const price = cost(next);
        if (price < least - 1e-6) [best, least, moved] = [next, price, true];
      }
    }
  }
  return best;
}

/** The way given `seconds` later. */
export function easeGiving(now: Point, target: Point, seconds: number, aiming = false): Point {
  const [dx, dy] = [target.x - now.x, target.y - now.y];
  const far = Math.hypot(dx, dy);
  if (far === 0 || seconds <= 0) return now;
  const step = Math.min(
    far * (1 - Math.exp(-RATE * seconds)),
    (aiming ? AIMING_SPEED : SPEED) * seconds,
  );
  return { x: now.x + (dx / far) * step, y: now.y + (dy / far) * step };
}

/** On a small screen a fight is seen from this much closer, if everybody dangerous stays in sight. */
export const CLOSER = 1.35;
/** A screen whose shorter side (CSS pixels) is larger shows a fight well as it is. */
const SMALL_SCREEN = 600;
export const isSmall = (view: { width: number; height: number }): boolean =>
  Math.min(view.width, view.height) <= SMALL_SCREEN;
/** Free ground around an enemy, in world pixels: a step it may take, and the start of its blow. */
const STEP = WORLD_HEX * 1.1;
/** About 1 - e^-k of the way each second: away in time, closer without haste. */
const CLOSER_RATE = 0.9;
const AWAY_RATE = 3;

/**
 * How much closer than `view` a fight can be seen, from 1 to `CLOSER`: whoever can hurt the
 * leader is still whole in the picture, with room around and clear of the panels, so that every
 * blow is seen coming. `middle` is where the view would look at such a zoom.
 */
export function closerBy(
  view: IsoView,
  middle: (zoom: number) => Point,
  leader: Point,
  foes: readonly Foe[],
  panels: readonly Box[],
): number {
  if (foes.length === 0 || !isSmall(view)) return 1;
  const fits = (zoom: number): boolean => {
    const from = { ...view, ...middle(zoom), zoom };
    return [{ at: leader, size: 1 }, ...foes].every(({ at, size }, i) => {
      const feet = worldToView(from, at);
      const large = Math.max(1, size);
      const room = i === 0 ? 0 : STEP * large;
      const who = {
        left: feet.x - (HALF_WIDTH * large + room) * zoom,
        right: feet.x + (HALF_WIDTH * large + room) * zoom,
        top: feet.y - TALL * large * zoom,
        bottom: feet.y + (BELOW + room / 2) * zoom,
      };
      return outside(from, who) === 0 && panels.every((panel) => hiddenBy(panel, who) === 0);
    });
  };
  for (let by = CLOSER; by > 1.01; by -= 0.05) if (fits(view.zoom * by)) return by;
  return 1;
}

/** How close the view is `seconds` later. */
export const easeCloser = (now: number, target: number, seconds: number): number =>
  now + (target - now) * (1 - Math.exp(-(target > now ? CLOSER_RATE : AWAY_RATE) * seconds));

/** What lies over the scene and never moves away by itself. */
const PANELS =
  ".party-cards, .things-button, .skill-slots, .stick, .boss-bar.is-on, .fight-top, .run-minimap, .run-place, .world-buttons, .town-corner";
/** Measuring the page is slow, and panels hardly change. */
const MEASURE_SECONDS = 0.5;

export interface Clearing {
  /** The panels as they were measured last. */
  readonly panels: readonly Box[];
  /**
   * How far the middle of the view moves over the ground, in world pixels. `party` has the
   * leader first, `foe` is the enemy to keep in sight, `others` the rest of them; without anybody the view goes back to where it was.
   */
  next(
    view: IsoView,
    party: readonly Point[],
    seconds: number,
    aiming: boolean,
    foe?: Foe | null,
    others?: readonly Point[],
  ): Point;
}

/** Where the panels lie now. */
export function panelsOver(screen: Element): Box[] {
  const origin = screen.getBoundingClientRect();
  return [...screen.querySelectorAll(PANELS)]
    .map((el) => el.getBoundingClientRect())
    .filter((r) => r.width > 0 && r.height > 0)
    .map((r) => ({
      left: r.left - origin.left,
      right: r.right - origin.left,
      top: r.top - origin.top,
      bottom: r.bottom - origin.top,
    }));
}

/** The nearest place for a label of this size, from its top left, that no panel covers and that is on screen. */
export function besidePanels(
  at: Point,
  size: { width: number; height: number },
  panels: readonly Box[],
  screen: { width: number; height: number },
  edge: number,
): Point {
  const inside = ({ x, y }: Point): Point => ({
    x: Math.max(edge, Math.min(screen.width - size.width - edge, x)),
    y: Math.max(edge, Math.min(screen.height - size.height - edge, y)),
  });
  const covered = ({ x, y }: Point): boolean =>
    panels.some(
      (p) => x < p.right && x + size.width > p.left && y < p.bottom && y + size.height > p.top,
    );
  const start = inside(at);
  if (!covered(start)) return start;
  // Next to some panel, or in the corner between two.
  const xs = [start.x, ...panels.flatMap((p) => [p.left - size.width - edge, p.right + edge])];
  const ys = [start.y, ...panels.flatMap((p) => [p.top - size.height - edge, p.bottom + edge])];
  const far = (p: Point): number => Math.hypot(p.x - start.x, p.y - start.y);
  const free = xs
    .flatMap((x) => ys.map((y) => inside({ x, y })))
    .filter((p) => !covered(p))
    .sort((a, b) => far(a) - far(b));
  return free[0] ?? start;
}

/** `screen` holds the panels and is as large as the view. */
export function createClearing(screen: HTMLElement): Clearing {
  let panels: Box[] = [];
  let since = Infinity;
  let target = NOWHERE;
  let given = NOWHERE;

  return {
    get panels() {
      return panels;
    },
    next(view, [leader, ...companions], seconds, aiming, foe, others) {
      since += seconds;
      if (leader && since >= MEASURE_SECONDS) {
        panels = panelsOver(screen);
        since = 0;
      }
      target = leader ? giveWay(view, leader, companions, panels, target, foe, others) : NOWHERE;
      given = easeGiving(given, target, seconds, aiming);
      const middle = { ...view, x: 0, y: 0 };
      return viewToWorld(middle, {
        x: view.width / 2 - given.x,
        y: view.height / 2 - given.y,
      });
    },
  };
}
