/**
 * How companions think. Nothing here is a scene: a few times a second each
 * companion scores everything it could do by what is happening (who is after
 * whom, who is in a long spell, what big blow is coming, which enemies nobody
 * holds) and by what matters to it (`weights` in brawl.json), and does what
 * scores best. It says so when it takes something on. Since each of them sees
 * what the others are about, a guard round a spellcaster, a second front or a
 * huddle behind a shield come out of the same few rules.
 */
import type { BrawlCompanion, BrawlLine } from "@dungeonsurge/content";
import { distance } from "../action/space.ts";
import type { Vec } from "../action/types.ts";
import type { Unit } from "../combat/types.ts";
import {
  bodyOf,
  brawlMove,
  characters,
  companionRules,
  dangers,
  hunters,
  isBusy,
  isReady,
  leader,
  leaderPayoffs,
  longCast,
  maySay,
  monsters,
  say,
  type BrawlCtx,
  type Danger,
} from "./context.ts";
import { bestSpot, startMove, stopMove } from "./moves.ts";
import {
  add,
  angleTo,
  behindShield,
  fromAngle,
  reachOf,
  scale,
  standable,
  towards,
  wallBetween,
} from "./space.ts";
import type { BrawlPlan } from "./types.ts";

interface Choice {
  plan: BrawlPlan;
  score: number;
  /** What to say when taking it on. */
  line?: BrawlLine;
  ally?: Unit;
  /** Worth interrupting whoever is talking. */
  urgent?: boolean;
}

/** Stands in the front line: likes to fight at arm's length. */
const isFront = (rules: BrawlCompanion): boolean => rules.distance < 2;

/** Thinks when it is time to, acts when it can, and returns where it wants to walk (null: stay). */
export function playCompanion(ctx: BrawlCtx, unit: Unit): Vec | null {
  const { s, content } = ctx;
  const rules = companionRules(content, unit);
  if (!rules) return null;
  const body = bodyOf(s, unit.id);
  const coming = dangers(content, s, unit.team);

  if (holdShield(ctx, unit, coming)) return null;
  if (s.time >= body.thinkAt || planIsOver(ctx, unit)) {
    body.thinkAt = s.time + content.brawl.minds.thinkSeconds;
    think(ctx, unit, rules, coming);
  }
  const { plan } = body;
  // Caught in the open by a big blow, it drops what it is doing.
  if (plan && (plan.kind === "evade" || plan.kind === "regroup") && body.move && !body.move.struck)
    stopMove(ctx, unit);
  if (isBusy(s, unit, body)) return null;
  if (plan?.kind === "evade" || plan?.kind === "regroup") return walkTo(body.pos, plan.spot, 0.15);

  if (followOrder(ctx, unit)) return null;
  if (!plan) return null;
  if (act(ctx, unit, rules, plan)) return null;
  const to = whereTo(ctx, unit, rules, plan);
  if (!to || plan.kind === "shelter") return to;
  // Out of a big blow's way: not back into it before it has landed.
  const next = towards(body.pos, to, 0.3);
  const into = coming.some((d) => !wayOut(ctx, body.pos, d) && wayOut(ctx, next, d));
  return into ? null : to;
}

/** Keeps a raised shield up, turned to the blow, until it has landed. True while it is up. */
function holdShield(ctx: BrawlCtx, unit: Unit, coming: Danger[]): boolean {
  const body = bodyOf(ctx.s, unit.id);
  if (!body.move || !brawlMove(ctx.content, body.move.id).brace) return false;
  const danger = coming[0];
  if (danger) {
    body.angle = angleTo(body.pos, danger.body.pos);
    body.move.endsAt = Math.max(body.move.endsAt, ctx.s.time + danger.left + 0.2);
  }
  return true;
}

function planIsOver(ctx: BrawlCtx, unit: Unit): boolean {
  const { plan } = bodyOf(ctx.s, unit.id);
  if (!plan) return true;
  const gone = (id?: string) => id !== undefined && ctx.s.combat.units[id]?.downed;
  return Boolean(gone(plan.on) || gone(plan.foe));
}

