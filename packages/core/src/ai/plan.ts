/**
 * The planner behind `chooseCommand`. One procedure for every unit; the
 * profile only changes the weights.
 *
 * A plan is "end this move on hex P, and there do X" (X may be nothing).
 * Each plan gets a score in hit points: what X is worth, plus how good P is
 * to stand on. The best plan's first step is the command: walk to P, or do X
 * if the unit already stands on P. The next call plans again from the new
 * state, so nothing has to be remembered between commands.
 *
 * What a unit can do from where it stands comes from the engine's own
 * queries. What it could do from another hex is estimated from range and
 * line of sight, then confirmed with the engine before walking there.
 */
import { indexContent, type Content } from "@dungeonsurge/content";
import { hexDirection, hexDistance, hexEquals, hexKey, type Hex } from "../hex.ts";
import { attackTargets, reachableHexes } from "../combat/engine.ts";
import { attackDamage, critChance, damageAfterArmor, hitChance } from "../combat/formulas.ts";
import { currentUnit, livingUnits } from "../combat/query.ts";
import { skillArea, skillBlocker, skillTargets } from "../combat/skills.ts";
import type { CombatState, Command, TurnState, Unit } from "../combat/types.ts";
import { geometryOf, UNREACHABLE, walkField, type Geometry } from "./geometry.ts";
import {
  atRound,
  isFrontLiner,
  preferredReach,
  profileOf,
  withoutFrontLine,
  type Profile,
} from "./profiles.ts";
import { isHelpful, readLoadout, type SkillRead } from "./skills.ts";

/**
 * When the unit can get at an enemy this turn, acting beats standing anywhere.
 * When it cannot, helping an ally is weighed against the walk it would cost.
 */
const ACT = 50;
/** Finishing an enemy: a flat bonus plus this many of the hits it would have dealt. */
const KILL = 3;
const KILL_HITS = 1.5;
/** An area skill that would catch a single enemy while others are still up is mostly wasted. */
const SAVE_AREA = 0.6;
/** Worth of an effect the AI cannot name, as a share of the basic attack of whoever receives it. */
const UNKNOWN_EFFECT = 0.4;
/** ...and of giving it to someone who already carries a status of that kind. */
const REPEAT = 0.25;
/** A heal is wasted when less than this share of it would land on someone above `SAFE` health. */
const WASTE = 0.5;
const SAFE = 0.5;
/** Cost of ending a move on burning, frozen or charged ground. */
const TERRAIN = 3;
/** Cost of each hex walked, so that equal plans prefer the shorter walk. */
const STEP = 0.02;
/** A move with nothing to do at the end must be worth at least this much. */
const STAY = 0.5;
/** Hexes that stand in for "cannot get there". */
const FAR = 30;
/** How many plans whose second step the engine refuses are tried before giving up on moving. */
const MAX_REFUSALS = 12;
/** Value of striking from: the front, a front flank, a rear flank, behind. */
const REAR = [0, 0, 0.5, 1] as const;
/** How much of a conditional multiplier the AI expects from each of those angles. */
const CONDITION = [0, 0.5, 1, 1] as const;

const END: Command = { type: "endTurn" };

interface Position {
  hex: Hex;
  cell: number;
  /** Movement spent to get there; 0 = where the unit stands. */
  cost: number;
}

interface Option {
  action: Command;
  value: number;
  /** True when the action is aimed at the enemy, false when it only helps the unit's own side. */
  engages: boolean;
}

interface Plan {
  score: number;
  position: Position;
  action: Command | null;
}

/** A hit that may miss: `amount` if it lands, with probability `chance`. */
interface Hit {
  amount: number;
  chance: number;
}

