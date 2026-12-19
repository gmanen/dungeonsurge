/**
 * The action engine: real-time fights on the turn engine's rules (GDD 6.8,
 * "Action combat (A/B prototype)"; docs/architecture.md, "Action combat").
 *
 * An `ActionState` wraps the turn engine's `CombatState`. Every blow resolves
 * through the turn engine's own code (`weaponStrike`, `useSkill`) inside a
 * one-blow "turn" of the unit that strikes, so skills, payoffs, statuses,
 * terrain, reactions and passives work unchanged. What real time adds (the
 * clock, bodies between hex centres, refilling action points, windups,
 * dodges, the AI's orders) lives here.
 *
 * One step, in order: the clock and every timer (action points, cooldowns,
 * statuses, terrain, dodges); each unit's own start of turn when it comes;
 * blows whose windup ends; the player's input and the AI's orders (new blows,
 * dodges, where to walk); walking and dodging. The fight is checked for a
 * winner after each phase.
 */
import { indexContent, type Content, type Skill } from "@dungeonsurge/content";
import { attackCost, actionPointsPerTurn, statusRules } from "../combat/statuses.ts";
import { weaponStrike } from "../combat/attack.ts";
import type { Ctx } from "../combat/context.ts";
import {
  changeActionPoints,
  changeMana,
  dealDamage,
  enterHex,
  gainResource,
  removeStatus,
  setTerrain,
  triggerTerrain,
} from "../combat/effects.ts";
import { attackRefusal, createCombat, updateWinner } from "../combat/engine.ts";
import { manaRegen } from "../combat/formulas.ts";
import { attribute, passiveRules } from "../combat/passives.ts";
import {
  arenaGrid,
  hasStatusFlag,
  isBlocked,
  isFree,
  isPlayerControlled,
  stepCost,
  unitAt,
  UNREACHABLE,
  walkField,
} from "../combat/query.ts";
import {
  castSkill,
  skillArea,
  skillBlocker,
  skillTargetRefusal,
  useSkill,
} from "../combat/skills.ts";
import type { CombatEvent, CombatSetup, CombatState, Unit, UnitId } from "../combat/types.ts";
import { hexDistance, hexEquals, hexFromKey, hexNeighbors, type Hex } from "../hex.ts";
import { createRng } from "../rng.ts";
import { aiOrder } from "./ai.ts";
import { distance, hexToWorld, worldToHex } from "./space.ts";
import type {
  ActionEvent,
  ActionInput,
  ActionState,
  ActionStep,
  AiOrder,
  Body,
  Cast,
  Vec,
} from "./types.ts";
import { apCap, apPerSecond, turnView, walkSpeed, windupSeconds } from "./view.ts";

/** Margin for comparing times and timers built from sums of steps. */
const EPS = 1e-6;
/** Longest stretch a body moves in one go, so it never jumps over a hex. */
const SUBSTEP = 0.1;
const SIXTH = Math.PI / 3;

/** Options of `stepAction`. */
export interface StepOptions {
  /** The AI plays the player's character too, and `input` is ignored ("autoplay"). */
  autoLeader?: boolean;
  /**
   * The unit `input` drives. Default: the first standing leader, else the
   * first standing unit the player controls (`isPlayerControlled`).
   */
  controls?: UnitId;
  /**
   * The units the AI plays. Default: every standing unit `input` does not
   * drive. Tests pass a short list (or none) to keep units still.
   */
  aiUnits?: readonly UnitId[];
}

/** What the engine keeps in `Body.intent` for a unit the AI plays. */
interface AiIntent {
  order: AiOrder;
  /** It reached where the order sent it (or got as close as it can). */
  arrived?: boolean;
}

// ---------------------------------------------------------------------------
// Content used to resolve blows

const resolutionCache = new WeakMap<Content, Content>();

/**
 * The content blows resolve with: the game data, with the hit roll taken
 * away when `rules.action.hitRoll` is false (weapon strikes always hit;
 * crits, block, guard and intercept are unchanged). Built once per content.
 */
export function resolutionContent(content: Content): Content {
  if (content.rules.action.hitRoll) return content;
  let copy = resolutionCache.get(content);
  if (!copy) {
    const { combat } = content.rules;
    copy = {
      ...content,
      rules: { ...content.rules, combat: { ...combat, hit: { ...combat.hit, min: 1, max: 1 } } },
    };
    resolutionCache.set(content, copy);
  }
  return copy;
}