function think(ctx: BrawlCtx, unit: Unit, rules: BrawlCompanion, coming: Danger[]): void {
  const { s, content } = ctx;
  const { minds } = content.brawl;
  const body = bodyOf(s, unit.id);
  const before = body.plan;
  const choices = [
    ...inDanger(ctx, unit, rules, coming),
    ...shelterOthers(ctx, unit, rules, coming),
  ];
  // In a long spell, only a big blow is worth thinking about.
  if (!longCast(content, s, unit.id)) {
    choices.push(
      ...coverCaster(ctx, unit, rules),
      ...healSomebody(ctx, unit, rules),
      ...castBig(ctx, unit, rules, coming),
      ...fightSomebody(ctx, unit, rules),
      ...supportSomebody(ctx, unit, rules),
    );
  }
  let best: Choice | undefined;
  let bestScore = 0;
  for (const c of choices) {
    let score = c.score + ctx.rng.next() * minds.wander;
    if (before && before.kind === c.plan.kind && before.on === c.plan.on) score += minds.commit;
    if (!best || score > bestScore) [best, bestScore] = [c, score];
  }
  if (!best) {
    if (!body.move) body.plan = null;
    return;
  }
  const changed = !before || before.kind !== best.plan.kind || before.on !== best.plan.on;
  body.plan = best.plan;
  body.target = best.plan.foe ?? null;
  if (!changed) return;
  // Its own side of the fight is clear, and it goes to help the others.
  const cleared =
    before?.kind === "fight" &&
    best.plan.kind === "support" &&
    monsters(s).every((m) => distance(bodyOf(s, m.id).pos, body.pos) > minds.secondFront);
  const line = cleared && rules.lines.done ? "done" : best.line;
  if (line && maySay(ctx, unit, line, best.urgent))
    say(ctx, unit, line, rules.lines[line], best.ally ? { ally: best.ally } : {});
}

/** A big blow is about to land here: get out, or behind a shield when that is nearer. */
function inDanger(ctx: BrawlCtx, unit: Unit, rules: BrawlCompanion, coming: Danger[]): Choice[] {
  const { s, content } = ctx;
  const body = bodyOf(s, unit.id);
  const cast = longCast(content, s, unit.id);
  return coming.flatMap((danger): Choice[] => {
    const out = wayOut(ctx, body.pos, danger);
    if (!out) return [];
    const exit = distance(body.pos, out);
    const choices: Choice[] = [];
    for (const by of characters(s)) {
      const shield = shieldOf(ctx, by);
      if (by.id === unit.id || !shield) continue;
      const bearer = bodyOf(s, by.id);
      const place = bearer.plan?.spot ?? bearer.pos;
      const behind = add(place, scale(fromAngle(angleTo(danger.body.pos, place)), 0.95));
      const safe = behindShield(shield, place, danger.body.pos, body.pos);
      const way = safe ? 0 : distance(body.pos, behind);
      if (way / rules.speed > danger.left) continue;
      // A caster behind a shield can go on with the spell.
      if (cast && safe) return [];
      // Company is worth a few steps more.
      if (way <= exit + 1.2)
        choices.push({
          plan: { kind: "regroup", on: by.id, spot: safe ? body.pos : behind },
          score: 4,
          line: "regroup",
          urgent: true,
        });
    }
    // A spell that lands first is worth finishing, and there is time to run until there is not.
    if (cast && (cast.left < danger.left - 0.2 || danger.left > exit / rules.speed + 0.6))
      return [];
    choices.push({ plan: { kind: "evade", on: danger.by.id, spot: out }, score: 3.5 });
    return choices;
  });
}