/** Everything the planner knows about the fight, gathered once per command. */
interface Situation {
  content: Content;
  state: CombatState;
  turn: TurnState;
  me: Unit;
  geometry: Geometry;
  enemies: Unit[];
  /** Standing allies other than `me`. */
  allies: Unit[];
  /** Standing unit on each cell. */
  unitAt: Array<Unit | undefined>;
  profile: Profile;
  /** Skills that can be used right now. */
  usable: SkillRead[];
  /** How far the unit likes to fight from. */
  reach: number;
  /** Ambushers: true while waiting for a target to come close. */
  holding: boolean;
  /** Steps from each cell to the nearest cell it could fight from; null while holding. */
  toFight: Int16Array | null;
  /** The ally the unit hides behind, and how far that ally is from its nearest enemy. */
  frontLine: { unit: Unit; toEnemy: number } | null;
  /** How far the unit's helpful skills reach. */
  helpRange: number;
  /** Steps to a fighting cell of the fellow front-liner closest to the fight; null when nobody is waited for. */
  packLead: number | null;
  /** Walking distances from each enemy, for profiles that care about being reached. */
  enemyFields: Map<string, Int16Array>;
  /** What each enemy's basic attack is expected to do to `me`. */
  threat: Map<string, number>;
  /** Enemies with none of their friends within two hexes. */
  isolated: Set<string>;
  /** Enemies standing next to one of the unit's allies. */
  engaged: Set<string>;
}

/**
 * The commands the planner would take for the unit whose turn it is, best
 * first: at most `limit` of them, then `endTurn`.
 */
export function rankCommands(content: Content, state: CombatState, limit = 6): Command[] {
  const sit = survey(content, state);
  if (!sit) return [END];

  const here: Position = {
    hex: sit.me.position,
    cell: sit.geometry.cell(sit.me.position),
    cost: 0,
  };
  const positions: Position[] = [here];
  for (const r of reachableHexes(state)) {
    const cell = sit.geometry.cell(r.hex);
    if (cell >= 0) positions.push({ hex: r.hex, cell, cost: r.cost });
  }

  const acting: Array<{ position: Position; option: Option }> = [];
  if (sit.turn.actionsLeft > 0) {
    for (const position of positions) {
      const options = position.cost === 0 ? optionsHere(sit) : optionsFrom(sit, position);
      for (const option of options) acting.push({ position, option });
    }
  }

  // No way to get at an enemy this turn: close in all the way. Otherwise the
  // unit may hang back as far as it can step in from next turn.
  const closingIn = sit.turn.actionsLeft > 0 && !acting.some((a) => a.option.engages);
  const standOff = closingIn ? 0 : (sit.profile.standOff ?? Math.max(0, sit.me.movement - 1));

  // A position is scored twice: as a place to get at the enemy from, and as a
  // place to end a move without doing so, where running ahead of the others costs.
  const ground = new Map<number, { engaged: number; idle: number }>();
  for (const p of positions) {
    const engaged = standing(sit, p, standOff);
    ground.set(p.cell, { engaged, idle: engaged - runningAhead(sit, p) });
  }
  const groundOf = (p: Position, engages: boolean): number => {
    const scores = ground.get(p.cell);
    return scores ? (engages ? scores.engaged : scores.idle) : 0;
  };

  // Movement can be split: a unit that cares where it stands may act from one
  // hex and end its move on a better one. An acting plan is worth the best
  // ground the unit could still walk to afterwards (as the crow flies).
  const p = sit.profile;
  const scoots = p.caution > 0 || p.avoidMelee > 0 || p.spacing > 0 || p.staysBehind > 0;
  const afterActing = new Map<number, number>();
  const groundAfter = (from: Position, engages: boolean): number => {
    const here = groundOf(from, engages);
    if (!scoots) return here;
    let best = afterActing.get(from.cell);
    if (best === undefined) {
      const left = sit.turn.movementLeft - from.cost;
      best = -Infinity;
      for (const to of positions) {
        if (to.cell !== from.cell && hexDistance(from.hex, to.hex) <= left) {
          best = Math.max(best, groundOf(to, false));
        }
      }
      afterActing.set(from.cell, best);
    }
    return Math.max(here, best);
  };

  const bonus = closingIn ? 0 : ACT;
  const plans: Plan[] = [];
  for (const { position, option } of acting) {
    plans.push({
      score: bonus + option.value + groundAfter(position, option.engages),
      position,
      action: option.action,
    });
  }
  for (const position of positions) {
    plans.push({
      score: groundOf(position, false) + (position.cost === 0 ? STAY : 0),
      position,
      action: null,
    });
  }
  plans.sort(
    (a, b) =>
      b.score - a.score ||
      a.position.cost - b.position.cost ||
      a.position.cell - b.position.cell ||
      compareText(commandKey(a.action), commandKey(b.action)),
  );

  const out: Command[] = [];
  const seen = new Set<string>();
  const push = (command: Command) => {
    const key = commandKey(command);
    if (!seen.has(key)) out.push(command);
    seen.add(key);
  };
  let refusals = 0;
  for (const plan of plans) {
    if (out.length >= limit) break;
    if (plan.position.cost === 0) {
      // Standing still with nothing to do: anything ranked lower is worse than ending the turn.
      if (plan.action === null) break;
      push(plan.action);
    } else if (plan.action === null) {
      push({ type: "move", to: plan.position.hex });
    } else if (refusals < MAX_REFUSALS) {
      if (confirmed(sit, plan.position, plan.action)) push({ type: "move", to: plan.position.hex });
      else refusals++;
    }
  }
  out.push(END);
  return out;
}