// ---------------------------------------------------------------------------
// Starting a fight

export function createActionFight(content: Content, setup: CombatSetup): ActionStep {
  const { state: combat, events } = createCombat(content, setup);
  // Turns do not exist in real time: no unit holds one between steps.
  combat.turn = null;
  const ids = sortedIds(combat);
  const period = content.rules.action.secondsPerTurn;
  const bodies: Record<UnitId, Body> = {};
  ids.forEach((id, i) => {
    const unit = combat.units[id] as Unit;
    bodies[id] = {
      pos: hexToWorld(unit.position),
      angle: angleOf(unit.facing),
      ap: apCap(content, unit),
      // Each unit's start of turn on its own clock, spread over the first turn.
      nextTurnIn: (period * (i + 1)) / ids.length,
      cast: null,
      dodge: null,
      dodgeReadyAt: 0,
      // AI thinking spread over the first think period, so units do not all plan in the same step.
      thinkAt: (content.rules.action.aiThinkSeconds * i) / ids.length,
    };
  });
  return {
    state: { version: 1, time: 0, combat, bodies },
    events: events.filter(
      (e) =>
        e.type !== "turnStarted" &&
        e.type !== "roundStarted" &&
        e.type !== "turnEnded" &&
        e.type !== "actionPointsChanged",
    ),
  };
}

// ---------------------------------------------------------------------------
// One step

/** What one step works with. */
interface Step {
  /** The data as given (checks, the AI). */
  content: Content;
  s: ActionState;
  /** Context for the turn engine's code, on `s.combat`, with `resolutionContent`. */
  ctx: Ctx;
  events: ActionEvent[];
  dt: number;
  period: number;
  /** Set by the control phase: where each unit walks this step. */
  walks?: Map<UnitId, Vec>;
  /** The unit the player's input drives this step, if any. */
  drivenId?: UnitId;
}

/**
 * Advances the fight by exactly one step of `rules.action.tickSeconds`, with
 * the player's input for that step. Pure: `state` is not modified. A paused
 * or finished fight comes back unchanged.
 */
export function stepAction(
  content: Content,
  state: ActionState,
  input: ActionInput,
  options: StepOptions = {},
): ActionStep {
  if (state.paused || state.combat.winner !== null) return { state, events: [] };
  const s = JSON.parse(JSON.stringify(state)) as ActionState;
  const events: ActionEvent[] = [];
  const ctx: Ctx = {
    content: resolutionContent(content),
    state: s.combat,
    rng: createRng({ state: s.combat.rngState }),
    events: events as CombatEvent[],
    acting: null,
  };
  const rules = content.rules.action;
  const step: Step = {
    content,
    s,
    ctx,
    events,
    dt: rules.tickSeconds,
    period: rules.secondsPerTurn,
  };

  s.time = Math.round((s.time + step.dt) * 1e9) / 1e9;
  const phases = [
    tickTimers,
    startOfTurns,
    resolveCasts,
    (st: Step) => control(st, input, options),
    move,
  ];
  for (const phase of phases) {
    phase(step);
    if (settle(step)) break;
  }
  if (s.combat.winner === null) trackCasts(step);
  s.combat.rngState = ctx.rng.state;
  return { state: s, events };
}

/**
 * Plays a whole fight with every unit on the AI, the player's character too
 * (simulations, tests). Stops when someone wins or after `maxSeconds`.
 */
export function runActionFight(
  content: Content,
  setup: CombatSetup,
  options: { maxSeconds?: number } = {},
): { state: ActionState; events: ActionEvent[] } {
  let { state, events } = createActionFight(content, setup);
  const all: ActionEvent[] = [...events];
  const limit = options.maxSeconds ?? 300;
  while (state.combat.winner === null && state.time < limit - EPS) {
    ({ state, events } = stepAction(content, state, {}, { autoLeader: true }));
    all.push(...events);
  }
  return { state, events: all };
}

// ---------------------------------------------------------------------------
// Phases

