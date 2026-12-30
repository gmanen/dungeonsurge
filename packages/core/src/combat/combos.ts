/**
 * Setups and payoffs between the player and the companions (D28), mostly
 * started by the player: companions follow up on the statuses the player
 * leaves, and now and then one opens an enemy for a skill of the player's.
 */
import type { Move } from "@dungeonsurge/content";
import { distance } from "../space.ts";
import { wallBetween } from "./arena.ts";
import {
  bodyOf,
  characters,
  companionRules,
  isBusy,
  isHeap,
  leader,
  leaderPayoffs,
  moveOf,
  plainAttack,
  skillsFor,
  type Ctx,
} from "./context.ts";
import { applyStatus } from "./effects.ts";
import { rushesTooFar } from "./leash.ts";
import { reachOf } from "./reach.ts";
import { linesOf, maySay, say, statusLines } from "./talk.ts";
import type { Body, Unit } from "./types.ts";

/** Leaves a status on an enemy, and lets a companion follow up on the player's, or the player on a companion's. */
export function lay(
  ctx: Ctx,
  unit: Unit,
  target: Unit,
  status: { status: string; seconds: number; potency: number; charges?: number | undefined },
): void {
  const { s, content } = ctx;
  if (target.downed) return;
  const had = target.statuses.some((x) => x.status === status.status);
  applyStatus(ctx, target, status, unit);
  if (unit.role === "leader") {
    // Keeping it up is nothing new.
    if (!had) answer(ctx, target, status.status);
    return;
  }

  const order = bodyOf(s, unit.id).order;
  if (order?.kind !== "opening" || order.target !== target.id) return;
  const pays = leaderPayoffs(content, s).find((p) => p.statuses.includes(status.status));
  const player = leader(s);
  if (!pays || !player || player.downed) return;
  bodyOf(s, player.id).ready[pays.skill] = 0;
  const { skill } = pays;
  s.opening = {
    by: unit.id,
    on: target.id,
    skill,
    status: status.status,
    until: s.time + content.combat.openings.seconds,
  };
  ctx.out.push({
    type: "opened",
    unit: unit.id,
    target: target.id,
    skill,
    status: status.status,
  });
  const own = linesOf(ctx, unit, "setup");
  say(ctx, unit, "setup", own ?? statusLines(ctx, status.status)?.setup, { target });
}

/** Somebody who could follow up on a status, and how. */
interface Able {
  unit: Unit;
  body: Body;
  /** The skill it has for it, or its plain blow with `force`. */
  move: Move;
  force?: number;
  away: number;
}

/**
 * The player has just left a status: a companion who can use it does, and on
 * the great ones (`together`) all of them at once. Who has a skill for it uses
 * that; the others join in with a plain blow, harder than usual. Without a
 * status it is the player's heavy or special attack that they follow.
 */
export function answer(ctx: Ctx, target: Unit, status?: string): void {
  const { s, content } = ctx;
  const { answers } = content.combat;
  const together =
    status !== undefined &&
    answers.together.statuses.includes(status) &&
    s.time >= s.togetherReadyAt;
  if (!together && s.time < s.answerReadyAt) return;
  if (target.downed || isHeap(bodyOf(s, target.id))) return;
  const words = status === undefined ? undefined : statusLines(ctx, status);
  if (status !== undefined && !words) return;
  const able = characters(s)
    .flatMap((unit) => canAnswer(ctx, unit, target, status) ?? [])
    .sort((a, b) => (a.force ?? 0) - (b.force ?? 0) || a.away - b.away);
  const joining = together ? able : able.slice(0, 1);
  const [first] = joining;
  if (!first) return;
  joining.forEach(({ unit, body, move, force }, i) => {
    body.order = {
      kind: "answer",
      move: move.id,
      target: target.id,
      // Not all in the same instant, so that each blow is seen.
      from: s.time + answers.delay + i * 0.15,
      until: s.time + 2,
      ...(force ? { force } : {}),
    };
    body.answeredAt = s.time;
    ctx.out.push({
      type: "answered",
      unit: unit.id,
      target: target.id,
      move: move.id,
      ...(status ? { status } : {}),
    });
  });
  s.answerReadyAt = s.time + answers.every;
  if (joining.length > 1) s.togetherReadyAt = s.time + answers.together.every;
  const { unit, force } = first;
  if (!words || !maySay(ctx, unit, "payoff")) return;
  const own = force ? undefined : linesOf(ctx, unit, "payoff");
  say(ctx, unit, "payoff", own ?? words.payoff, { target });
}