// ---------------------------------------------------------------------------
// The situation

function survey(content: Content, state: CombatState): Situation | null {
  const me = currentUnit(state);
  const turn = state.turn;
  if (!me || !turn) return null;

  const geometry = geometryOf(state.arena);
  const living = livingUnits(state);
  const enemies = living.filter((u) => u.team !== me.team);
  const allies = living.filter((u) => u.team === me.team && u.id !== me.id);
  const unitAt: Array<Unit | undefined> = new Array(geometry.size).fill(undefined);
  for (const u of living) {
    const cell = geometry.cell(u.position);
    if (cell >= 0) unitAt[cell] = u;
  }

  const skills = readLoadout(content, me);
  const reach = preferredReach(me, skills);
  let profile = profileOf(content, me, skills);

  const nearestEnemy = (h: Hex) =>
    enemies.reduce((best, e) => Math.min(best, hexDistance(h, e.position)), FAR);

  // The front line: the ally nearest to the enemy among those who do not hide themselves.
  let frontLine: Situation["frontLine"] = null;
  if (profile.staysBehind > 0) {
    for (const ally of allies) {
      if (profileOf(content, ally).staysBehind > 0) continue;
      const toEnemy = nearestEnemy(ally.position);
      if (!frontLine || toEnemy < frontLine.toEnemy) frontLine = { unit: ally, toEnemy };
    }
    if (!frontLine) profile = withoutFrontLine(profile, reach);
  }
  profile = atRound(profile, state.round);

  // Keep enough mana for a heal before spending it on anything else.
  const healCosts = skills.filter((s) => s.use === "heal" && s.mana > 0).map((s) => s.mana);
  const reserve = healCosts.length > 0 ? Math.min(...healCosts) : 0;
  const usable =
    turn.actionsLeft <= 0
      ? []
      : skills.filter(
          (s) =>
            skillBlocker(content, state, s.id) === null &&
            (s.use === "heal" || s.mana === 0 || me.mana - s.mana >= reserve),
        );

  const isolated = new Set<string>();
  const engaged = new Set<string>();
  for (const e of enemies) {
    if (!enemies.some((o) => o.id !== e.id && hexDistance(o.position, e.position) <= 2)) {
      isolated.add(e.id);
    }
    if (allies.some((a) => hexDistance(a.position, e.position) <= 1)) engaged.add(e.id);
  }

  // Ambushers wait, unhurt, until patience runs out or a target wanders off alone.
  const waiting = profile.patience > 0 && state.round <= profile.patience && me.hp >= me.maxHp;
  const lonely = waiting ? enemies.filter((e) => isolated.has(e.id)) : [];
  const holding = waiting && lonely.length === 0;
  const quarry = lonely.length > 0 ? lonely : enemies;

  let toFight: Int16Array | null = null;
  if (!holding && profile.approach > 0) {
    const quarryCells = quarry.map((e) => geometry.cell(e.position));
    const sources: number[] = [];
    for (const cell of geometry.open) {
      const occupant = unitAt[cell];
      if (occupant && occupant !== me) continue;
      const h = geometry.hexes[cell] as Hex;
      for (let i = 0; i < quarry.length; i++) {
        const target = quarry[i] as Unit;
        if (
          hexDistance(h, target.position) <= reach &&
          geometry.sees(cell, quarryCells[i] as number)
        ) {
          sources.push(cell);
          break;
        }
      }
    }
    if (sources.length > 0) toFight = walkField(geometry, sources);
  }

  const enemyFields = new Map<string, Int16Array>();
  const threat = new Map<string, number>();
  for (const e of enemies) {
    const hit = strike(content, e, me, 1);
    threat.set(e.id, hit.amount * hit.chance);
    if (profile.caution > 0) {
      enemyFields.set(e.id, walkField(geometry, [geometry.cell(e.position)]));
    }
  }

  let packLead: number | null = null;
  if (profile.cohesion > 0 && toFight) {
    for (const ally of allies) {
      if (!isFrontLiner(profileOf(content, ally))) continue;
      const steps = stepsIn(toFight, geometry.cell(ally.position));
      packLead = packLead === null ? steps : Math.min(packLead, steps);
    }
  }

  const helpRange = skills
    .filter((s) => isHelpful(s) && s.targeting.target === "ally")
    .reduce((most, s) => Math.max(most, s.targeting.range), 1);

  return {
    content,
    state,
    turn,
    me,
    geometry,
    enemies,
    allies,
    unitAt,
    profile,
    usable,
    reach,
    holding,
    toFight,
    frontLine,
    helpRange,
    packLead,
    enemyFields,
    threat,
    isolated,
    engaged,
  };
}

