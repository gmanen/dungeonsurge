/** A new run: the dungeon from the seed, the party at its start. */
import { indexContent, type CharacterBuild, type Content } from "@dungeonsurge/content";
import { hexToWorld } from "../space.ts";
import { nearestOpen, walkSteps } from "../grid.ts";
import { hexKey, type Hex } from "../hex.ts";
import { createRng, type Rng } from "../rng.ts";
import { generateDungeon } from "./geometry.ts";
import { addCounts, suppliesFor } from "./loot.ts";
import { prepareMeeting } from "./meeting.ts";
import { walkGrid } from "./paths.ts";
import { newMember } from "./party.ts";
import { draft, type Ctx } from "./shared.ts";
import { crowd, fitRun, withElites } from "./scale.ts";
import { hiddenIn } from "./secrets.ts";
import { updateSight } from "./sight.ts";
import type { DungeonMap, MonsterGroup, RunPuzzle, RunScale, RunState } from "./types.ts";

/** Keeps the dice for how many monsters there are apart from those of the dungeon. */
const CROWD_DICE = 7919;
const ELITE_DICE = 104729;

export function createRun(
  content: Content,
  options: {
    territory: string;
    party: readonly CharacterBuild[];
    seed: number;
    /** Id in difficulties.json: the run is fitted to the party (scale.ts). Without: played as the territory was made. */
    difficulty?: string | undefined;
    /** What the party brings from town, on top of what the territory gives. */
    supplies?: Readonly<Record<string, number>>;
    /** What the guilds give along for the quests that are taken (`lentFor`). It does not go home. */
    lent?: Readonly<Record<string, number>>;
  },
): RunState {
  const rng = createRng(options.seed);
  const fit = fitRun(content, options);
  const { map, groups, puzzles } = generateDungeon(
    content,
    options.territory,
    rng,
    options.party.flatMap((build) => build.craft ?? []),
    fit?.longer,
  );
  // Dice of their own: the same seed is the same dungeon wherever the way is as long.
  const met = fit
    ? withElites(
        content,
        map,
        crowd(content, map, groups, fit.monsters, createRng(options.seed + CROWD_DICE)),
        fit.elites,
        createRng(options.seed + ELITE_DICE),
      )
    : groups;
  return startRun(content, {
    ...options,
    map,
    groups: met,
    puzzles,
    rng,
    scale: fit?.scale ?? null,
  });
}

/**
 * A run on a given dungeon (createRun's second half; tests pass hand-made
 * maps). The leader stands on `map.start`, the companions on the nearest
 * free floor around it; everyone at full HP with the territory's supplies;
 * the entrance seen and visited, and what the party sees on the auto-map.
 */
export function startRun(
  content: Content,
  options: {
    territory: string;
    party: readonly CharacterBuild[];
    seed: number;
    map: DungeonMap;
    groups: MonsterGroup[];
    puzzles?: RunPuzzle[];
    rng?: Rng;
    scale?: RunScale | null;
    supplies?: Readonly<Record<string, number>>;
    lent?: Readonly<Record<string, number>>;
  },
): RunState {
  const rng = options.rng ?? createRng(options.seed);
  const territory = indexContent(content).territories.get(options.territory);
  if (!territory) throw new Error(`unknown territory "${options.territory}"`);
  if (options.party.length === 0) throw new Error("a run needs at least one character");
  const { map } = options;
  const spots = formation(content, map, options.party.length);
  const { ambientSeconds } = content.rules.run.explore;
  const entrance = map.rooms[map.entrance];
  const given = addCounts(
    suppliesFor(content, territory.supplies, options.scale ?? null),
    options.lent ?? {},
  );
  const state: RunState = {
    version: 2,
    territory: territory.id,
    seed: options.seed,
    scale: options.scale ?? null,
    rngState: 0,
    map: entrance
      ? {
          ...map,
          rooms: { ...map.rooms, [entrance.id]: { ...entrance, seen: true, visited: true } },
        }
      : map,
    groups: options.groups,
    party: options.party.map((build, i) => newMember(content, build, hexToWorld(spots[i] as Hex))),
    pack: { items: [], materials: {}, surveys: 0 },
    supplies: addCounts(given, options.supplies ?? {}),
    lent: { ...given },
    time: 0,
    minutes: 0,
    explored: [],
    goal: null,
    refuge: map.entrance,
    fight: null,
    meeting: prepareMeeting(content, map, territory.meeting, options.party),
    // Companions' first idle moments spread over the first period.
    ambientAt: Object.fromEntries(
      options.party
        .slice(1)
        .map((_, i) => [i + 1, Math.round(rng.next() * ambientSeconds * 100) / 100]),
    ),
    roam: Object.fromEntries(
      options.party
        .slice(1)
        .map((_, i) => [
          i + 1,
          { to: null, prop: null, idle: null, last: null, restUntil: 0, busyUntil: 0 },
        ]),
    ),
    touched: {},
    finds: [],
    puzzles: options.puzzles ?? [],
    clouds: [],
    leaning: null,
    sprinting: false,
    hidden: hiddenIn(content, map),
    habits: {},
    complete: false,
    outcome: null,
  };
  const ctx: Ctx = { content, s: draft(state), rng, events: [] };
  updateSight(ctx);
  ctx.s.rngState = rng.state;
  return ctx.s;
}

/** The start, then the floor hexes nearest it that can be walked to, one per character. */
function formation(content: Content, map: DungeonMap, count: number): Hex[] {
  const grid = walkGrid(content, map);
  const start = nearestOpen(grid, map.start) ?? map.start;
  const spots: Hex[] = [start];
  const taken = new Set([hexKey(start)]);
  while (spots.length < count) {
    const next = nearestOpen(
      grid,
      start,
      (h) => !taken.has(hexKey(h)) && walkSteps(grid, h, start) >= 0,
    );
    if (!next) {
      spots.push(start);
      continue;
    }
    taken.add(hexKey(next));
    spots.push(next);
  }
  return spots;
}