/** The nearest place out of a big blow's way, or null when it does not reach here. */
export function wayOut(
  ctx: Pick<BrawlCtx, "s" | "content">,
  from: Vec,
  danger: Pick<Danger, "body" | "move">,
): Vec | null {
  const { shape } = danger.move;
  if (shape.type !== "circle" && shape.type !== "spot") return null;
  const { radius } = shape;
  const middle =
    shape.type === "spot" ? (danger.body.move?.at ?? danger.body.pos) : danger.body.pos;
  if (distance(from, middle) > radius + 0.4) return null;
  const { bodyRadius } = ctx.content.brawl;
  const { arena } = ctx.s.combat;
  const straight = angleTo(middle, from);
  let best: Vec | null = null;
  for (let i = 0; i < 16; i++) {
    const angle = straight + (i * Math.PI) / 8;
    const wanted = add(middle, scale(fromAngle(angle), radius + 0.7));
    const p = standable(arena, wanted, bodyRadius);
    if (distance(p, middle) <= radius + 0.3) continue;
    if (!best || distance(from, p) < distance(from, best)) best = p;
  }
  return best;
}

/** The shield somebody holds up or is about to. */
function shieldOf(ctx: BrawlCtx, unit: Unit) {
  const { move, plan } = bodyOf(ctx.s, unit.id);
  const raised = move && brawlMove(ctx.content, move.id).brace;
  if (raised) return raised;
  const rules = companionRules(ctx.content, unit);
  return plan?.kind === "shelter" && rules?.brace
    ? brawlMove(ctx.content, rules.brace).brace
    : undefined;
}

/** A big blow is coming and others would have trouble getting out: hold the shield for them. */
function shelterOthers(
  ctx: BrawlCtx,
  unit: Unit,
  rules: BrawlCompanion,
  coming: Danger[],
): Choice[] {
  const { s, content } = ctx;
  if (!rules.brace) return [];
  const body = bodyOf(s, unit.id);
  return coming.flatMap((danger): Choice[] => {
    let need = 0;
    let neediest: { unit: Unit; need: number } | undefined;
    for (const ally of characters(s)) {
      if (ally.id === unit.id) continue;
      const { pos } = bodyOf(s, ally.id);
      const out = wayOut(ctx, pos, danger);
      if (!out) continue;
      const speed = companionRules(content, ally)?.speed ?? content.brawl.player.speed;
      const cast = longCast(content, s, ally.id);
      // How much of the time left it takes to run, and how much this one would hurt.
      const hurry = Math.min(1, distance(pos, out) / speed / Math.max(0.1, danger.left));
      const frail = 1 - ally.hp / ally.maxHp;
      const own = cast ? 1.2 : 0.2 + hurry * 0.8 + frail * 0.5;
      need += own;
      if (!neediest || own > neediest.need) neediest = { unit: ally, need: own };
    }
    if (!neediest || need < 0.9) return [];
    const { pos } = bodyOf(s, neediest.unit.id);
    const place = longCast(content, s, neediest.unit.id)
      ? towards(pos, danger.body.pos, 1.1)
      : // Not a caster: they can come. Meet them half way.
        scale(add(body.pos, pos), 0.5);
    const spot = standable(s.combat.arena, place, content.brawl.bodyRadius);
    const before = body.plan;
    // Once called, the place no longer moves: the others are running to it.
    const kept = before?.kind === "shelter" && before.spot ? before.spot : spot;
    if (distance(body.pos, kept) / rules.speed > danger.left - 0.2) return [];
    return [
      {
        plan: { kind: "shelter", on: danger.by.id, spot: kept },
        score: 4.5,
        line: "shelter",
        urgent: true,
      },
    ];
  });
}

/** Somebody is in a long spell: keep the enemies off them. */
function coverCaster(ctx: BrawlCtx, unit: Unit, rules: BrawlCompanion): Choice[] {
  const { s, content } = ctx;
  if (rules.weights.cover <= 0) return [];
  const body = bodyOf(s, unit.id);
  return characters(s).flatMap((ally): Choice[] => {
    const cast = ally.id === unit.id ? null : longCast(content, s, ally.id);
    if (!cast || cast.left < 1) return [];
    const { pos } = bodyOf(s, ally.id);
    const after = hunters(s, ally.id);
    const others = characters(s).filter((c) => {
      const p = bodyOf(s, c.id).plan;
      return c.id !== unit.id && p?.kind === "cover" && p.on === ally.id;
    }).length;
    const score =
      rules.weights.cover * (0.75 + 0.35 * Math.min(3, after.length)) -
      others * 0.35 -
      distance(body.pos, pos) / 20;
    const foe = nearest(ctx, pos, after) ?? nearest(ctx, pos, monsters(s));
    if (!foe) return [];
    const from = bodyOf(s, foe.id).pos;
    const spot = isFront(rules) ? towards(pos, from, 1.3) : beside(ctx, unit, pos, from);
    return [
      {
        plan: { kind: "cover", on: ally.id, foe: foe.id, spot },
        score,
        line: "cover",
        ally,
      },
    ];
  });
}