/** The same fight with the current unit standing somewhere else, to ask the engine "what if". */
const standingAt = (sit: Situation, h: Hex): CombatState => ({
  ...sit.state,
  units: { ...sit.state.units, [sit.me.id]: { ...sit.me, position: h } },
});

const stepsIn = (field: Int16Array, cell: number): number => {
  const steps = field[cell] as number;
  return steps === UNREACHABLE ? FAR : steps;
};

// ---------------------------------------------------------------------------
// How good a hex is to end a move on

function standing(sit: Situation, position: Position, standOff: number): number {
  const p = sit.profile;
  let score = -STEP * position.cost;
  if (sit.state.arena.terrain[hexKey(position.hex)] !== undefined) score -= TERRAIN;

  let nearest = FAR;
  let adjacent = 0;
  let danger = 0;
  for (const e of sit.enemies) {
    const d = hexDistance(position.hex, e.position);
    if (d < nearest) nearest = d;
    if (d <= 1) adjacent++;
    const field = sit.enemyFields.get(e.id);
    if (field) {
      const walk = field[position.cell] as number;
      const reached =
        d <= e.attack.range || (walk !== UNREACHABLE && walk - e.attack.range <= e.movement);
      if (reached) danger += sit.threat.get(e.id) ?? 0;
    }
  }
  score -= p.caution * danger + p.avoidMelee * adjacent;
  score += p.spacing * Math.min(nearest, sit.reach);

  if (sit.toFight) {
    score -= p.approach * Math.max(0, stepsIn(sit.toFight, position.cell) - standOff);
  }

  if (sit.frontLine) {
    const exposure = sit.frontLine.toEnemy - nearest + 1;
    if (exposure > 0) score -= p.staysBehind * exposure;
    const apart = hexDistance(position.hex, sit.frontLine.unit.position) - sit.helpRange;
    if (apart > 0) score -= p.approach * apart;
  }
  return score;
}