/** Action points refill, cooldowns, statuses and terrain run down, dodges end. */
function tickTimers(step: Step): void {
  const { s, ctx, content } = step;
  const turns = step.dt / step.period;
  for (const id of sortedIds(s.combat)) {
    const unit = s.combat.units[id] as Unit;
    const body = s.bodies[id] as Body;
    if (body.dodge && s.time > body.dodge.until + EPS) body.dodge = null;
    if (unit.downed) continue;

    // One whole point at a time (apPerSecond), up to the cap. Stunned: no
    // refill, and Inspired refills faster.
    const cap = apCap(content, unit);
    if (body.ap + EPS < cap) {
      let charge = (body.apCharge ?? 0) + apPerSecond(content, unit) * step.dt;
      while (charge >= 1 - EPS && body.ap + EPS < cap) {
        body.ap = Math.min(cap, body.ap + 1);
        charge -= 1;
      }
      body.apCharge = body.ap + EPS >= cap ? 0 : Math.max(0, charge);
    } else {
      body.apCharge = 0;
    }

    for (const [skill, left] of Object.entries(unit.cooldowns)) {
      if (left - turns <= EPS) delete unit.cooldowns[skill];
      else unit.cooldowns[skill] = left - turns;
    }

    for (const status of unit.statuses) status.turnsLeft -= turns;
    for (const status of unit.statuses.filter((st) => st.turnsLeft <= EPS)) {
      removeStatus(ctx, unit, status.status);
    }
  }

  for (const [key, terrain] of Object.entries(s.combat.arena.terrain)) {
    terrain.turnsLeft -= turns;
    if (terrain.turnsLeft <= EPS) setTerrain(ctx, hexFromKey(key), null);
  }
}

/**
 * Each unit's own start of turn, every period: mana, the ground it stands on,
 * damage over time. The turn engine's start of turn, without action points
 * and cooldowns (they run continuously).
 */
function startOfTurns(step: Step): void {
  const { s, ctx } = step;
  for (const id of sortedIds(s.combat)) {
    const unit = s.combat.units[id] as Unit;
    const body = s.bodies[id] as Body;
    if (unit.downed) continue;
    body.nextTurnIn -= step.dt;
    if (body.nextTurnIn > EPS) continue;
    body.nextTurnIn += step.period;

    changeMana(ctx, unit, manaRegen(ctx.content, unit.stats));
    triggerTerrain(ctx, unit, "turnStart");
    for (const { instance, rule } of statusRules(ctx.content, unit, "damageOverTime")) {
      const source = instance.source === undefined ? undefined : s.combat.units[instance.source];
      dealDamage(ctx, unit, instance.potency, rule.kind, source);
    }
    if (settle(step)) return;
  }
}

/** Blows whose windup is over land (or miss). */
function resolveCasts(step: Step): void {
  const { s } = step;
  for (const id of sortedIds(s.combat)) {
    const body = s.bodies[id] as Body;
    const cast = body.cast;
    if (!cast || s.time < cast.resolvesAt - EPS) continue;
    const unit = s.combat.units[id] as Unit;
    if (unit.downed) continue;
    body.cast = null;
    resolve(step, unit, body, cast);
    if (settle(step)) return;
  }
}

/** The player's input and the AI's orders: blows, dodges, facing; where each unit walks. */
function control(step: Step, input: ActionInput, options: StepOptions): void {
  const { s, content } = step;
  const driven = options.autoLeader ? undefined : drivenUnit(s.combat, options.controls);
  const walks = new Map<UnitId, Vec>();
  if (driven) step.drivenId = driven.id;

  if (driven) {
    const body = s.bodies[driven.id] as Body;
    const moving = input.move && (input.move.x !== 0 || input.move.y !== 0) ? input.move : null;
    if (input.act) {
      const error = startAct(step, driven, body, input.act, moving);
      if (error !== null) step.events.push({ type: "refused", unit: driven.id, error });
    }
    if (input.aim) {
      face(driven, body, Math.atan2(input.aim.y - body.pos.y, input.aim.x - body.pos.x));
    }
    if (moving) walks.set(driven.id, moving);
  }

  const aiUnits = options.aiUnits ? new Set(options.aiUnits) : null;
  for (const id of sortedIds(s.combat)) {
    const unit = s.combat.units[id] as Unit;
    if (unit.downed || unit.id === driven?.id || (aiUnits && !aiUnits.has(id))) continue;
    const body = s.bodies[id] as Body;

    if (s.time >= (body.thinkAt ?? 0) - EPS) {
      body.intent = { order: aiOrder(content, s, id) } satisfies AiIntent;
      body.thinkAt = s.time + content.rules.action.aiThinkSeconds;
    }
    const intent = (body.intent ?? { order: {} }) as AiIntent;
    const { order } = intent;

    if (order.act && !body.cast && !dodging(s, body)) {
      if (startAct(step, unit, body, order.act, null) === null) {
        const { act: _started, ...rest } = order;
        intent.order = rest;
        // Think again once the blow has landed (or the dodge is over).
        const started = body as Body; // startAct changed it
        const done = started.cast?.resolvesAt ?? started.dodge?.until ?? s.time;
        body.thinkAt = Math.min(body.thinkAt ?? 0, done);
      }
    }

    if (body.cast || dodging(s, body)) continue;
    const way = order.walkTo ? walkWay(s.combat, unit, body, order.walkTo) : null;
    if (way) {
      walks.set(id, way);
    } else {
      if (order.walkTo && !intent.arrived) {
        intent.arrived = true;
        // Nothing left to do: ask again next step.
        if (!intent.order.act) body.thinkAt = Math.min(body.thinkAt ?? 0, s.time);
      }
      if (order.faceTo) {
        face(unit, body, Math.atan2(order.faceTo.y - body.pos.y, order.faceTo.x - body.pos.x));
      }
    }
  }

  step.walks = walks;
}

