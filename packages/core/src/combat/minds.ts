/**
 * How companions think. Nothing here is a scene: a few times a second each
 * companion scores everything it could do by what is happening (who is after
 * whom, who is in a long spell, what big blow is coming, which enemies nobody
 * holds) and by what matters to it (`weights` in combat.json), and does what
 * scores best. It says so when it takes something on. Since each of them sees
 * what the others are about, a guard round a spellcaster, a second front or a
 * huddle behind a shield come out of the same few rules.
 */
import type { Companion, CompanionLine, Content, Move } from "@dungeonsurge/content";
import {
  add,
  angleTo,
  distance,
  fromAngle,
  scale,
  towards,
  turnBetween,
  type Vec,
} from "../space.ts";
import { heading, standable, wallBetween } from "./arena.ts";
import {
  bodyOf,
  characters,
  companionRules,
  hunters,
  isBusy,
  isReady,
  leader,
  longCast,
  threats,
  moveOf,
  plainAttack,
  skillsFor,
  type Ctx,
} from "./context.ts";
import { goesTooFar, rushesTooFar, stepsFromPlayer } from "./leash.ts";
import { isBig, onBadGround, perils, roundPerils, safePlace, type Peril } from "./peril.ts";
import { bestSpot, startMove, stopMove } from "./moves.ts";
import { behindShield, reachOf } from "./reach.ts";
import { linesOf, maySay, say, statusLines } from "./talk.ts";
import type { Body, Plan, Unit } from "./types.ts";

interface Choice {
  plan: Plan;
  score: number;
  /** What to say when taking it on. */
  line?: CompanionLine;
  /** Worth interrupting whoever is talking. */
  urgent?: boolean;
}

/** Stands in the front line: likes to fight at arm's length. */
const isFront = (rules: Companion): boolean => rules.distance < 2;

/** How a companion behaves with the weapon it holds: never farther away than it can strike. */
function rulesOf(content: Content, unit: Unit): Companion | undefined {
  const rules = companionRules(content, unit);
  if (!rules) return undefined;
  const reach = reachOf(moveOf(content, unit, plainAttack(rules, unit)));
  return { ...rules, distance: Math.min(rules.distance, reach * 0.8) };
}

/** Thinks when it is time to, acts when it can, and returns where it wants to walk (null: stay). */
export function playCompanion(ctx: Ctx, unit: Unit): Vec | null {
  const { s, content } = ctx;
  const rules = rulesOf(content, unit);
  if (!rules) return null;
  const body = bodyOf(s, unit.id);
  const blows = perils(ctx, unit.team);

  if (holdShield(ctx, unit, blows)) return null;
  const minded = blows.filter((b) => heeds(ctx, unit, b));
  const coming = minded.filter((b) => b.hits(body.pos));
  const surprised =
    coming.length > 0 &&
    !["evade", "regroup", "shelter"].includes(body.plan?.kind ?? "") &&
    body.thinkAt - s.time < content.combat.minds.thinkSeconds - 0.1;
  if (s.time >= body.thinkAt || surprised || planIsOver(ctx, unit, blows, coming)) {
    body.thinkAt = s.time + content.combat.minds.thinkSeconds;
    think(ctx, unit, rules, { blows, minded, coming });
  }
  const { plan } = body;
  // Caught in the open, it drops what it is doing.
  if (plan && (plan.kind === "evade" || plan.kind === "regroup") && dropsMove(ctx, unit, coming))
    stopMove(ctx, unit);
  if (isBusy(s, unit, body)) return null;
  if (body.next) {
    const [first, ...rest] = body.next.moves;
    const target = s.units[body.next.target];
    body.next = null;
    if (first && target && !target.downed && plan?.kind !== "evade" && plan?.kind !== "regroup") {
      startMove(ctx, unit, first, { target }, rest);
      return null;
    }
  }
  if (plan?.kind === "evade" || plan?.kind === "regroup") return walkTo(body.pos, plan.spot, 0.15);

  if (followOrder(ctx, unit)) return null;
  if (!plan) return null;
  const { leash } = content.combat.minds;
  // Too far from the player to strike at anybody on the way back.
  if (plan.kind === "follow" && stepsFromPlayer(ctx, body.pos) > leash)
    return bodyOf(s, plan.on).pos;
  if (act(ctx, unit, rules, plan)) return null;
  const to = whereTo(ctx, unit, rules, plan);
  if (!to || plan.kind === "shelter") return to;
  if (plan.kind !== "follow" && stepsFromPlayer(ctx, body.pos) >= leash) {
    // At the end of the leash: no farther, whichever way round the walls it goes.
    const way = heading(s.arena, body.pos, to, content.combat.bodyRadius);
    if (goesTooFar(ctx, body.pos, add(body.pos, scale(way, 0.5)))) return null;
  }
  // Out of a blow's way: not back into it before it has landed. And not across bad ground.
  const way = heading(s.arena, body.pos, to, content.combat.bodyRadius);
  return roundPerils(ctx, unit, way, to, minded);
}

