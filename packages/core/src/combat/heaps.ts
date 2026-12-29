/**
 * Monsters that get up again (`rises` in families.json): struck down the first
 * time they are a heap on the floor. Breaking it ends them, and none gets up
 * once nobody of its side stands.
 */
import { bodyOf, isHeap, monsters, moveOf, standing, characters, type Ctx } from "./context.ts";
import { distance } from "../space.ts";
import { startMove } from "./moves.ts";
import { reachOf } from "./reach.ts";
import { mayStrike } from "./turns.ts";
import type { Unit } from "./types.ts";

/** The blow that struck it down, and any that came with it, do not break the heap too. */
const SETTLES = 0.45;

/** Falling apart: nothing harms it. */
export function isSafe({ s }: Ctx, unit: Unit): boolean {
  const { fallen } = bodyOf(s, unit.id);
  return Boolean(fallen) && s.time < fallen!.since + SETTLES;
}

/** Turns somebody without any health left into a heap, if it is one of those and it is their first time. */
export function fallApart(ctx: Ctx, unit: Unit): boolean {
  const { s } = ctx;
  const rises = unit.manner?.rises;
  const body = bodyOf(s, unit.id);
  if (!rises || body.rose || isHeap(body)) return false;
  // The last one has nobody to get up for.
  if (!standing(s, unit.team).some((u) => u.id !== unit.id && !isHeap(bodyOf(s, u.id))))
    return false;
  unit.hp = Math.max(1, Math.round(unit.maxHp * rises.heap));
  unit.statuses = [];
  Object.assign(body, { move: null, next: null, push: null, dodge: null, backUntil: 0 });
  body.fallen = { since: s.time, until: s.time + rises.seconds };
  ctx.out.push({ type: "fellApart", unit: unit.id });
  return true;
}

/** Heaps whose time has come get up, with a blow all round if they have one; without anybody left, they stay down. */
export function runHeaps(ctx: Ctx): void {
  const { s, content } = ctx;
  const heaps = monsters(s).filter((u) => isHeap(bodyOf(s, u.id)));
  if (heaps.length === 0) return;
  if (heaps.length === standing(s, "monsters").length) {
    for (const unit of heaps) {
      unit.hp = 0;
      unit.downed = true;
      bodyOf(s, unit.id).move = null;
      ctx.out.push({ type: "downed", unit: unit.id });
    }
    return;
  }
  for (const unit of heaps) {
    const body = bodyOf(s, unit.id);
    const rises = unit.manner?.rises;
    if (!rises || s.time < body.fallen!.until || (body.move && !body.move.struck)) continue;
    if (rises.blow && !body.move) {
      const move = moveOf(content, unit, rises.blow.move);
      const [near] = characters(s)
        .map((c) => ({ c, away: distance(bodyOf(s, c.id).pos, body.pos) }))
        .sort((a, b) => a.away - b.away);
      if (near && near.away <= reachOf(move) + 1) {
        if (mayStrike(ctx, unit, move, near.c)) startMove(ctx, unit, move.id, { target: near.c });
        continue;
      }
    }
    body.fallen = null;
    body.rose = true;
    unit.hp = Math.max(unit.hp, Math.round(unit.maxHp * rises.health));
    ctx.out.push({ type: "roseAgain", unit: unit.id });
  }
}