/** Walking and dodging. */
function move(step: Step): void {
  const { s, content } = step;
  const walks = step.walks ?? new Map<UnitId, Vec>();
  for (const id of sortedIds(s.combat)) {
    const unit = s.combat.units[id] as Unit;
    const body = s.bodies[id] as Body;
    if (unit.downed) continue;

    if (body.dodge && dodging(s, body)) {
      const left = distance(body.pos, body.dodge.to);
      if (left <= EPS) continue;
      const speed = content.rules.action.dodge.hexes / content.rules.action.dodge.seconds;
      const dir = {
        x: (body.dodge.to.x - body.pos.x) / left,
        y: (body.dodge.to.y - body.pos.y) / left,
      };
      moveBody(step, unit, body, dir, Math.min(left, speed * step.dt), false);
      continue;
    }

    const want = walks.get(id);
    if (!want || body.cast) continue;
    const speed = walkSpeed(content, unit) / stepCost(s.combat, unit.position);
    const len = Math.hypot(want.x, want.y);
    if (speed <= 0 || len <= EPS) continue;
    const dir = { x: want.x / len, y: want.y / len };
    // The leader faces the aim; anyone else faces where it walks.
    if (unit.id !== step.drivenId) face(unit, body, Math.atan2(dir.y, dir.x));
    moveBody(step, unit, body, dir, speed * step.dt, true);
    if (settle(step)) return;
  }
}

// ---------------------------------------------------------------------------
// Blows

/**
 * Starts a blow or a dodge for a unit. Returns null when it started, or why
 * not, in a sentence for the player. `walking` is the direction the unit
 * walks in this step, for a dodge without a direction.
 */
function startAct(
  step: Step,
  unit: Unit,
  body: Body,
  act: NonNullable<ActionInput["act"]>,
  walking: Vec | null,
): string | null {
  const { s, content } = step;
  if (unit.downed) return `${unit.name} is down.`;
  if (s.combat.winner !== null) return "The fight is over.";
  if (body.cast) return `${unit.name} is already winding up a blow.`;
  if (dodging(s, body)) return `${unit.name} is dodging.`;
  if (act.type === "dodge") return startDodge(step, unit, body, act.direction ?? walking);
  if (hasStatusFlag(unit, "stun")) return `${unit.name} is stunned.`;

  const view = turnView(content, s, unit.id);
  let cast: Cast;
  let cost: number;
  if (act.type === "attack") {
    const refusal = attackRefusal(content, view, unit, act.target);
    if (refusal !== null) return refusal;
    const target = s.combat.units[act.target] as Unit;
    cost = attackCost(unit);
    cast = {
      kind: "attack",
      targetUnit: target.id,
      target: target.position,
      area: [target.position],
      startedAt: s.time,
      resolvesAt: s.time + windupSeconds(content, unit, cost),
    };
  } else {
    const skill = indexContent(content).skills.get(act.skill);
    // Everything but the cooldown and the action points first, then the
    // cooldown in seconds, then the action points held.
    const others = skillBlocker(content, withoutCooldown(view, unit, act.skill), act.skill);
    if (others !== null || !skill?.targeting)
      return others ?? `${act.skill} is not an active skill.`;
    const cooldown = unit.cooldowns[act.skill] ?? 0;
    if (cooldown > EPS) {
      return `${skill.name} is ready in ${(cooldown * step.period).toFixed(1)} s.`;
    }
    const points = skillBlocker(content, view, act.skill);
    if (points !== null) return points;

    const aim = skill.targeting.target === "self" ? unit.position : act.target;
    const refusal = skillTargetRefusal(content, view, act.skill, aim);
    if (refusal !== null) return refusal;
    // A skill over several hexes lands on the pattern shown when it started;
    // a single-target one follows its target.
    const aimed = aimsAtUnit(skill) && !isWide(skill) ? unitAt(s.combat, aim) : undefined;
    cost = skill.cost?.ap ?? 0;
    cast = {
      kind: "skill",
      skill: skill.id,
      ...(aimed ? { targetUnit: aimed.id } : {}),
      target: aim,
      area: skillArea(content, view, skill.id, aim),
      startedAt: s.time,
      resolvesAt: s.time + windupSeconds(content, unit, cost, skill.id),
    };
  }

  // The action points go at once (the bar shows it); the turn code takes
  // them again when the blow lands, after they are given back for it.
  if (cost > 0) {
    body.ap = Math.max(0, body.ap - cost);
    step.events.push({
      type: "actionPointsChanged",
      unit: unit.id,
      actionPoints: Math.floor(body.ap + EPS),
    });
  }
  if (!hexEquals(cast.target, unit.position)) {
    const to = hexToWorld(cast.target);
    face(unit, body, Math.atan2(to.y - body.pos.y, to.x - body.pos.x));
  }
  const aimedAt = cast.targetUnit === undefined ? undefined : s.combat.units[cast.targetUnit];
  if (unit.role === "leader" && aimedAt && aimedAt.team !== unit.team) {
    s.combat.focus = aimedAt.id;
  }
  body.cast = cast;
  step.events.push({ type: "castStarted", unit: unit.id, cast: { ...cast, area: [...cast.area] } });
  return null;
}