/** A number between 0 and 1 that is the same whenever the same one looks at the same blow. */
const chanceOf = (unit: Unit, { by, since }: Peril): number => {
  const seed = [...unit.id, ...by.id].reduce((n, c) => n * 31 + c.charCodeAt(0), since * 50);
  const n = Math.sin(seed * 12.9898) * 43758.5453;
  return n - Math.floor(n);
};

/** Whether a companion minds a blow: big ones always, of the others some, once it is clear where they go. */
function heeds({ content }: Ctx, unit: Unit, blow: Peril): boolean {
  if (isBig(content, blow)) return true;
  const { react, plain, skills } = content.combat.minds.sidestep;
  if (blow.settled < react) return false;
  const usual = blow.by.strike === blow.move.id;
  return chanceOf(unit, blow) < (usual ? plain : skills);
}

/** Whether it gives up what it is in the middle of to get away. A blow about to land is finished first, and a healing word unless what comes is big. */
function dropsMove({ s, content }: Ctx, unit: Unit, coming: Peril[]): boolean {
  const { move } = bodyOf(s, unit.id);
  if (!move || move.struck) return false;
  if (coming.some((b) => isBig(content, b))) return true;
  return (
    coming.length > 0 &&
    move.hitsAt - s.time > 0.2 &&
    moveOf(content, unit, move.id).side !== "allies"
  );
}

/** Seconds a shield stays up at most, but for big blows. */
const HOLDS_SHIELD = 2;
/** Before a smaller blow the shield goes up this shortly before it falls: whom it is for may still move. */
const RAISES = 0.35;
/** Closer to an ally than this, whoever strikes them leaves no room to step in between. */
const STEPS_IN = 1.8;

/** Keeps a raised shield up, turned to the blow, until it has landed. True while it is up. */
function holdShield(ctx: Ctx, unit: Unit, blows: Peril[]): boolean {
  const { s, content } = ctx;
  const body = bodyOf(s, unit.id);
  const brace = body.move && moveOf(content, unit, body.move.id).brace;
  if (!body.move || !brace) return false;
  const tired = s.time - body.move.startedAt > HOLDS_SHIELD;
  /** Somebody else behind it would be struck. */
  const serves = (b: Peril): boolean =>
    characters(s).some((c) => {
      const { pos } = bodyOf(s, c.id);
      return c.id !== unit.id && b.hits(pos) && behindShield(brace, body.pos, b.from, pos, b.above);
    });
  const [blow] = blows
    .filter((b) => isBig(content, b) || (!tired && b.left < 1 && serves(b)))
    .sort((a, b) => a.left - b.left);
  if (blow) {
    if (distance(body.pos, blow.from) > 0.2) body.angle = angleTo(body.pos, blow.from);
    // A rush takes a moment to arrive.
    const after = blow.move.shape.type === "dash" ? 0.45 : 0.1;
    body.move.endsAt = Math.max(body.move.endsAt, s.time + blow.left + after);
  }
  return true;
}

function planIsOver(ctx: Ctx, unit: Unit, blows: Peril[], coming: Peril[]): boolean {
  const { s } = ctx;
  const { plan, pos } = bodyOf(s, unit.id);
  if (!plan) return true;
  if (plan.kind === "shelter") return !blows.some((b) => b.by.id === plan.on);
  // Out of it: back to the fight.
  if (plan.kind === "evade") return coming.length === 0 && !onBadGround(ctx, unit.team, pos);
  const gone = (id?: string) =>
    id !== undefined &&
    (ctx.s.units[id]?.downed || ctx.s.bodies[id]?.aloft || ctx.s.bodies[id]?.fallen);
  return Boolean(gone(plan.on) || gone(plan.foe));
}