/** How a companion would follow up on `status`, if it is free to. */
function canAnswer(ctx: Ctx, unit: Unit, target: Unit, status: string | undefined): Able | null {
  const { s, content } = ctx;
  const { own, force, within } = content.combat.answers;
  const rules = companionRules(content, unit);
  if (!rules) return null;
  const body = bodyOf(s, unit.id);
  const doing = body.move && moveOf(content, unit, body.move.id);
  if (body.order || doing?.long || doing?.brace || doing?.side === "allies") return null;
  if (["shelter", "evade", "regroup", "withdraw"].includes(body.plan?.kind ?? "")) return null;
  if (body.answeredAt > 0 && s.time - body.answeredAt < own) return null;
  const { pos } = bodyOf(s, target.id);
  const away = distance(body.pos, pos);
  if (wallBetween(s.arena, body.pos, pos)) return null;
  const skill = skillsFor(content, unit, "answer").find(
    ({ use, move }) =>
      status !== undefined &&
      use.statuses.includes(status) &&
      away <= reachOf(move) &&
      !rushesTooFar(ctx, body.pos, pos, move),
  );
  if (skill) return { unit, body, move: skill.move, away };
  const move = moveOf(content, unit, plainAttack(rules, unit));
  return away <= reachOf(move) + (rules.distance < 2 ? within : 0)
    ? { unit, body, move, force, away }
    : null;
}

/** How near the player and the companion have to be to an enemy for it to be opened. */
const OPENS_WITHIN = { player: 3, frontliner: 4 };

/**
 * Now and then a companion opens an enemy for the player: the one the player
 * is fighting, when a skill of the player's pays off on what it can leave.
 */
export function offerOpening(ctx: Ctx): void {
  const { s, content } = ctx;
  const player = leader(s);
  if (!player || player.downed || s.time < s.openingReadyAt) return;
  const { target: aimed, pos } = bodyOf(s, player.id);
  const target = aimed ? s.units[aimed] : undefined;
  if (!target || target.downed || bodyOf(s, target.id).aloft || bodyOf(s, target.id).fallen) return;
  const place = bodyOf(s, target.id).pos;
  if (distance(place, pos) > Math.max(OPENS_WITHIN.player, weaponReach(ctx, player))) return;
  const wanted = leaderPayoffs(content, s).flatMap((p) => p.statuses);
  // In turns, so that it is not always the same one.
  const turns = characters(s)
    .filter((c) => c.role === "companion")
    .sort((a, b) => bodyOf(s, a.id).openedAt - bodyOf(s, b.id).openedAt);
  for (const unit of turns) {
    const body = bodyOf(s, unit.id);
    const skill = skillsFor(content, unit, "open").find(({ move }) =>
      move.applies?.some((a) => wanted.includes(a.status)),
    );
    if (!skill || body.order || isBusy(s, unit, body)) continue;
    if (distance(body.pos, place) > Math.max(OPENS_WITHIN.frontliner, reachOf(skill.move)))
      continue;
    if (body.plan && !["fight", "support"].includes(body.plan.kind)) continue;
    body.order = {
      kind: "opening",
      move: skill.id,
      target: target.id,
      from: s.time,
      until: s.time + 3,
    };
    body.openedAt = s.time;
    s.openingReadyAt = s.time + content.combat.openings.every;
    return;
  }
}

const weaponReach = (ctx: Ctx, unit: Unit): number =>
  Math.max(...unit.chain.map((id) => reachOf(moveOf(ctx.content, unit, id))));
