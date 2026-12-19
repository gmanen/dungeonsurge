/**
 * A whole run on autoplay, for tests and `pnpm sim --run`: explore the rooms
 * the party has seen and not entered (else the nearest edge of the auto-map),
 * fight with everyone on the AI, drink a draught when someone is low, eat a
 * ration when the party is worn, rest at camps and open chests it has seen,
 * survey a room with doors it has not seen through, and leave once the boss
 * is down, nothing is left, or the time is up. Deterministic.
 */
import { indexContent, type CharacterBuild, type Content } from "@dungeonsurge/content";
import { worldToHex } from "../action/space.ts";
import type { Vec } from "../action/types.ts";
import { hexDistance, hexEquals, hexFromKey, hexKey, hexNeighbors, type Hex } from "../hex.ts";
import { applyRunCommand } from "./commands.ts";
import { createRun } from "./create.ts";
import { fieldTo, nearestOpen, walkGrid, type WalkGrid } from "./paths.ts";
import { memberMaxHp } from "./party.ts";
import { roomAt } from "./shared.ts";
import { stepRun } from "./step.ts";
import type { RunCommand, RunEvent, RunInput, RunMember, RunState } from "./types.ts";

export interface PlayRunOptions {
  territory: string;
  party: readonly CharacterBuild[];
  seed: number;
  /** Leave the dungeon once this many seconds of play have passed (default 1800). A fight going on is finished first. */
  maxSeconds?: number;
}

export interface PlayedRun {
  state: RunState;
  /** The run's events, without the fights' own (`fight` events are left out to keep this small). */
  events: RunEvent[];
  /** Fights started, escaped ones included. */
  fights: number;
}

const DEFAULT_SECONDS = 1800;
/** Share of max HP under which a member drinks a healing supply. */
const DRINK_BELOW = 0.4;
/** Average share of max HP under which the party eats a ration. */
const REST_BELOW = 0.55;
/** Average share of max HP under which the party walks back to a camp it has seen. */
const CAMP_BELOW = 0.75;
/** Seconds without changing hex before the autoplayer gives up on where it was going. */
const STUCK_SECONDS = 4;
/** A fight still going this long after the time is up is left to its end anyway, up to this. */
const FIGHT_GRACE_SECONDS = 600;

export function playRun(content: Content, options: PlayRunOptions): PlayedRun {
  return playFrom(content, createRun(content, options), options);
}

/** Autoplay from a given state (tests start from hand-made maps). */
export function playFrom(
  content: Content,
  start: RunState,
  options: { maxSeconds?: number } = {},
): PlayedRun {
  const limit = options.maxSeconds ?? DEFAULT_SECONDS;
  let state = start;
  const events: RunEvent[] = [];
  let fights = 0;
  const avoid = new Set<string>();
  let target: { hex: Hex; key: string } | null = null;
  let lastHex = "";
  let lastMove = state.time;
  let lastHp = -1;
  let quietSince = state.time;

  const take = (list: readonly RunEvent[]): void => {
    for (const e of list) {
      if (e.type === "fight") continue;
      if (e.type === "fightStarted") fights++;
      events.push(e);
    }
  };
  const send = (command: RunCommand): boolean => {
    const result = applyRunCommand(content, state, command);
    if (!result.ok) return false;
    state = result.state;
    take(result.events);
    return true;
  };
  const step = (input: RunInput, autoLeader = true): void => {
    const next = stepRun(content, state, input, { autoLeader });
    state = next.state;
    take(next.events);
  };

  while (state.outcome === null) {
    if (state.fight) {
      if (state.time > limit + FIGHT_GRACE_SECONDS) break;
      // A stand-off (monsters that wait in ambush, a leader the AI holds
      // back): after a while with no HP lost on either side, the autoplayed
      // leader walks at the nearest enemy, as a player would.
      const hp = fightHp(state);
      if (hp !== lastHp) {
        lastHp = hp;
        quietSince = state.time;
      }
      if (state.time - quietSince > STANDOFF_SECONDS) {
        step({ fight: { move: towardsEnemy(state) } }, false);
        if (state.time - quietSince > STANDOFF_SECONDS + STANDOFF_WALK) quietSince = state.time;
      } else step({});
      if (!state.fight) {
        target = null;
        lastHp = -1;
      }
      continue;
    }
    if (state.complete || state.time >= limit) break;

    const command = care(content, state);
    if (command && send(command)) continue;

    const leaderHex = worldToHex((state.party[0] as RunMember).pos);
    if (hexKey(leaderHex) !== lastHex) {
      lastHex = hexKey(leaderHex);
      lastMove = state.time;
    }
    if (target && state.time - lastMove > STUCK_SECONDS) {
      avoid.add(target.key);
      target = null;
    }
    if (!target || state.goal === null) {
      if (target && !state.goal) avoid.add(target.key);
      target = pick(content, state, avoid);
      if (!target) break;
      lastMove = state.time;
      step({ goTo: target.hex });
      continue;
    }
    step({});
  }
  if (state.outcome === null && !state.fight) send({ type: "extract" });
  return { state, events, fights };
}