/** A blow lands: through the turn engine's code, or it misses. */
function resolve(step: Step, unit: Unit, body: Body, cast: Cast): void {
  const { s, ctx } = step;
  const skill =
    cast.kind === "skill"
      ? (indexContent(ctx.content).skills.get(cast.skill ?? "") as Skill)
      : null;
  const cost = skill ? (skill.cost?.ap ?? 0) : attackCost(unit);
  const what = skill ? skill.name : "swing";

  let reason: string | null = null;
  const target = cast.targetUnit === undefined ? undefined : s.combat.units[cast.targetUnit];
  if (cast.targetUnit !== undefined) {
    const targetBody = target ? s.bodies[target.id] : undefined;
    if (!target || target.downed) reason = `${target?.name ?? "its target"} is already down`;
    else if (targetBody && dodging(s, targetBody)) reason = `${target.name} dodged`;
  }

  // Given back for the turn code to take, so costs and refunds go through it.
  body.ap += cost;
  if (reason === null) {
    reason = asTurn(step, unit, body, () => {
      if (cast.kind === "attack") {
        const aimed = target as Unit;
        const refusal = attackRefusal(ctx.content, ctx.state, unit, aimed.id);
        if (refusal !== null) return missReason(refusal, aimed);
        changeActionPoints(ctx, unit, -attackCost(unit));
        weaponStrike(ctx, unit, aimed);
        return null;
      }
      const id = (skill as Skill).id;
      if (isWide(skill as Skill) && !aimsAtSelf(skill as Skill)) {
        // The pattern was shown on the ground: it goes off there, on whoever stands in it.
        const blocker = skillBlocker(ctx.content, ctx.state, id);
        if (blocker !== null) return trim(blocker);
        const area = cast.area.filter((h) => !isBlocked(ctx.state, h));
        castSkill(ctx, unit, skill as Skill, cast.target, area);
        return null;
      }
      const at = target
        ? target.position
        : aimsAtSelf(skill as Skill)
          ? unit.position
          : cast.target;
      const refusal =
        skillBlocker(ctx.content, ctx.state, id) ??
        skillTargetRefusal(ctx.content, ctx.state, id, at);
      if (refusal !== null)
        return target ? missReason(refusal, target, skill as Skill) : trim(refusal);
      const error = useSkill(ctx, unit, id, at);
      return error === null ? null : trim(error);
    });
  }
  if (reason === null) return;

  // A miss still costs the action points and the cooldown.
  body.ap = Math.max(0, body.ap - cost);
  if (skill?.cooldown) unit.cooldowns[skill.id] = skill.cooldown;
  step.events.push({
    type: "whiffed",
    unit: unit.id,
    cast,
    reason: `${unit.name}'s ${what} misses: ${reason}.`,
  });
}