/** The blows on their way: all of them, those it minds, and those that would strike it where it stands. */
interface Blows {
  blows: Peril[];
  minded: Peril[];
  coming: Peril[];
}

function think(ctx: Ctx, unit: Unit, rules: Companion, danger: Blows): void {
  const { s, content } = ctx;
  const { minds } = content.combat;
  const body = bodyOf(s, unit.id);
  const before = body.plan;
  const choices = [...inDanger(ctx, unit, danger), ...shelterOthers(ctx, unit, danger.blows)];
  // In a long spell, only a big blow is worth thinking about.
  if (!longCast(content, s, unit.id)) {
    choices.push(
      ...keepUp(ctx, unit, rules),
      ...coverCaster(ctx, unit, rules),
      ...helpSomebody(ctx, unit, rules),
      ...castLong(ctx, unit, danger.blows),
      ...fightSomebody(ctx, unit, rules),
      ...supportSomebody(ctx, unit, rules),
      ...withdraw(ctx, unit),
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
    threats(s).every((m) => distance(bodyOf(s, m.id).pos, body.pos) > minds.secondFront);
  const about = s.units[best.plan.on];
  const line = cleared && linesOf(ctx, unit, "done", about) ? "done" : best.line;
  if (line && maySay(ctx, unit, line, best.urgent))
    say(ctx, unit, line, linesOf(ctx, unit, line, about));
}

/**
 * The player's character is far away: whatever happens here, go to them. With
 * nothing better to do, stay near them.
 */
function keepUp(ctx: Ctx, unit: Unit, rules: Companion): Choice[] {
  const { s, content } = ctx;
  const player = leader(s);
  if (!player || player.downed) return [];
  const body = bodyOf(s, unit.id);
  const { leash } = content.combat.minds;
  const enough = body.plan?.kind === "follow" ? leash / 2 : leash;
  const plan: Plan = { kind: "follow", on: player.id };
  if (stepsFromPlayer(ctx, body.pos) > enough) return [{ plan, score: 3 }];
  return threats(s).some((foe) => mayTakeOn(ctx, unit, rules, foe)) ? [] : [{ plan, score: 0 }];
}

/**
 * Whether an enemy is near enough to the player's character to go for: where
 * one would stand to strike it is within `takeOn` steps of them. The enemy
 * already fought is only let go once that is beyond the `leash`.
 */
function mayTakeOn(ctx: Ctx, unit: Unit, rules: Companion, foe: Unit): boolean {
  const { s, content } = ctx;
  const { leash, takeOn } = content.combat.minds;
  const held = bodyOf(s, unit.id).plan?.foe === foe.id;
  return stepsFromPlayer(ctx, bodyOf(s, foe.id).pos) - rules.distance <= (held ? leash : takeOn);
}

/** Blows are about to land here, or the ground does harm: get out, or behind a shield when that is nearer. */
function inDanger(ctx: Ctx, unit: Unit, { minded, coming }: Blows): Choice[] {
  const { s, content } = ctx;
  const body = bodyOf(s, unit.id);
  const cast = longCast(content, s, unit.id);
  const choices: Choice[] = [];
  /** What no shield keeps off. */
  const open: Peril[] = [];
  const out = coming.length > 0 ? safePlace(ctx, unit, minded) : null;
  const exit = out ? distance(body.pos, out) : Infinity;
  for (const blow of coming) {
    let covered = false;
    for (const by of characters(s)) {
      const shield = shieldOf(ctx, by);
      if (by.id === unit.id || !shield) continue;
      const bearer = bodyOf(s, by.id);
      const raised = bearer.move && moveOf(content, by, bearer.move.id).brace;
      const place = (!raised && bearer.plan?.spot) || bearer.pos;
      const behind = add(place, scale(fromAngle(angleTo(blow.from, place)), 0.95));
      const safe = behindShield(shield, place, blow.from, body.pos, blow.above);
      if (safe) covered = true;
      const way = safe ? 0 : distance(body.pos, behind);
      if (!safe && way / unit.speed > blow.left) continue;
      // Company is worth a few steps more. Behind the shield, a smaller blow is nothing to stop for.
      if (way <= exit + 1.2 && (!safe || isBig(content, blow)) && !cast)
        choices.push({
          plan: { kind: "regroup", on: by.id, spot: safe ? body.pos : behind },
          score: 4,
          line: "regroup",
          urgent: true,
        });
    }
    if (!covered) open.push(blow);
  }
  const [first] = open.sort((a, b) => a.left - b.left);
  if (!first) {
    if (coming.length === 0 && !cast && onBadGround(ctx, unit.team, body.pos)) {
      const clear = safePlace(ctx, unit, minded);
      if (clear) choices.push({ plan: { kind: "evade", on: unit.id, spot: clear }, score: 2.2 });
    }
    return choices;
  }
  if (!out) return choices;
  const big = open.some((b) => isBig(content, b));
  const takes = exit / unit.speed;
  // Too late to get away from a small one: it goes on with what it does.
  if (!big && (cast || takes > first.left + 0.15)) return choices;
  // A spell that lands first is worth finishing, and there is time to run until there is not.
  if (cast && (cast.left < first.left - 0.2 || first.left > takes + 0.6)) return choices;
  choices.push({ plan: { kind: "evade", on: first.by.id, spot: out }, score: big ? 3.5 : 3 });
  return choices;
}

/** Badly hurt, with enemies after it: back to the player's character, on the far side from them. */
function withdraw(ctx: Ctx, unit: Unit): Choice[] {
  const { s, content } = ctx;
  const player = leader(s);
  if (!player || player.downed) return [];
  if (unit.hp >= unit.maxHp * content.combat.minds.hurtBelow) return [];
  const { pos } = bodyOf(s, unit.id);
  const foe = nearest(ctx, pos, hunters(s, unit.id));
  if (!foe) return [];
  const at = bodyOf(s, player.id).pos;
  const spot = add(at, scale(fromAngle(angleTo(bodyOf(s, foe.id).pos, at)), 1.6));
  return [
    {
      plan: {
        kind: "withdraw",
        on: player.id,
        spot: standable(s.arena, spot, content.combat.bodyRadius),
      },
      score: 1.9,
    },
  ];
}

/** The shield somebody holds up or is about to. */
function shieldOf(ctx: Ctx, unit: Unit): Move["brace"] {
  const { move, plan } = bodyOf(ctx.s, unit.id);
  const raised = move && moveOf(ctx.content, unit, move.id).brace;
  if (raised) return raised;
  return plan?.kind === "shelter" && plan.skill
    ? moveOf(ctx.content, unit, plan.skill).brace
    : undefined;
}

/**
 * A blow is coming that others would have trouble getting away from: hold the
 * shield for them. For a big one they come to it; before a smaller one it
 * steps in front of whom it would hurt most, the player's character first.
 */
function shelterOthers(ctx: Ctx, unit: Unit, blows: Peril[]): Choice[] {
  const { s, content } = ctx;
  const [shield] = skillsFor(content, unit, "shelter");
  if (!shield) return [];
  const body = bodyOf(s, unit.id);
  const ready = isReady(s, body, shield.id);
  return blows.flatMap((blow): Choice[] => {
    const big = isBig(content, blow);
    if (!big && !ready) return [];
    let need = 0;
    let neediest: { unit: Unit; need: number } | undefined;
    for (const ally of characters(s)) {
      if (ally.id === unit.id) continue;
      const { pos } = bodyOf(s, ally.id);
      if (!blow.hits(pos)) continue;
      if (!big && !blow.above && distance(pos, blow.from) < STEPS_IN) continue;
      const cast = longCast(content, s, ally.id);
      const frail = 1 - ally.hp / ally.maxHp;
      let own: number;
      if (big) {
        // How much of the time left it takes to run, and how much this one would hurt.
        const out = safePlace(ctx, ally, [blow]);
        const takes = out ? distance(pos, out) / ally.speed : Infinity;
        own = cast ? 1.2 : 0.2 + Math.min(1, takes / Math.max(0.1, blow.left)) * 0.8 + frail * 0.5;
      } else {
        const matters = ally.role === "leader" ? 0.7 : cast ? 0.6 : 0.35;
        own = matters * blow.move.power * (1 + frail);
      }
      need += own;
      if (!neediest || own > neediest.need) neediest = { unit: ally, need: own };
    }
    if (!neediest || need < (big ? 0.9 : content.combat.minds.shelter)) return [];
    const { pos } = bodyOf(s, neediest.unit.id);
    const infront = towards(pos, blow.from, Math.min(1.1, distance(pos, blow.from) * 0.6));
    const place =
      !big || longCast(content, s, neediest.unit.id)
        ? infront
        : // Not a caster: they can come. Meet them half way.
          scale(add(body.pos, pos), 0.5);
    const spot = standable(s.arena, place, content.combat.bodyRadius);
    const before = body.plan;
    // Once called, the place no longer moves: the others are running to it.
    const called = before?.kind === "shelter" && before.on === blow.by.id;
    const kept = big && called && before.spot ? before.spot : spot;
    if (distance(body.pos, kept) / unit.speed > blow.left - 0.2) return [];
    return [
      {
        plan: { kind: "shelter", on: blow.by.id, spot: kept, skill: shield.id },
        score: big ? 4.5 : 3.2 + Math.min(1, need / 3),
        line: "shelter",
        urgent: true,
      },
    ];
  });
}

/** Somebody is in a long spell: keep the enemies off them. */
function coverCaster(ctx: Ctx, unit: Unit, rules: Companion): Choice[] {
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
    const foe = nearest(ctx, pos, after) ?? nearest(ctx, pos, threats(s));
    if (!foe) return [];
    const from = bodyOf(s, foe.id).pos;
    const spot = isFront(rules) ? towards(pos, from, 1.3) : beside(ctx, unit, pos, from);
    return [
      {
        plan: { kind: "cover", on: ally.id, foe: foe.id, spot },
        score,
        line: "cover",
      },
    ];
  });
}

