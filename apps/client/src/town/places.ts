/**
 * What the map of the town marks, read from the town's data: whatever opens a page (`opens`: a quartermaster, a quest
 * board, a place to craft at), the guilds' halls, the dungeon and the houses for everybody. A new one is marked
 * by itself. Pure.
 */
import type { Content, Opens, Town } from "@dungeonsurge/content";
import { yardless, type Place, type Spot } from "./walk.ts";

export type Sort = "dungeon" | "guild" | "market" | "house" | Opens["panel"];

export interface MapPlace {
  id: string;
  sort: Sort;
  name: string;
  /** On whose ground it is; null: in the square and round it. */
  guild: string | null;
  at: Spot;
  /** What one can do there. */
  does?: string;
  /** Whose quests hang there. */
  board?: string;
  /** What one walks to: somebody, or something that stands there. */
  who?: string;
  thing?: Place;
}

/** The ground of a guild goes so far from its hall. */
const GROUNDS = 32;
const far = (a: Spot, b: Spot): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function placesOf(
  town: Town,
  { guilds, crafts }: Pick<Content, "guilds" | "crafts">,
): MapPlace[] {
  const halls = guilds.flatMap((guild) => {
    const hall = town.buildings.find(({ id }) => id === guild.hall);
    return hall ? [{ guild, hall }] : [];
  });
  /** `own`: whose it is, if that is known. The guilds' grounds lie side by side, and the nearest hall may be another's. */
  const groundOf = (at: Spot, own?: string): string | null =>
    halls
      .filter(({ guild }) => own === undefined || guild.id === own)
      .map(({ guild, hall }) => ({ id: guild.id, off: far(hall.at, at) }))
      .filter(({ off }) => off < GROUNDS)
      .sort((a, b) => a.off - b.off)[0]?.id ?? null;
  const nameOf = (opens: Opens, ground: string | null): string => {
    if (opens.panel === "craft") {
      const { craft } = opens;
      const house = town.buildings.find((b) => b.craft === craft);
      return house?.name ?? crafts.find(({ id }) => id === craft)?.name ?? craft;
    }
    const what = opens.panel === "shop" ? "Quartermaster" : "Quest board";
    // Away from its own guild it says whose it is.
    return ground === opens.guild
      ? what
      : `${what} (${guilds.find(({ id }) => id === opens.guild)?.name ?? opens.guild})`;
  };
  const opening = (id: string, at: Spot, opens: Opens): MapPlace => {
    const own =
      opens.panel === "craft" ? guilds.find((g) => g.craft === opens.craft)?.id : opens.guild;
    const guild = groundOf(at, own);
    return {
      id,
      sort: opens.panel,
      name: nameOf(opens, guild),
      guild,
      at,
      does: opens.label,
      ...(opens.panel === "quests" && { board: opens.guild }),
    };
  };

  const things: (Place & { opens?: Opens | undefined })[] = [
    ...town.buildings,
    ...town.stalls,
    ...[...town.props, ...town.background].map((p) => ({ ...p, id: p.model })),
  ];
  const { stalls, entrance } = town;
  /** The stall in the middle of the others stands for the market. */
  const stall = [...stalls].sort(
    (a, b) =>
      stalls.reduce((sum, s) => sum + far(s.at, a.at), 0) -
      stalls.reduce((sum, s) => sum + far(s.at, b.at), 0),
  )[0];
  return [
    { id: "dungeon", sort: "dungeon", name: "The dungeon", guild: null, at: entrance.at },
    ...halls.map(({ guild, hall }): MapPlace => {
      const { at } = hall;
      return { id: hall.id, sort: "guild", name: guild.name, guild: guild.id, at, thing: hall };
    }),
    ...things.flatMap((thing): MapPlace[] => {
      const opens = thing.opens ?? town.things[thing.id]?.opens;
      return opens
        ? [{ ...opening(`${thing.id} ${thing.at.join()}`, thing.at, opens), thing }]
        : [];
    }),
    ...town.folk.flatMap(({ id, at, opens }): MapPlace[] =>
      opens ? [{ ...opening(id, at, opens), who: id }] : [],
    ),
    ...town.buildings
      .filter((b) => !yardless(b.id) && !b.craft && groundOf(b.at) === null)
      .map((house): MapPlace => {
        const { id, name, at } = house;
        return { id, sort: "house", name, guild: null, at, thing: house };
      }),
    ...(stall
      ? [
          {
            id: "market",
            sort: "market",
            name: "Market",
            guild: null,
            at: stall.at,
            thing: stall,
          } as const,
        ]
      : []),
  ];
}

export interface Dot {
  x: number;
  y: number;
}

/** The same dots, moved as little as it takes so that no two are nearer than `least` to each other. */
export function spread(dots: readonly Dot[], least: number): Dot[] {
  const all = dots.map((dot) => ({ ...dot }));
  for (let round = 0; round < 80; round++) {
    let moved = false;
    for (let i = 0; i < all.length; i++)
      for (let j = i + 1; j < all.length; j++) {
        const [a, b] = [all[i]!, all[j]!];
        const [dx, dy] = [b.x - a.x, b.y - a.y];
        const off = Math.hypot(dx, dy);
        if (off >= least - 0.01) continue;
        moved = true;
        const push = (least - off) / 2;
        const [ux, uy] = off > 1e-6 ? [dx / off, dy / off] : [1, 0];
        [a.x, a.y] = [a.x - ux * push, a.y - uy * push];
        [b.x, b.y] = [b.x + ux * push, b.y + uy * push];
      }
    if (!moved) break;
  }
  return all;
}

/** Which of the dots is nearest to a place, no farther than `reach`; -1: none. */
export function nearestDot(dots: readonly Dot[], { x, y }: Dot, reach: number): number {
  let [best, least] = [-1, reach];
  dots.forEach((dot, i) => {
    const off = Math.hypot(dot.x - x, dot.y - y);
    if (off <= least) [best, least] = [i, off];
  });
  return best;
}

/** A name to be written on the map, and the middle of where it would best stand. */
export interface Label extends Dot {
  wide: number;
  high: number;
}

/** How far from its place a name is tried, in steps. */
const TRIES = { step: 6, out: 14 };

/**
 * The middles of names on the map: as near to their places as they get without lying on a mark (`dots`, so far to
 * every side), on another name or over the edge. Where there is no such place, on as little as possible.
 */
export function layLabels(
  labels: readonly Label[],
  dots: readonly Dot[],
  round: number,
  map: { wide: number; high: number },
): Dot[] {
  const taken = dots.map(({ x, y }) => ({ x, y, wide: round * 2, high: round * 2 }));
  return labels.map(({ x, y, wide, high }) => {
    let best = { x, y };
    let least = Infinity;
    for (let i = -TRIES.out; i <= TRIES.out; i++)
      for (let j = -TRIES.out; j <= TRIES.out; j++) {
        const at = { x: x + i * TRIES.step, y: y + j * TRIES.step };
        if (at.x < wide / 2 || at.x > map.wide - wide / 2) continue;
        if (at.y < high / 2 || at.y > map.high - high / 2) continue;
        let covers = 0;
        for (const box of taken) {
          const across = (wide + box.wide) / 2 - Math.abs(at.x - box.x);
          const down = (high + box.high) / 2 - Math.abs(at.y - box.y);
          if (across > 0 && down > 0) covers += across * down;
        }
        const costs = covers * 100 + Math.hypot(at.x - x, at.y - y);
        if (costs < least) [best, least] = [at, costs];
      }
    taken.push({ ...best, wide, high });
    return best;
  });
}
