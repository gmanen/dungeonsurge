/** What the action fight's rules share while one step resolves. Never leaves the engine. */
import {
  indexContent,
  type BrawlCompanion,
  type BrawlMonster,
  type BrawlMove,
  type Content,
} from "@dungeonsurge/content";
import type { Ctx } from "../combat/context.ts";
import { hasStatusFlag, livingUnits } from "../combat/query.ts";
import type { Unit, UnitId } from "../combat/types.ts";
import type { BrawlBody, BrawlEvent, BrawlState } from "./types.ts";

export interface BrawlCtx extends Ctx {
  readonly s: BrawlState;
  readonly out: BrawlEvent[];
}

const moveCache = new WeakMap<Content, Map<string, BrawlMove>>();

export function brawlMove(content: Content, id: string): BrawlMove {
  let moves = moveCache.get(content);
  if (!moves) moveCache.set(content, (moves = new Map(content.brawl.moves.map((m) => [m.id, m]))));
  const move = moves.get(id);
  if (!move) throw new Error(`unknown move "${id}"`);
  return move;
}

export const bodyOf = (s: BrawlState, id: UnitId): BrawlBody => {
  const body = s.bodies[id];
  if (!body) throw new Error(`"${id}" is not in this fight`);
  return body;
};

export const companionRules = (content: Content, unit: Unit): BrawlCompanion | undefined =>
  unit.role === "leader"
    ? undefined
    : content.brawl.companions.find((c) => c.preset === unit.sourceId);

export const monsterRules = (content: Content, unit: Unit): BrawlMonster | undefined =>
  content.brawl.monsters.find((m) => m.monster === unit.sourceId);

export const leader = (s: BrawlState): Unit | undefined =>
  Object.values(s.combat.units).find((u) => u.team === "players" && u.role === "leader");

export const characters = (s: BrawlState): Unit[] => livingUnits(s.combat, "players");
export const monsters = (s: BrawlState): Unit[] => livingUnits(s.combat, "monsters");
export const foesOf = (s: BrawlState, unit: Unit): Unit[] =>
  unit.team === "players" ? monsters(s) : characters(s);

export const isReady = (s: BrawlState, body: BrawlBody, move: string): boolean =>
  (body.ready[move] ?? 0) <= s.time;

/** In the middle of something, thrown off, or stunned. */
export const isBusy = (s: BrawlState, unit: Unit, body: BrawlBody): boolean =>
  body.move !== null ||
  body.dodge !== null ||
  body.staggerUntil > s.time ||
  hasStatusFlag(unit, "stun");

/** The long spell somebody is in the middle of, and the seconds it still needs. */
export function longCast(
  content: Content,
  s: BrawlState,
  id: UnitId,
): { move: BrawlMove; left: number } | null {
  const state = bodyOf(s, id).move;
  if (!state || state.struck) return null;
  const move = brawlMove(content, state.id);
  return move.windup >= content.brawl.minds.longCast && move.long
    ? { move, left: state.hitsAt - s.time }
    : null;
}

/** A big sweeping blow that `team`'s enemies are about to land. */
export interface Danger {
  by: Unit;
  body: BrawlBody;
  move: BrawlMove;
  left: number;
}

export function dangers(content: Content, s: BrawlState, team: Unit["team"]): Danger[] {
  const out: Danger[] = [];
  for (const by of livingUnits(s.combat)) {
    if (by.team === team) continue;
    const body = bodyOf(s, by.id);
    if (!body.move || body.move.struck) continue;
    const move = brawlMove(content, body.move.id);
    const sweeps = move.shape.type === "circle" || move.shape.type === "spot";
    if (sweeps && move.power >= content.brawl.minds.bigBlow)
      out.push({ by, body, move, left: body.move.hitsAt - s.time });
  }
  return out;
}

/** The enemies that are after somebody. */
export const hunters = (s: BrawlState, id: UnitId): Unit[] =>
  monsters(s).filter((m) => bodyOf(s, m.id).target === id);

export const leaderPayoffs = (
  content: Content,
  s: BrawlState,
): Array<{ skill: string; statuses: string[] }> =>
  (leader(s)?.loadout ?? []).flatMap((skill) => {
    const payoff = content.brawl.moves.find((m) => m.id === skill)?.payoff;
    return payoff ? [{ skill, statuses: payoff.statuses }] : [];
  });

export function say(
  ctx: BrawlCtx,
  unit: Unit,
  kind: Extract<BrawlEvent, { type: "said" }>["kind"],
  lines: readonly string[] | undefined,
  names: { ally?: Unit; target?: Unit } = {},
): void {
  if (!lines?.length || unit.downed) return;
  const { talkGap } = ctx.content.brawl.minds;
  const text = ctx.rng
    .pick(lines)
    .replaceAll("{ally}", names.ally?.name ?? "friend")
    .replaceAll("{target}", names.target?.name ?? "them")
    .replaceAll("{user}", unit.name);
  ctx.out.push({ type: "said", unit: unit.id, kind, text });
  bodyOf(ctx.s, unit.id).said[kind] = ctx.s.time;
  ctx.s.talkAt = ctx.s.time + talkGap;
}

/** Whether a companion may say this kind of line: nobody just spoke, and it has not said the like lately. */
export function maySay(ctx: BrawlCtx, unit: Unit, kind: string, urgent = false): boolean {
  const last = bodyOf(ctx.s, unit.id).said[kind];
  const lately = last !== undefined && ctx.s.time - last < ctx.content.brawl.minds.sameLineEvery;
  return !lately && (urgent || ctx.s.time >= ctx.s.talkAt);
}

export const statusLines = (content: Content, status: string) =>
  indexContent(content).statuses.get(status)?.callouts;