/** Next to somebody, on this one's own side, a little back from the enemy. */
function beside(ctx: Ctx, unit: Unit, ally: Vec, foe: Vec): Vec {
  const front = angleTo(ally, foe);
  const mine = angleTo(ally, bodyOf(ctx.s, unit.id).pos);
  const side = Math.sin(mine - front) >= 0 ? 1 : -1;
  return add(ally, scale(fromAngle(front + side * 1.9), 1.5));
}

/**
 * Somebody is hurt, suffers from something, or fights without what this one
 * can give them: help them, the worst off first.
 */
function helpSomebody(ctx: Ctx, unit: Unit, rules: Companion): Choice[] {
  const { s, content } = ctx;
  const body = bodyOf(s, unit.id);
  const here = characters(s);
  const ready = <T extends { id: string }>(skills: T[]) =>
    skills.filter(({ id }) => isReady(s, body, id));
  const help = (on: Unit, skill: string, score: number): Choice => ({
    plan: { kind: "help", on: on.id, skill },
    score,
  });
  const share = (u: Unit) => u.hp / u.maxHp;
  const care = Math.max(rules.weights.heal, rules.weights.support);

  const heals = ready(skillsFor(content, unit, "hurt")).flatMap(({ id, use }) =>
    here
      .filter((ally) => share(ally) < use.below)
      .map((ally) => ({
        ...help(ally, id, rules.weights.heal * (1.9 - share(ally))),
        ...(ally.id === unit.id ? {} : { line: "heal" as const }),
      })),
  );
  const cures = ready(skillsFor(content, unit, "ailing")).flatMap(({ id, move }) =>
    here
      .map((ally) => ({
        ally,
        ills: ally.statuses.filter((x) => move.cleanses?.includes(x.status)).length,
      }))
      .filter(({ ills }) => ills > 0)
      .map(({ ally, ills }) => help(ally, id, care * (0.8 + 0.15 * ills))),
  );
  const gifts = ready(skillsFor(content, unit, "fighting")).flatMap(({ id, move }) =>
    here
      .filter((ally) => hunters(s, ally.id).length > 0)
      .filter((ally) =>
        move.applies?.some((a) => ally.statuses.every((x) => x.status !== a.status)),
      )
      // The player's character makes the most of it.
      .map((ally) => help(ally, id, care * (ally.role === "leader" ? 1 : 0.7))),
  );
  return [...heals, ...cures, ...gifts];
}