// ---------------------------------------------------------------------------
// Looking after the party

const hpShare = (content: Content, m: RunMember): number =>
  m.downed ? 0 : m.hp / memberMaxHp(content, m.build);

const averageHp = (content: Content, state: RunState): number =>
  state.party.reduce((sum, m) => sum + hpShare(content, m), 0) / state.party.length;

/** The command the party needs now, if any: a draught, a ration, a chest or camp at hand, a survey. */
function care(content: Content, state: RunState): RunCommand | null {
  const index = indexContent(content);
  const supplyOf = (kind: string) =>
    content.supplies.find((s) => s.use.kind === kind && (state.supplies[s.id] ?? 0) > 0);

  const draught = supplyOf("heal");
  if (draught) {
    let low = -1;
    state.party.forEach((m, i) => {
      if (
        hpShare(content, m) < DRINK_BELOW &&
        (low < 0 || hpShare(content, m) < hpShare(content, state.party[low]!))
      )
        low = i;
    });
    if (low >= 0) return { type: "useSupply", supply: draught.id, member: low };
  }

  const leaderHex = worldToHex((state.party[0] as RunMember).pos);
  for (const placed of state.map.props) {
    const prop = index.props.get(placed.prop);
    if (placed.used || hexDistance(placed.hex, leaderHex) > 1) continue;
    if (prop?.chest) return { type: "useProp", prop: placed.id };
    if (prop?.camp && averageHp(content, state) < CAMP_BELOW) {
      return { type: "useProp", prop: placed.id };
    }
  }

  const ration = supplyOf("rest");
  if (ration && averageHp(content, state) < REST_BELOW) {
    return { type: "useSupply", supply: ration.id };
  }

  const kit = supplyOf("survey");
  const here = roomAt(state.map, leaderHex);
  const room = here === undefined ? undefined : state.map.rooms[here];
  if (kit && room && !room.surveyed && room.links.some((l) => !state.map.rooms[l]?.seen)) {
    return { type: "useSupply", supply: kit.id };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Where to go next

/**
 * The nearest of, in order: a chest seen and not opened; a camp seen and not
 * used when the party is worn; a room seen and not entered; the edge of the
 * auto-map; the end of the main path while the boss stands.
 */
function pick(
  content: Content,
  state: RunState,
  avoid: ReadonlySet<string>,
): { hex: Hex; key: string } | null {
  const grid = walkGrid(content, state.map);
  const leaderHex = worldToHex((state.party[0] as RunMember).pos);
  const field = fieldTo(grid, leaderHex);
  const steps = (h: Hex): number => {
    const c = grid.cell(h);
    return c < 0 ? -1 : (field[c] as number);
  };
  const explored = new Set(state.explored);
  const index = indexContent(content);
  const nearest = (candidates: Array<{ hex: Hex; key: string }>) => {
    let best: { hex: Hex; key: string } | null = null;
    let bestSteps = Infinity;
    for (const c of candidates) {
      if (avoid.has(c.key)) continue;
      const n = steps(c.hex);
      if (n < 0 || n >= bestSteps) continue;
      best = c;
      bestSteps = n;
    }
    return best;
  };

  const props = state.map.props.filter((p) => !p.used && explored.has(hexKey(p.hex)));
  const chests = props.filter((p) => index.props.get(p.prop)?.chest);
  const chest = nearest(chests.flatMap((p) => besides(grid, p.hex, `prop:${p.id}`)));
  if (chest) return chest;
  if (averageHp(content, state) < CAMP_BELOW) {
    const camps = props.filter((p) => index.props.get(p.prop)?.camp);
    const camp = nearest(camps.flatMap((p) => besides(grid, p.hex, `prop:${p.id}`)));
    if (camp) return camp;
  }

  const rooms = Object.values(state.map.rooms).filter((r) => r.seen && !r.visited);
  const room = nearest(
    rooms.flatMap((r) => {
      const h = middleOf(grid, r.centre);
      return h ? [{ hex: h, key: `room:${r.id}` }] : [];
    }),
  );
  if (room) return room;

  const frontier: Array<{ hex: Hex; key: string }> = [];
  const floor = new Set(state.map.floor);
  for (const key of state.explored) {
    const h = hexFromKey(key);
    const c = grid.cell(h);
    if (c < 0 || grid.open[c] !== 1) continue;
    if (hexNeighbors(h).some((n) => floor.has(hexKey(n)) && !explored.has(hexKey(n)))) {
      frontier.push({ hex: h, key: `edge:${key}` });
    }
  }
  const edge = nearest(frontier);
  if (edge) return edge;

  const end = state.map.rooms[state.map.end];
  if (end && !state.complete) {
    const h = middleOf(grid, end.centre);
    if (h && !avoid.has("end") && !hexEquals(h, leaderHex)) return { hex: h, key: "end" };
  }
  return null;
}

/** Open hexes next to a prop: where to stand to use it. */
const besides = (grid: WalkGrid, at: Hex, key: string): Array<{ hex: Hex; key: string }> =>
  [at, ...hexNeighbors(at)]
    .filter((h) => {
      const c = grid.cell(h);
      return c >= 0 && grid.open[c] === 1;
    })
    .map((h) => ({ hex: h, key }));

const middleOf = (grid: WalkGrid, centre: Hex): Hex | null => nearestOpen(grid, centre);

/** Seconds of a fight with no HP lost before the autoplayed leader walks at the enemy. */
const STANDOFF_SECONDS = 6;
/** How long it walks before the AI takes over again. */
const STANDOFF_WALK = 2;

/** Every unit's HP in the fight, summed: a change means somebody hit somebody. */
function fightHp(state: RunState): number {
  const units = state.fight?.action.combat.units ?? {};
  return Object.values(units).reduce((sum, u) => sum + (u.downed ? 0 : u.hp), 0);
}

/** From the leader's body towards the nearest standing enemy, in fight coordinates. */
function towardsEnemy(state: RunState): Vec {
  const fight = state.fight;
  if (!fight) return { x: 0, y: 0 };
  const leaderId = Object.keys(fight.units).find((id) => {
    const who = fight.units[id];
    return who !== undefined && "member" in who && who.member === 0;
  });
  const me = leaderId ? fight.action.bodies[leaderId] : undefined;
  if (!me) return { x: 0, y: 0 };
  let best: Vec | null = null;
  let bestD = Infinity;
  for (const u of Object.values(fight.action.combat.units)) {
    if (u.team !== "monsters" || u.downed) continue;
    const b = fight.action.bodies[u.id];
    if (!b) continue;
    const d = Math.hypot(b.pos.x - me.pos.x, b.pos.y - me.pos.y);
    if (d < bestD) {
      bestD = d;
      best = { x: b.pos.x - me.pos.x, y: b.pos.y - me.pos.y };
    }
  }
  return best ?? { x: 0, y: 0 };
}