/**
 * Cost of ending a move further ahead of the fellow front-liners than the
 * profile likes. The leash grows with the rounds, so a front-liner who cannot
 * follow never holds the others back for good.
 */
function runningAhead(sit: Situation, position: Position): number {
  if (sit.packLead === null || !sit.toFight) return 0;
  const leash = sit.profile.vanguard + Math.floor((sit.state.round - 1) / 3);
  const lead = sit.packLead - stepsIn(sit.toFight, position.cell);
  return lead > leash ? sit.profile.cohesion * (lead - leash) : 0;
}

// ---------------------------------------------------------------------------
// What the unit can do

/** From where the unit stands: exactly what the engine allows. */
function optionsHere(sit: Situation): Option[] {
  const { content, state, me } = sit;
  const out: Option[] = [];
  for (const id of attackTargets(state)) {
    const target = state.units[id];
    if (!target) continue;
    const value = attackValue(sit, me.position, target);
    if (value > 0) out.push({ action: { type: "attack", target: id }, value, engages: true });
  }
  for (const read of sit.usable) {
    const aim = read.targeting.target === "ground" ? aimCells(sit, read) : null;
    for (const target of skillTargets(content, state, read.id)) {
      if (aim && !aim.has(sit.geometry.cell(target))) continue;
      const area = read.wide ? skillArea(content, state, read.id, target) : [target];
      const value = skillValue(sit, read, me.position, target, area);
      if (value > 0) out.push(skillOption(read, target, value));
    }
  }
  return out;
}

/** From another hex: an estimate from range and line of sight, confirmed later by `confirmed`. */
function optionsFrom(sit: Situation, position: Position): Option[] {
  const { content, me, geometry } = sit;
  const from = position.hex;
  const out: Option[] = [];
  const inReach = (target: Hex, range: number) =>
    hexDistance(from, target) <= range && geometry.sees(position.cell, geometry.cell(target));

  for (const e of sit.enemies) {
    if (!inReach(e.position, me.attack.range)) continue;
    const value = attackValue(sit, from, e);
    if (value > 0) out.push({ action: { type: "attack", target: e.id }, value, engages: true });
  }

  let moved: CombatState | null = null;
  for (const read of sit.usable) {
    const { target: kind, range } = read.targeting;
    const consider = (target: Hex) => {
      const area = read.wide
        ? skillArea(content, (moved ??= standingAt(sit, from)), read.id, target)
        : [target];
      const value = skillValue(sit, read, from, target, area);
      if (value > 0) out.push(skillOption(read, target, value));
    };
    switch (kind) {
      case "self": {
        // A wide skill around the unit needs somebody else within its area.
        const company =
          !read.wide ||
          [...sit.enemies, ...sit.allies].some((u) => hexDistance(from, u.position) <= read.spread);
        if (company) consider(from);
        break;
      }
      case "enemy":
        for (const e of sit.enemies) if (inReach(e.position, range)) consider(e.position);
        break;
      case "ally":
        consider(from);
        for (const a of sit.allies) if (inReach(a.position, range)) consider(a.position);
        break;
      case "ground":
        for (const cell of aimCells(sit, read)) {
          const target = geometry.hexes[cell];
          if (target && inReach(target, range)) consider(target);
        }
        break;
    }
  }
  return out;
}

const skillOption = (read: SkillRead, target: Hex, value: number): Option => ({
  action: { type: "skill", skill: read.id, target },
  value,
  engages: !isHelpful(read),
});

/**
 * Hexes worth aiming a ground skill at: where its targets stand, plus, for
 * areas that spread around the aimed hex, hexes that would catch two of them.
 */
function aimCells(sit: Situation, read: SkillRead): Set<number> {
  const { geometry } = sit;
  const targets = isHelpful(read) ? [sit.me, ...sit.allies] : sit.enemies;
  const cells = new Set<number>();
  for (const u of targets) cells.add(geometry.cell(u.position));
  const centred =
    read.targeting.area.shape === "radius" || read.targeting.area.shape === "adjacent";
  if (centred && targets.length > 1) {
    for (const cell of geometry.open) {
      const h = geometry.hexes[cell] as Hex;
      let caught = 0;
      for (const u of targets) if (hexDistance(h, u.position) <= read.spread) caught++;
      if (caught >= 2) cells.add(cell);
    }
  }
  return cells;
}