/** Next to somebody, on this one's own side, a little back from the enemy. */
function beside(ctx: BrawlCtx, unit: Unit, ally: Vec, foe: Vec): Vec {
  const front = angleTo(ally, foe);
  const mine = angleTo(ally, bodyOf(ctx.s, unit.id).pos);
  const side = Math.sin(mine - front) >= 0 ? 1 : -1;
  return add(ally, scale(fromAngle(front + side * 1.9), 1.5));
}

function healSomebody(ctx: BrawlCtx, unit: Unit, rules: BrawlCompanion): Choice[] {
  const { s } = ctx;
  if (!rules.heal || !isReady(s, bodyOf(s, unit.id), rules.heal)) return [];
  return characters(s).flatMap((ally): Choice[] => {
    const share = ally.hp / ally.maxHp;
    if (share > 0.7) return [];
    return [
      {
        plan: { kind: "heal", on: ally.id },
        score: rules.weights.heal * (1.9 - share),
        line: "heal",
        ally,
      },
    ];
  });
}

/** A long spell is worth it when it catches enough of them and nobody is on the caster yet. */
function castBig(ctx: BrawlCtx, unit: Unit, rules: BrawlCompanion, coming: Danger[]): Choice[] {
  const { s, content } = ctx;
  if (!rules.big || !isReady(s, bodyOf(s, unit.id), rules.big) || coming.length > 0) return [];
  const move = brawlMove(content, rules.big);
  const best = bestSpot(ctx, unit, move);
  if (!move.long || !best || best.count < move.long.targets) return [];
  // Somebody has to be there to keep them off.
  const { pos } = bodyOf(s, unit.id);
  const guards = characters(s).filter(
    (c) => c.id !== unit.id && distance(bodyOf(s, c.id).pos, pos) < 6,
  ).length;
  if (guards === 0) return [];
  const score = 0.95 + 0.2 * (best.count - move.long.targets) - 0.35 * hunters(s, unit.id).length;
  return [{ plan: { kind: "big", on: unit.id, spot: best.at }, score }];
}

/** Take on an enemy; rather one that nobody holds, for those who like the front. */
function fightSomebody(ctx: BrawlCtx, unit: Unit, rules: BrawlCompanion): Choice[] {
  const { s, content } = ctx;
  const { minds } = content.brawl;
  const player = leader(s);
  const body = bodyOf(s, unit.id);
  const foes = monsters(s);
  return foes.map((foe): Choice => {
    const { pos } = bodyOf(s, foe.id);
    const company = foes.filter((f) => distance(bodyOf(s, f.id).pos, pos) < 2.5).length - 1;
    const far = player ? distance(bodyOf(s, player.id).pos, pos) : 0;
    const taken = characters(s).filter(
      (c) =>
        c.id !== unit.id &&
        c.role !== "leader" &&
        isFrontUnit(ctx, c) &&
        bodyOf(s, c.id).target === foe.id,
    ).length;
    const open = far > minds.secondFront;
    const score =
      0.35 +
      rules.weights.front * (0.35 + (open ? 0.35 : 0) + 0.12 * Math.min(3, company)) -
      taken * 0.3 -
      distance(body.pos, pos) / 14;
    const second = open && company >= 1 && rules.weights.front >= 0.5;
    return {
      plan: { kind: "fight", on: foe.id, foe: foe.id },
      score,
      ...(second ? { line: "front" as const } : {}),
    };
  });
}