/**
 * Runs turn-engine code as `unit`'s own turn, holding the action points in
 * its bar, and puts what is left back in the bar.
 */
function asTurn<T>(step: Step, unit: Unit, body: Body, run: () => T): T {
  const { ctx, events } = step;
  const held = Math.floor(body.ap + EPS);
  const fraction = Math.max(0, body.ap - held);
  ctx.state.turn = { unit: unit.id, movementLeft: 0, actionPoints: held };
  ctx.acting = unit.id;
  const before = new Map(unit.statuses.map((st) => [st.status, st.turnsLeft]));
  const mark = events.length;

  const result = run();

  const left = ctx.state.turn?.actionPoints ?? held;
  body.ap = hasStatusFlag(unit, "stun") ? left : left + fraction;
  ctx.state.turn = null;
  ctx.acting = null;

  // The turn engine adds a turn to a status a unit gives itself during its
  // own turn (that turn does not count). Real time has no such turn: a status
  // of 2 turns lasts 2 periods from now.
  const gained = new Map<string, number>();
  for (const e of events.slice(mark)) {
    if (e.type === "statusApplied" && e.unit === unit.id) {
      gained.set(e.status, Math.max(gained.get(e.status) ?? 0, e.turns));
    }
  }
  for (const [status, turns] of gained) {
    const instance = unit.statuses.find((st) => st.status === status);
    if (instance) instance.turnsLeft = Math.max(before.get(status) ?? 0, turns);
  }
  return result;
}

/** Why a blow aimed at a unit misses it, from the turn engine's refusal. */
function missReason(refusal: string, target: Unit, skill?: Skill): string {
  if (
    refusal === `${target.name} is out of reach.` ||
    (skill && refusal === `${skill.name} cannot target that hex.`)
  ) {
    return `${target.name} got out of reach`;
  }
  if (refusal.includes("a wall is in the way") || refusal.includes("a wall blocks the way")) {
    return `${target.name} got behind a wall`;
  }
  return trim(refusal);
}

const trim = (sentence: string): string => sentence.replace(/\.$/, "");

const aimsAtUnit = (skill: Skill): boolean =>
  skill.targeting?.target === "enemy" || skill.targeting?.target === "ally";

/** A skill whose area covers more than one hex: its pattern is shown before it lands. */
const isWide = (skill: Skill): boolean =>
  skill.targeting !== undefined && skill.targeting.area.shape !== "single";

const aimsAtSelf = (skill: Skill): boolean => skill.targeting?.target === "self";

/** A turn view in which `skill` is off cooldown and points are plenty: for the other checks. */
function withoutCooldown(view: CombatState, unit: Unit, skill: string): CombatState {
  const cooldowns = { ...unit.cooldowns };
  delete cooldowns[skill];
  return {
    ...view,
    units: { ...view.units, [unit.id]: { ...unit, cooldowns } },
    turn: view.turn ? { ...view.turn, actionPoints: Number.MAX_SAFE_INTEGER } : null,
  };
}

/** Blows aimed at a unit follow it: their area and the caster's facing. */
function trackCasts(step: Step): void {
  const { s, content } = step;
  for (const id of sortedIds(s.combat)) {
    const body = s.bodies[id] as Body;
    const cast = body.cast;
    if (!cast || cast.targetUnit === undefined) continue;
    const target = s.combat.units[cast.targetUnit];
    if (!target || target.downed) continue;
    const unit = s.combat.units[id] as Unit;
    cast.target = target.position;
    cast.area =
      cast.kind === "attack"
        ? [target.position]
        : skillArea(content, turnView(content, s, id), cast.skill ?? "", target.position);
    const to = (s.bodies[target.id] as Body).pos;
    if (distance(to, body.pos) > EPS)
      face(unit, body, Math.atan2(to.y - body.pos.y, to.x - body.pos.x));
  }
}

// ---------------------------------------------------------------------------
// Moving