/** A long spell is worth it when it catches enough of them and nobody is on the caster yet. */
function castLong(ctx: Ctx, unit: Unit, blows: Peril[]): Choice[] {
  const { s, content } = ctx;
  const body = bodyOf(s, unit.id);
  const spell = skillsFor(content, unit, "crowd").find(({ id }) => isReady(s, body, id));
  if (!spell?.move.long || blows.some((b) => isBig(content, b))) return [];
  const { targets } = spell.move.long;
  const best = bestSpot(ctx, unit, spell.move);
  if (!best || best.count < targets) return [];
  // Somebody has to be there to keep them off.
  const guarded = characters(s).some(
    (c) => c.id !== unit.id && distance(bodyOf(s, c.id).pos, body.pos) < 6,
  );
  if (!guarded) return [];
  const score = 0.95 + 0.2 * (best.count - targets) - 0.35 * hunters(s, unit.id).length;
  return [{ plan: { kind: "cast", on: unit.id, spot: best.at, skill: spell.id }, score }];
}

/** Take on an enemy; rather one that nobody holds, for those who like the front. */
function fightSomebody(ctx: Ctx, unit: Unit, rules: Companion): Choice[] {
  const { s, content } = ctx;
  const { minds } = content.combat;
  const player = leader(s);
  const body = bodyOf(s, unit.id);
  const foes = threats(s);
  const near = foes.filter((foe) => mayTakeOn(ctx, unit, rules, foe));
  return near.map((foe): Choice => {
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
      taken * 0.3 +
      (joinsPlayer(ctx, unit, foe, foes.length) ? minds.focus : 0) -
      distance(body.pos, pos) / 14;
    const second = open && company >= 1 && rules.weights.front >= 0.5;
    return {
      plan: { kind: "fight", on: foe.id, foe: foe.id },
      score,
      ...(second ? { line: "front" as const } : {}),
    };
  });
}