/** Asks the engine whether `action` would be allowed once the unit stands on `position`. */
function confirmed(sit: Situation, position: Position, action: Command): boolean {
  const moved = standingAt(sit, position.hex);
  if (action.type === "attack") return attackTargets(moved).includes(action.target);
  if (action.type === "skill") {
    return skillTargets(sit.content, moved, action.skill).some((h) => hexEquals(h, action.target));
  }
  return true;
}

// ---------------------------------------------------------------------------
// What an action is worth

/** A weapon strike from attacker to target, before any roll. */
function strike(content: Content, attacker: Unit, target: Unit, multiplier: number): Hit {
  const crit = content.rules.combat.crit;
  const raw = attackDamage(content, attacker.attack, attacker.stats, multiplier);
  const landed = damageAfterArmor(content, raw, target.armor, "physical");
  const critBonus = critChance(content, attacker.stats) * (crit.multiplier - 1);
  return {
    amount: landed * (1 + critBonus),
    chance: hitChance(content, attacker.stats, target.stats),
  };
}

/** Raw damage of a unit's basic attack: how much it matters in the fight. */
const power = (content: Content, unit: Unit): number =>
  attackDamage(content, unit.attack, unit.stats);

/** 0 = `from` is in front of the unit, 1 = front flank, 2 = rear flank, 3 = right behind. */
function angle(unit: Unit, from: Hex): 0 | 1 | 2 | 3 {
  const turn = (((hexDirection(unit.position, from) - unit.facing) % 6) + 6) % 6;
  return Math.min(turn, 6 - turn) as 0 | 1 | 2 | 3;
}

function hasStatus(sit: Situation, unit: Unit, polarity: "buff" | "debuff"): boolean {
  const statuses = indexContent(sit.content).statuses;
  return unit.statuses.some((s) => statuses.get(s.status)?.polarity === polarity);
}

/** What hurting `target` is worth: damage dealt, weighted by how good a target it is. */
function targetValue(sit: Situation, target: Unit, hit: Hit, from: Hex, weapon: boolean): number {
  if (hit.amount <= 0 || hit.chance <= 0) return 0;
  const p = sit.profile;
  let worth = 1 + p.focus * (1 - target.hp / target.maxHp);
  if (p.flanked > 0 && sit.engaged.has(target.id)) worth += p.flanked;
  if (p.isolated > 0 && sit.isolated.has(target.id)) worth += p.isolated;
  if (weapon && p.rear > 0) worth += p.rear * REAR[angle(target, from)];
  let value = Math.min(hit.amount, target.hp) * worth;
  if (hit.amount >= target.hp) value += KILL + KILL_HITS * power(sit.content, target);
  return value * hit.chance;
}

function attackValue(sit: Situation, from: Hex, target: Unit): number {
  const hit = strike(sit.content, sit.me, target, 1);
  return targetValue(sit, target, hit, from, true) * sit.profile.aggression;
}

/** What a damaging skill is expected to do to one enemy. */
function skillHit(sit: Situation, read: SkillRead, from: Hex, target: Unit): Hit {
  const { content, me } = sit;
  let amount = 0;
  let chance = 1;
  if (read.strike !== null) {
    const condition = 1 + (read.conditional - 1) * CONDITION[angle(target, from)];
    const hit = strike(content, me, target, read.strike * condition);
    amount += hit.amount;
    chance = hit.chance;
  }
  if (read.flatDamage > 0) {
    // The AI does not know each skill's formula: the stat of the unit's own
    // weapon stands in for whatever the skill scales with.
    const scaled =
      read.flatDamage + (me.stats[me.attack.stat] ?? 0) * content.rules.combat.damage.statScale;
    amount += damageAfterArmor(content, scaled, target.armor, "magic");
  }
  return { amount, chance };
}

