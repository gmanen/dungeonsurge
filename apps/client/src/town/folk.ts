/** The people of the town: most stand at their work, a few walk there and back. Pure: no three.js, no page. */
import type { Content, Town, TownFolk } from "@dungeonsurge/content";
import { ownBody, type PersonSpec } from "../scene/appearance.ts";
import type { Spot } from "./walk.ts";

export interface Passer {
  readonly id: string;
  readonly at: Spot;
  readonly facing: Spot;
  /** Which place of its way comes next, in which direction it goes through them, and how long it still rests. */
  readonly next: number;
  readonly step: 1 | -1;
  readonly rest: number;
}

const PACE = 1.5;
/** Seconds at either end. */
const REST = 5;
/** It waits for whoever is this near before it. */
const ROOM = 1.5;

export function gatherFolk(town: Town): Passer[] {
  return town.folk.map(({ id, at, turn }, i) => {
    const a = (turn * Math.PI) / 180;
    // They do not all set out at once.
    return {
      id,
      at,
      facing: [Math.sin(a), -Math.cos(a)],
      next: 1,
      step: 1,
      rest: (i * 1.7) % REST,
    };
  });
}

export function moveFolk(
  town: Town,
  folk: readonly Passer[],
  party: ReadonlyArray<{ at: Spot }>,
  seconds: number,
): Passer[] {
  return folk.map((who) => {
    const { at: home, way } = town.folk.find((f) => f.id === who.id) ?? {};
    if (!home || !way) return who;
    if (who.rest > 0) return { ...who, rest: who.rest - seconds };
    const places: Spot[] = [home, ...way];
    const goal = places[who.next]!;
    const [dx, dy] = [goal[0] - who.at[0], goal[1] - who.at[1]];
    const left = Math.hypot(dx, dy);
    if (left < 0.05) {
      const on = who.next + who.step;
      return places[on]
        ? { ...who, next: on }
        : { ...who, step: who.step === 1 ? -1 : 1, next: who.next - who.step, rest: REST };
    }
    const facing: Spot = [dx / left, dy / left];
    const inTheWay = party.some(({ at }) => {
      const [x, y] = [at[0] - who.at[0], at[1] - who.at[1]];
      return Math.hypot(x, y) < ROOM && x * facing[0] + y * facing[1] > 0;
    });
    if (inTheWay) return { ...who, facing };
    const far = Math.min(left, PACE * seconds);
    return { ...who, facing, at: [who.at[0] + facing[0] * far, who.at[1] + facing[1] * far] };
  });
}

/** Seconds until somebody who stays there has taken up its pose: from then on it is drawn as it stands. */
const SETTLED = 2.5;
/** A blow is best seen with the arm drawn back for it (`practice` in idles.ts). */
const DRAWN_BACK = 1.25;
export const settledAfter = ({ doing }: TownFolk): number =>
  doing === "practise" ? DRAWN_BACK : SETTLED;

/** The town with those in it who never leave their place: ways lead round them. */
export const settled = (town: Town): Town => ({
  ...town,
  props: [
    ...town.props,
    ...town.folk.filter(({ way }) => !way).map(({ at }) => ({ model: "someone", at, turn: 0 })),
  ],
});
/** The town with its people in it, as things nobody walks through. */
export const peopled = (town: Town, folk: readonly Passer[]): Town => ({
  ...town,
  props: [...town.props, ...folk.map(({ at }) => ({ model: "someone", at, turn: 0 }))],
});

export function folkFigure(folk: TownFolk, bodies: Content["bodies"]): PersonSpec {
  const { who, body, stance, build, tall, colors, holds = [] } = folk;
  const own = who ? ownBody({ bodies }, { body }) : null;
  // Those drawn on their own have it all in their file, under their name.
  const { face = "bright", wears = "plain" } = folk;
  return {
    body: "human",
    scale: own?.scale ?? tall ?? 1,
    skin: colors.skin,
    colors: { main: colors.main, trim: colors.trim },
    gear: holds,
    parts: {
      who,
      stance,
      hair: face,
      face,
      build,
      shape: own?.look.shape,
      head: own?.look.head,
      ears: who ? "round" : face,
      armor: wears,
      fine: false,
      colors,
      passing: true,
    },
  };
}