/** Whether a foe is the one the player's character fights now. */
function isPlayers({ s }: Ctx, foe: Unit): boolean {
  const player = leader(s);
  return player !== undefined && !player.downed && bodyOf(s, player.id).target === foe.id;
}

/**
 * Whether striking at the player's enemy is worth more to it than another:
 * always from afar, and in the front line when few are left or it is a strong
 * one. Else the front line keeps the others off.
 */
function joinsPlayer(ctx: Ctx, unit: Unit, foe: Unit, left: number): boolean {
  if (!isPlayers(ctx, foe)) return false;
  return !isFrontUnit(ctx, unit) || left <= 2 || Boolean(foe.boss) || foe.tags.includes("elite");
}

const isFrontUnit = (ctx: Ctx, unit: Unit): boolean => {
  const rules = rulesOf(ctx.content, unit);
  return rules !== undefined && isFront(rules);
};

/** Stand by an ally who has enemies on them, and strike at those. The more there are, the more it matters. */
function supportSomebody(ctx: Ctx, unit: Unit, rules: Companion): Choice[] {
  const { s, content } = ctx;
  if (rules.weights.support <= 0) return [];
  const { outnumbered } = content.combat.minds;
  const body = bodyOf(s, unit.id);
  return characters(s).flatMap((ally): Choice[] => {
    if (ally.id === unit.id) return [];
    const { pos } = bodyOf(s, ally.id);
    const after = hunters(s, ally.id);
    const mine = after.filter((m) => mayTakeOn(ctx, unit, rules, m));
    // From afar the one the player strikes too, hand to hand one of the others.
    const both = mine.find((m) => isPlayers(ctx, m));
    const rest = mine.filter((m) => m !== both);
    const foe = both && !isFront(rules) ? both : (nearest(ctx, pos, rest) ?? both);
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
        ...(many ? { line: "help" as const } : {}),
      },
    ];
  });
}

function nearest(ctx: Ctx, to: Vec, units: Unit[]): Unit | undefined {
  let best: { unit: Unit; away: number } | undefined;
  for (const unit of units) {
    const away = distance(bodyOf(ctx.s, unit.id).pos, to);
    if (!best || away < best.away) best = { unit, away };
  }
  return best?.unit;
}