function healValue(sit: Situation, read: SkillRead, target: Unit): number {
  const { content, me } = sit;
  const amount =
    read.heal + (me.stats[me.attack.stat] ?? 0) * content.rules.combat.damage.statScale;
  const restored = Math.min(amount, target.maxHp - target.hp);
  if (restored <= 0) return 0;
  const health = target.hp / target.maxHp;
  if (restored < amount * WASTE && health > SAFE) return 0;
  return restored * (1 + Math.max(0, SAFE - health) / SAFE);
}

/** Small cost of spending a cooldown or mana, so that equal options prefer the cheaper one. */
const upkeep = (read: SkillRead): number => 0.05 * read.cooldown + 0.02 * read.mana;

/** What using a skill from `from`, aimed at `target`, is worth. 0 or less = do not. */
function skillValue(
  sit: Situation,
  read: SkillRead,
  from: Hex,
  target: Hex,
  area: readonly Hex[],
): number {
  const { content, me, profile } = sit;
  const foes: Unit[] = [];
  const friends: Unit[] = [];
  let selfIn = false;
  for (const h of area) {
    if (hexEquals(h, from)) {
      selfIn = true;
      continue;
    }
    const cell = sit.geometry.cell(h);
    const unit = cell >= 0 ? sit.unitAt[cell] : undefined;
    if (!unit || unit.id === me.id) continue;
    (unit.team === me.team ? friends : foes).push(unit);
  }
  // With several enemies still up, an area skill is kept for when it catches two.
  const saved = read.wide && foes.length < 2 && sit.enemies.length > 1 ? SAVE_AREA : 1;

  let value = 0;
  switch (read.use) {
    case "damage": {
      // A swing at an adjacent enemy is under control. Anything thrown or
      // placed is not, and must not cover an ally.
      const controlled = read.targeting.target === "enemy" && read.targeting.range <= 1;
      const selfHit = selfIn && read.targeting.target !== "self";
      if (!controlled && (friends.length > 0 || selfHit)) return 0;
      for (const foe of foes) {
        const first = read.targeting.target !== "enemy" || hexEquals(foe.position, target);
        const hit = skillHit(sit, read, from, foe);
        if (!first) hit.amount *= read.share;
        value += targetValue(sit, foe, hit, from, read.strike !== null);
      }
      value *= saved * profile.aggression;
      break;
    }
    case "control":
      for (const foe of foes) {
        const repeat = hasStatus(sit, foe, "debuff") ? REPEAT : 1;
        value += UNKNOWN_EFFECT * power(content, foe) * repeat;
      }
      value *= saved * profile.aggression;
      break;
    case "heal":
      for (const ally of selfIn ? [me, ...friends] : friends) value += healValue(sit, read, ally);
      value *= profile.helpfulness;
      break;
    case "buff":
      // An aura is kept for when it reaches somebody else, as long as there is somebody else.
      if (read.wide && friends.length === 0 && sit.allies.length > 0) return 0;
      for (const ally of selfIn ? [me, ...friends] : friends) {
        const repeat = hasStatus(sit, ally, "buff") ? REPEAT : 1;
        value += UNKNOWN_EFFECT * power(content, ally) * repeat;
      }
      value *= profile.helpfulness;
      break;
    case "prepare":
      if (selfIn && sit.enemies.length > 0) {
        const repeat = hasStatus(sit, me, "buff") ? REPEAT : 1;
        value = UNKNOWN_EFFECT * power(content, me) * repeat * profile.aggression;
      }
      break;
  }
  return value > 0 ? value - upkeep(read) : 0;
}

const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

function commandKey(command: Command | null): string {
  if (command === null) return "";
  switch (command.type) {
    case "move":
      return `move ${hexKey(command.to)}`;
    case "attack":
      return `attack ${command.target}`;
    case "skill":
      return `skill ${command.skill} ${hexKey(command.target)}`;
    case "endTurn":
      return "end";
  }
}