/** Starts a dodge; null when it started, else why not. */
function startDodge(
  step: Step,
  unit: Unit,
  body: Body,
  direction: Vec | null | undefined,
): string | null {
  const { s, content } = step;
  const rules = content.rules.action.dodge;
  if (hasStatusFlag(unit, "stun")) return `${unit.name} is stunned and cannot dodge.`;
  if (hasStatusFlag(unit, "root")) return `${unit.name} is rooted and cannot dodge.`;
  if (s.time < body.dodgeReadyAt - EPS) {
    return `${unit.name} can dodge again in ${(body.dodgeReadyAt - s.time).toFixed(1)} s.`;
  }
  const len = direction ? Math.hypot(direction.x, direction.y) : 0;
  const dir =
    direction && len > EPS
      ? { x: direction.x / len, y: direction.y / len }
      : { x: Math.cos(body.angle), y: Math.sin(body.angle) };

  // As far as the dash goes before a wall, a unit or the edge.
  let to = body.pos;
  let at = unit.position;
  for (let d = SUBSTEP / 2; d <= rules.hexes + EPS; d += SUBSTEP / 2) {
    const p = {
      x: body.pos.x + dir.x * Math.min(d, rules.hexes),
      y: body.pos.y + dir.y * Math.min(d, rules.hexes),
    };
    const h = worldToHex(p);
    if (!hexEquals(h, at)) {
      if (hexDistance(h, at) !== 1 || !isFree(s.combat, h)) break;
      at = h;
    }
    to = p;
  }

  body.dodge = { until: s.time + rules.seconds, from: { ...body.pos }, to };
  body.dodgeReadyAt = s.time + rules.cooldown;
  step.events.push({ type: "dodged", unit: unit.id, from: { ...body.pos }, to: { ...to } });
  return null;
}

/**
 * Moves a body `length` along `dir` (a unit vector). It enters hexes as a
 * walk does (terrain, hidden enemies found, momentum), never into a wall, the
 * edge or an enemy's hex; it trades places with an ally in the way (see
 * `swappableAlly`); with `slide` it slides along what stops it.
 * Stops when the unit is downed, stunned or rooted on the way.
 */
function moveBody(
  step: Step,
  unit: Unit,
  body: Body,
  dir: Vec,
  length: number,
  slide: boolean,
): void {
  let left = length;
  while (left > EPS) {
    const d = Math.min(SUBSTEP, left);
    left -= d;
    let moved = tryMove(step, unit, body, { x: dir.x * d, y: dir.y * d });
    if (!moved && slide) {
      const along = [
        { x: dir.x * d, y: 0 },
        { x: 0, y: dir.y * d },
      ].sort((a, b) => Math.hypot(b.x, b.y) - Math.hypot(a.x, a.y));
      moved = along.some((v) => Math.hypot(v.x, v.y) > EPS && tryMove(step, unit, body, v));
    }
    if (!moved) return;
    if (unit.downed || hasStatusFlag(unit, "stun") || hasStatusFlag(unit, "root")) return;
  }
}

function tryMove(step: Step, unit: Unit, body: Body, delta: Vec): boolean {
  const { s, ctx } = step;
  const p = { x: body.pos.x + delta.x, y: body.pos.y + delta.y };
  const h = worldToHex(p);
  if (hexEquals(h, unit.position)) {
    body.pos = p;
    return true;
  }
  if (hexDistance(h, unit.position) !== 1) return false;
  const ally = isFree(s.combat, h) ? undefined : swappableAlly(step, unit, h, delta);
  if (!isFree(s.combat, h) && !ally) return false;
  const from = unit.position;
  step.events.push({ type: "moved", unit: unit.id, path: [from, h] });
  body.pos = p;
  if (ally) {
    // Allies walk past each other: the one in the way steps into the hex
    // being left, so two units never share a hex.
    unit.position = h;
    step.events.push({ type: "moved", unit: ally.id, path: [h, from] });
    (s.bodies[ally.id] as Body).pos = hexToWorld(from);
    enterHex(ctx, ally, from);
  }
  enterHex(ctx, unit, h);
  for (const passive of passiveRules(ctx.content, unit, "gainOnMove")) {
    gainResource(
      ctx,
      unit,
      passive.rule.resource,
      attribute(passive.attributes, passive.rule.perHex),
    );
  }
  return true;
}

/**
 * The ally standing on `h` that a unit walking along `delta` can trade places
 * with: same team, standing, not dodging, casting, rooted or stunned, and not
 * itself walking the same way (it would only step back into the way).
 */
function swappableAlly(step: Step, unit: Unit, h: Hex, delta: Vec): Unit | undefined {
  const other = unitAt(step.s.combat, h);
  if (!canPass(step.s.combat, unit, other)) return undefined;
  const body = step.s.bodies[other.id] as Body;
  if (body.cast || dodging(step.s, body)) return undefined;
  const walk = step.walks?.get(other.id);
  if (walk && walk.x * delta.x + walk.y * delta.y > 0) return undefined;
  return other;
}