/** Up out of reach, or a heap: nobody to strike at. */
const isGone = ({ aloft, fallen }: Body): boolean => Boolean(aloft || fallen);

/** Lands the one blow it promised: an answer to the player, or an opening for them. True when it struck. */
function followOrder(ctx: Ctx, unit: Unit): boolean {
  const { s, content } = ctx;
  const body = bodyOf(s, unit.id);
  const { order } = body;
  if (!order) return false;
  const target = s.units[order.target];
  if (!target || target.downed || isGone(bodyOf(s, target.id)) || s.time > order.until) {
    body.order = null;
    return false;
  }
  if (s.time < order.from) return false;
  const move = moveOf(content, unit, order.move);
  const { pos } = bodyOf(s, target.id);
  if (distance(body.pos, pos) > reachOf(move) || wallBetween(s.arena, body.pos, pos)) return false;
  if (rushesTooFar(ctx, body.pos, pos, move)) return false;
  startMove(ctx, unit, move.id, { target, force: order.force });
  body.nextAt = s.time + move.windup + move.recover + 0.4;
  if (order.kind === "answer") body.order = null;
  // An opening stays on the books until its blow has landed.
  else order.until = s.time + move.windup + 0.1;
  return true;
}

/** Starts what the plan calls for, if it is time and the place is right. True when it did. */
function act(ctx: Ctx, unit: Unit, rules: Companion, plan: Plan): boolean {
  const { s, content } = ctx;
  const body = bodyOf(s, unit.id);
  const { skill, spot } = plan;

  if (plan.kind === "shelter" && skill && spot) {
    const blow = perils(ctx, unit.team).find((b) => b.by.id === plan.on);
    if (!blow) return false;
    const small = !isBig(content, blow);
    if ((small || distance(body.pos, spot) > 0.2) && blow.left > (small ? RAISES : 0.4))
      return false;
    const angle = distance(body.pos, blow.from) > 0.2 ? angleTo(body.pos, blow.from) : body.angle;
    startMove(ctx, unit, skill, { angle });
    return true;
  }
  if (plan.kind === "cast" && skill && spot) {
    startMove(ctx, unit, skill, { at: spot });
    return true;
  }
  const on = s.units[plan.on];
  if (plan.kind === "help" && skill && on) {
    const { pos } = bodyOf(s, on.id);
    if (distance(body.pos, pos) > reachOf(moveOf(content, unit, skill))) return false;
    if (on.id !== unit.id && wallBetween(s.arena, body.pos, pos)) return false;
    startMove(ctx, unit, skill, { target: on });
    // A gift is told, so that whoever gets it can make the most of it.
    const gift = moveOf(content, unit, skill).applies?.[0];
    if (gift && on.role === "leader" && maySay(ctx, unit, "setup"))
      say(ctx, unit, "setup", statusLines(ctx, gift.status)?.setup, { target: on });
    // Time for the next thought to notice that this is done.
    body.plan = null;
    return true;
  }
  if (s.time < body.nextAt) return false;
  const blow = pickBlow(ctx, unit, rules, plan);
  if (!blow) return false;
  startMove(ctx, unit, blow.id, { target: blow.foe });
  body.nextAt = s.time + rules.every * (0.9 + ctx.rng.next() * 0.2);
  return true;
}

/** What to strike with and whom: a skill whose moment it is, else the plain attack. */
function pickBlow(
  ctx: Ctx,
  unit: Unit,
  rules: Companion,
  plan: Plan,
): { id: string; foe: Unit } | undefined {
  const { s, content } = ctx;
  const body = bodyOf(s, unit.id);
  const plain = plainAttack(rules, unit);
  for (const { id, use, move } of skillsFor(content, unit, "attack")) {
    if (id === plain || !isReady(s, body, id)) continue;
    const foe = strikeable(ctx, unit, move, plan, (m) => {
      if (use.below !== undefined && m.hp >= m.maxHp * use.below) return false;
      return !use.crowding || crowds(ctx, m, unit);
    });
    if (foe) return { id, foe };
  }
  const foe = strikeable(ctx, unit, moveOf(content, unit, plain), plan);
  return foe && { id: plain, foe };
}