const isFrontUnit = (ctx: BrawlCtx, unit: Unit): boolean => {
  const rules = companionRules(ctx.content, unit);
  return rules !== undefined && isFront(rules);
};

/** Stand by an ally who has enemies on them, and strike at those. The more there are, the more it matters. */
function supportSomebody(ctx: BrawlCtx, unit: Unit, rules: BrawlCompanion): Choice[] {
  const { s, content } = ctx;
  if (rules.weights.support <= 0) return [];
  const { outnumbered } = content.brawl.minds;
  const body = bodyOf(s, unit.id);
  return characters(s).flatMap((ally): Choice[] => {
    if (ally.id === unit.id) return [];
    const { pos } = bodyOf(s, ally.id);
    const after = hunters(s, ally.id);
    const foe = nearest(ctx, pos, after);
    if (!foe) return [];
    const others = characters(s).filter((c) => {
      const p = bodyOf(s, c.id).plan;
      return c.id !== unit.id && p?.kind === "support" && p.on === ally.id;
    }).length;
    const share = ally.hp / ally.maxHp;
    const many = after.length >= outnumbered;
    const score =
      rules.weights.support *
        (0.45 + 0.18 * Math.min(4, after.length) + (many ? 0.15 : 0) + (1 - share) * 0.4) -
      others * 0.3 -
      distance(body.pos, pos) / 20;
    return [
      {
        plan: { kind: "support", on: ally.id, foe: foe.id },
        score,
        ...(many ? { line: "help" as const, ally } : {}),
      },
    ];
  });
}

function nearest(ctx: BrawlCtx, to: Vec, units: Unit[]): Unit | undefined {
  let best: { unit: Unit; away: number } | undefined;
  for (const unit of units) {
    const away = distance(bodyOf(ctx.s, unit.id).pos, to);
    if (!best || away < best.away) best = { unit, away };
  }
  return best?.unit;
}

/** Lands the one blow it promised: an answer to the player, or an opening for them. True when it struck. */
function followOrder(ctx: BrawlCtx, unit: Unit): boolean {
  const { s, content } = ctx;
  const body = bodyOf(s, unit.id);
  const { order } = body;
  if (!order) return false;
  const target = s.combat.units[order.target];
  if (!target || target.downed || s.time > order.until) {
    body.order = null;
    return false;
  }
  if (s.time < order.from) return false;
  const move = brawlMove(content, order.move);
  const { pos } = bodyOf(s, target.id);
  if (distance(body.pos, pos) > reachOf(move) || wallBetween(s.combat.arena, body.pos, pos))
    return false;
  startMove(ctx, unit, move.id, { target });
  body.nextAt = s.time + move.windup + move.recover + 0.4;
  if (order.kind === "answer") body.order = null;
  // An opening stays on the books until its blow has landed.
  else order.until = s.time + move.windup + 0.1;
  return true;
}

/** Starts what the plan calls for, if it is time and the place is right. True when it did. */
function act(ctx: BrawlCtx, unit: Unit, rules: BrawlCompanion, plan: BrawlPlan): boolean {
  const { s, content } = ctx;
  const body = bodyOf(s, unit.id);
  const on = s.combat.units[plan.on];

  if (plan.kind === "shelter" && rules.brace && plan.spot) {
    const [danger] = dangers(content, s, unit.team);
    if (!danger) return false;
    if (distance(body.pos, plan.spot) > 0.2 && danger.left > 0.4) return false;
    startMove(ctx, unit, rules.brace, { angle: angleTo(body.pos, danger.body.pos) });
    return true;
  }
  if (plan.kind === "big" && rules.big && plan.spot) {
    startMove(ctx, unit, rules.big, { at: plan.spot });
    return true;
  }
  if (plan.kind === "heal" && rules.heal && on) {
    const patient = bodyOf(s, on.id).pos;
    if (distance(body.pos, patient) > reachOf(brawlMove(content, rules.heal))) return false;
    startMove(ctx, unit, rules.heal, { target: on });
    return true;
  }
  const foe = strikeable(ctx, unit, rules, plan);
  if (!foe || s.time < body.nextAt) return false;
  startMove(ctx, unit, rules.attack, { target: foe });
  body.nextAt = s.time + rules.every * (0.9 + ctx.rng.next() * 0.2);
  return true;
}