/** True when `unit` may walk through `other`'s hex: a standing ally that can be moved. */
function canPass(combat: CombatState, unit: Unit, other: Unit | undefined): other is Unit {
  return (
    other !== undefined &&
    other.id !== unit.id &&
    other.team === unit.team &&
    !other.downed &&
    !walkSpeed0(other)
  );
}

/**
 * Which way a unit walks this step to get to `goal` along the shortest way
 * round walls and other units, hex by hex; null once there or stuck. The
 * client walks the player's character with it too.
 */
export function walkWay(combat: CombatState, unit: Unit, body: Body, goal: Hex): Vec | null {
  if (hexEquals(unit.position, goal) || walkSpeed0(unit)) return null;
  const grid = arenaGrid(combat.arena);
  const others = Object.values(combat.units)
    .filter((u) => !u.downed && u.id !== unit.id && u.team !== unit.team)
    .map((u) => u.position);
  const pick = (field: Int16Array): Hex | null => {
    const mine = field[grid.cell(unit.position)] ?? UNREACHABLE;
    if (mine === UNREACHABLE) return null;
    let best: Hex | null = null;
    let bestCost = mine;
    for (const n of hexNeighbors(unit.position)) {
      const c = grid.cell(n);
      const cost = c < 0 ? UNREACHABLE : (field[c] ?? UNREACHABLE);
      if (cost === UNREACHABLE || cost >= bestCost) continue;
      if (!isFree(combat, n) && !canPass(combat, unit, unitAt(combat, n))) continue;
      best = n;
      bestCost = cost;
    }
    return best;
  };
  const next = pick(walkField(combat, [goal], others)) ?? pick(walkField(combat, [goal]));
  if (!next) return null;
  const to = hexToWorld(next);
  const dx = to.x - body.pos.x;
  const dy = to.y - body.pos.y;
  return Math.hypot(dx, dy) > EPS ? { x: dx, y: dy } : null;
}

const walkSpeed0 = (unit: Unit): boolean =>
  hasStatusFlag(unit, "root") || hasStatusFlag(unit, "stun");

// ---------------------------------------------------------------------------
// Helpers

/**
 * Keeps bodies and units in step after rule code ran (pushes, dashes,
 * intercepts move units; strikes turn them), breaks the blows of units
 * stunned or downed, then checks for a winner. True when the fight is over.
 */
function settle(step: Step): boolean {
  const { s, events } = step;
  for (const id of sortedIds(s.combat)) {
    const unit = s.combat.units[id] as Unit;
    const body = s.bodies[id] as Body;
    if (!hexEquals(worldToHex(body.pos), unit.position)) {
      body.pos = hexToWorld(unit.position);
      if (body.dodge) body.dodge.to = { ...body.pos };
    }
    if (facingOf(body.angle) !== unit.facing) body.angle = angleOf(unit.facing);
    if (body.cast && (unit.downed || hasStatusFlag(unit, "stun"))) {
      events.push({ type: "castCancelled", unit: id, cast: body.cast });
      body.cast = null;
    }
    if (unit.downed) body.dodge = null;
  }
  return updateWinner(step.ctx);
}

/** Turns a unit to look along `angle`: its body, and `Unit.facing` to the nearest hex direction. */
function face(unit: Unit, body: Body, angle: number): void {
  body.angle = angle;
  unit.facing = facingOf(angle);
}

/** Index into HEX_DIRECTIONS nearest a screen angle (direction i points at -60° * i). */
export const facingOf = (angle: number): number => ((Math.round(-angle / SIXTH) % 6) + 6) % 6;

/** Screen angle of a hex direction. */
export const angleOf = (facing: number): number => {
  const a = -facing * SIXTH;
  return a <= -Math.PI + EPS ? a + 2 * Math.PI : a;
};

const dodging = (s: ActionState, body: Body): boolean =>
  body.dodge !== null && s.time <= body.dodge.until + EPS;

const sortedIds = (combat: CombatState): UnitId[] => Object.keys(combat.units).sort();

/** The unit the player's input drives. */
function drivenUnit(combat: CombatState, controls: UnitId | undefined): Unit | undefined {
  if (controls !== undefined) {
    const unit = combat.units[controls];
    return unit && !unit.downed ? unit : undefined;
  }
  const standing = sortedIds(combat)
    .map((id) => combat.units[id] as Unit)
    .filter((u) => !u.downed);
  return standing.find((u) => u.role === "leader") ?? standing.find(isPlayerControlled);
}