/** Whether an enemy is after another ally than `unit`, and right on them. */
function crowds(ctx: Ctx, foe: Unit, unit: Unit): boolean {
  const { pos, target } = bodyOf(ctx.s, foe.id);
  return target !== null && target !== unit.id && distance(pos, bodyOf(ctx.s, target).pos) < 1.8;
}

/** The enemy of the plan if it can be struck from here, else the nearest one that can. */
function strikeable(
  ctx: Ctx,
  unit: Unit,
  move: Move,
  plan: Plan,
  fits: (foe: Unit) => boolean = () => true,
): Unit | undefined {
  const { s } = ctx;
  const { pos } = bodyOf(s, unit.id);
  const near = threats(s).filter((m) => {
    const p = bodyOf(s, m.id).pos;
    return (
      fits(m) &&
      distance(pos, p) <= reachOf(move) &&
      !wallBetween(s.arena, pos, p) &&
      !rushesTooFar(ctx, pos, p, move)
    );
  });
  return near.find((m) => m.id === plan.foe) ?? nearest(ctx, pos, near);
}

/** Where to stand to strike at the enemy the player's character is fighting hand to hand: to its other side, out of the player's way. */
function besidePlayer(ctx: Ctx, unit: Unit, rules: Companion, foe: Vec): Vec | null {
  const player = leader(ctx.s);
  if (!player) return null;
  const { pos } = bodyOf(ctx.s, player.id);
  if (distance(pos, foe) > 2.2) return null;
  const from = angleTo(foe, pos);
  const mine = angleTo(foe, bodyOf(ctx.s, unit.id).pos);
  // Far enough round already.
  if (turnBetween(from, mine) > 1.5) return null;
  const side = Math.sin(mine - from) >= 0 ? 1 : -1;
  const spot = add(foe, scale(fromAngle(from + side * 2), rules.distance));
  const there = standable(ctx.s.arena, spot, ctx.content.combat.bodyRadius);
  return distance(there, spot) < 0.2 ? there : null;
}

const walkTo = (from: Vec, to: Vec | undefined, near: number): Vec | null =>
  to && distance(from, to) > near ? to : null;

/** How near the player's character a companion with nothing to do waits. */
const NEAR_PLAYER = 2.5;

function whereTo(ctx: Ctx, unit: Unit, rules: Companion, plan: Plan): Vec | null {
  const { s } = ctx;
  const body = bodyOf(s, unit.id);
  // An opening takes it to its target first.
  const goal = body.order && s.units[body.order.target];
  if (goal && !goal.downed && isFront(rules)) return bodyOf(s, goal.id).pos;
  if (plan.kind === "shelter" || plan.kind === "cover") return walkTo(body.pos, plan.spot, 0.25);
  if (plan.kind === "withdraw") return walkTo(body.pos, plan.spot, 0.4);
  if (plan.kind === "follow") return walkTo(body.pos, bodyOf(s, plan.on).pos, NEAR_PLAYER);
  if (plan.kind === "help") return bodyOf(s, plan.on).pos;
  const foe = plan.foe ? s.units[plan.foe] : undefined;
  if (!foe || foe.downed) return null;
  const { pos } = bodyOf(s, foe.id);
  const away = distance(body.pos, pos);
  body.angle = angleTo(body.pos, pos);
  if (isFront(rules)) {
    const flank = isPlayers(ctx, foe) ? besidePlayer(ctx, unit, rules, pos) : null;
    if (flank) return walkTo(body.pos, flank, 0.35);
    return away > rules.distance ? pos : null;
  }

  // From afar: keep the distance, step back from whoever comes close, stay near the ally helped.
  const close = nearest(ctx, body.pos, threats(s));
  if (close) {
    const from = bodyOf(s, close.id).pos;
    if (distance(from, body.pos) < Math.min(2.2, rules.distance * 0.5)) {
      const back = add(body.pos, scale(fromAngle(angleTo(from, body.pos)), 1.5));
      return standable(s.arena, back, ctx.content.combat.bodyRadius);
    }
  }
  if (wallBetween(s.arena, body.pos, pos) || away > rules.distance + 1) return pos;
  if (plan.kind === "support") {
    const ally = bodyOf(s, plan.on).pos;
    if (distance(ally, body.pos) > rules.distance) return ally;
  }
  return null;
}