/** The enemy of the plan if it can be struck from here, else another one that can. */
function strikeable(
  ctx: BrawlCtx,
  unit: Unit,
  rules: BrawlCompanion,
  plan: BrawlPlan,
): Unit | undefined {
  const { s, content } = ctx;
  const { pos } = bodyOf(s, unit.id);
  const reach = reachOf(brawlMove(content, rules.attack));
  const near = monsters(s).filter((m) => {
    const p = bodyOf(s, m.id).pos;
    return distance(pos, p) <= reach && !wallBetween(s.combat.arena, pos, p);
  });
  return near.find((m) => m.id === plan.foe) ?? nearest(ctx, pos, near);
}

const walkTo = (from: Vec, to: Vec | undefined, near: number): Vec | null =>
  to && distance(from, to) > near ? to : null;

function whereTo(ctx: BrawlCtx, unit: Unit, rules: BrawlCompanion, plan: BrawlPlan): Vec | null {
  const { s } = ctx;
  const body = bodyOf(s, unit.id);
  // An opening takes it to its target first.
  const goal = body.order && s.combat.units[body.order.target];
  if (goal && !goal.downed && isFront(rules)) return bodyOf(s, goal.id).pos;
  if (plan.kind === "shelter" || plan.kind === "cover") return walkTo(body.pos, plan.spot, 0.25);
  if (plan.kind === "heal") return bodyOf(s, plan.on).pos;
  const foe = plan.foe ? s.combat.units[plan.foe] : undefined;
  if (!foe || foe.downed) return null;
  const { pos } = bodyOf(s, foe.id);
  const away = distance(body.pos, pos);
  body.angle = angleTo(body.pos, pos);
  if (isFront(rules)) return away > rules.distance ? pos : null;

  // From afar: keep the distance, step back from whoever comes close, stay near the ally helped.
  const close = nearest(ctx, body.pos, monsters(s));
  if (close) {
    const from = bodyOf(s, close.id).pos;
    if (distance(from, body.pos) < Math.min(2.2, rules.distance * 0.5)) {
      const back = add(body.pos, scale(fromAngle(angleTo(from, body.pos)), 1.5));
      return standable(s.combat.arena, back, ctx.content.brawl.bodyRadius);
    }
  }
  if (wallBetween(s.combat.arena, body.pos, pos) || away > rules.distance + 1) return pos;
  if (plan.kind === "support") {
    const ally = bodyOf(s, plan.on).pos;
    if (distance(ally, body.pos) > rules.distance) return ally;
  }
  return null;
}

/**
 * Now and then a companion opens an enemy for the player: the one the player
 * is fighting, when a skill of the player's pays off on what it can lay.
 */
export function offerOpening(ctx: BrawlCtx): void {
  const { s, content } = ctx;
  const player = leader(s);
  if (!player || player.downed || s.time < s.openingReadyAt) return;
  const { target: aimed, pos } = bodyOf(s, player.id);
  const target = aimed ? s.combat.units[aimed] : undefined;
  if (!target || target.downed) return;
  const place = bodyOf(s, target.id).pos;
  if (distance(place, pos) > 3) return;
  const wanted = leaderPayoffs(content, s).flatMap((p) => p.statuses);
  for (const unit of characters(s)) {
    const body = bodyOf(s, unit.id);
    const rule = companionRules(content, unit)?.opens.find((o) => wanted.includes(o.status));
    if (!rule || body.order || isBusy(s, unit, body) || distance(body.pos, place) > 4) continue;
    if (body.plan && !["fight", "support"].includes(body.plan.kind)) continue;
    body.order = {
      kind: "opening",
      move: rule.move,
      target: target.id,
      from: s.time,
      until: s.time + 3,
    };
    s.openingReadyAt = s.time + content.brawl.openings.every;
    return;
  }
}
