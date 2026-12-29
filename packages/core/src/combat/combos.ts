/**
 * Setups and payoffs between the player and the companions (D28), kept rare
 * so that they are felt: now and then a companion follows up on a status the
 * player leaves, or opens an enemy for a skill of the player's.
 */
import { distance } from "../space.ts";
import { wallBetween } from "./arena.ts";
import {
  bodyOf,
  characters,
  companionRules,
  isBusy,
  leader,
  leaderPayoffs,
  moveOf,
  skillsFor,
  type Ctx,
} from "./context.ts";
import { applyStatus } from "./effects.ts";
import { rushesTooFar } from "./leash.ts";
import { reachOf } from "./reach.ts";
import { linesOf, maySay, say, statusLines } from "./talk.ts";
import type { Unit } from "./types.ts";

/** Leaves a status on an enemy, and lets a companion follow up on the player's, or the player on a companion's. */
export function lay(
  ctx: Ctx,
  unit: Unit,
  target: Unit,
  status: { status: string; seconds: number; potency: number; charges?: number | undefined },
): void {
  const { s, content } = ctx;
  if (target.downed) return;
  applyStatus(ctx, target, status, unit);
  if (unit.role === "leader") return answer(ctx, target, status.status);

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

/** The player has just left a status: now and then, a companion who can use it does. */
function answer(ctx: Ctx, target: Unit, status: string): void {
  const { s, content } = ctx;
  if (s.time < s.answerReadyAt) return;
  const { every, delay } = content.combat.answers;
  const from = bodyOf(s, target.id).pos;
  const able = characters(s).flatMap((unit) => {
    if (unit.role !== "companion") return [];
    const body = bodyOf(s, unit.id);
    const doing = body.move && moveOf(content, unit, body.move.id);
    if (body.order || doing?.long || doing?.brace || body.plan?.kind === "shelter") return [];
    const away = distance(body.pos, from);
    const skill = skillsFor(content, unit, "answer").find(
      ({ use, move }) =>
        use.statuses.includes(status) &&
        away <= reachOf(move) &&
        !rushesTooFar(ctx, body.pos, from, move),
    );
    return skill && !wallBetween(s.arena, body.pos, from) ? [{ unit, body, skill, away }] : [];
  });
  const [first] = able.sort((a, b) => a.away - b.away);
  if (!first) return;
  const move = first.skill.id;
  const { unit } = first;
  first.body.order = {
    kind: "answer",
    move,
    target: target.id,
    from: s.time + delay,
    until: s.time + 2,
  };
  s.answerReadyAt = s.time + every;
  ctx.out.push({ type: "answered", unit: unit.id, target: target.id, move, status });
  if (!maySay(ctx, unit, "payoff")) return;
  const own = linesOf(ctx, unit, "payoff");
  say(ctx, unit, "payoff", own ?? statusLines(ctx, status)?.payoff, { target });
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
  for (const unit of characters(s)) {
    if (unit.role !== "companion") continue;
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
    s.openingReadyAt = s.time + content.combat.openings.every;
    return;
  }
}

const weaponReach = (ctx: Ctx, unit: Unit): number =>
  Math.max(...unit.chain.map((id) => reachOf(moveOf(ctx.content, unit, id))));
