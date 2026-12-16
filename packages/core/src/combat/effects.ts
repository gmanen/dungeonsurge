/**
 * The primitive things that can happen to a unit or a hex. Every rule that
 * changes the fight goes through these, so each change emits its event.
 */
import {
  indexContent,
  type OnHitApply,
  type StatusFlag,
  type TerrainTrigger,
} from "@dungeonsurge/content";
import { hexDirection, hexDistance, hexKey, hexStep, type Hex } from "../hex.ts";
import type { Ctx } from "./context.ts";
import { damageAfterArmor } from "./formulas.ts";
import { attribute, passiveRules, resourceMax, terrainPotency } from "./passives.ts";
import { enemiesOf, hasStatusFlag, isFree } from "./query.ts";
import { actionPointsPerTurn, effectiveMovement, statusDamageMultiplier } from "./statuses.ts";
import type { CombatEvent, Unit } from "./types.ts";

/**
 * Deals damage and returns the amount actually taken. `kind`: "physical",
 * "magic" or "pure". Statuses on the target that change the damage it takes
 * (a bone shield) apply here, to damage from any origin.
 */
export function dealDamage(
  ctx: Ctx,
  target: Unit,
  amount: number,
  kind: string,
  source?: Unit,
): number {
  if (target.downed) return 0;
  const scaled = amount * statusDamageMultiplier(ctx.content, target, "damageTaken");
  const taken = Math.min(target.hp, damageAfterArmor(ctx.content, scaled, target.armor, kind));
  target.hp -= taken;
  ctx.events.push({
    type: "damaged",
    unit: target.id,
    amount: taken,
    hpAfter: target.hp,
    kind,
    ...(source ? { source: source.id } : {}),
  });
  if (target.hp <= 0) {
    target.downed = true;
    target.statuses = [];
    ctx.events.push({ type: "downed", unit: target.id });
  }
  return taken;
}

/**
 * Heals and returns the amount actually restored. Downed units cannot be
 * healed. A heal that restores HP feeds the healer's passives (devotion).
 */
export function heal(ctx: Ctx, target: Unit, amount: number, source?: Unit): number {
  if (target.downed) return 0;
  const restored = Math.max(0, Math.min(target.maxHp - target.hp, Math.round(amount)));
  target.hp += restored;
  ctx.events.push({
    type: "healed",
    unit: target.id,
    amount: restored,
    hpAfter: target.hp,
    ...(source ? { source: source.id } : {}),
  });
  if (source && restored > 0) {
    for (const p of passiveRules(ctx.content, source, "gainOnHeal")) {
      gainResource(ctx, source, p.rule.resource, attribute(p.attributes, p.rule.amount));
    }
  }
  return restored;
}

/**
 * Spends (negative) or gives back (positive) action points of the unit whose
 * turn it is (D29). Does nothing for anybody else: action points only exist
 * during a unit's own turn.
 */
export function changeActionPoints(ctx: Ctx, unit: Unit, delta: number): void {
  const turn = ctx.state.turn;
  if (!turn || turn.unit !== unit.id) return;
  const next = Math.max(0, turn.actionPoints + Math.round(delta));
  if (next === turn.actionPoints) return;
  turn.actionPoints = next;
  ctx.events.push({ type: "actionPointsChanged", unit: unit.id, actionPoints: next });
}

export function changeMana(ctx: Ctx, unit: Unit, delta: number): void {
  const mana = Math.max(0, Math.min(unit.maxMana, unit.mana + delta));
  if (mana === unit.mana) return;
  unit.mana = mana;
  ctx.events.push({ type: "manaChanged", unit: unit.id, mana });
}

/** Sets a job resource (momentum, devotion...) to `value`, never below 0. */
export function setResource(ctx: Ctx, unit: Unit, resource: string, value: number): void {
  const next = Math.max(0, value);
  if ((unit.resources[resource] ?? 0) === next) return;
  unit.resources[resource] = next;
  ctx.events.push({ type: "resourceChanged", unit: unit.id, resource, value: next });
}

/** Adds to a job resource, up to the unit's pool. Does nothing for a unit without that pool. */
export function gainResource(ctx: Ctx, unit: Unit, resource: string, amount: number): void {
  if (unit.downed || amount <= 0) return;
  const current = unit.resources[resource] ?? 0;
  const max = resourceMax(ctx.content, unit, resource);
  setResource(ctx, unit, resource, Math.max(current, Math.min(max, current + amount)));
}

/**
 * Applies a status. Re-applying one the unit already has refreshes it: the
 * longer duration, the stronger potency and the higher charges win (statuses
 * do not stack), and the newest source is kept.
 *
 * The turn in progress never counts: a status a unit gains during its own
 * turn lasts `turns` more turns after this one.
 */
export function applyStatus(
  ctx: Ctx,
  target: Unit,
  status: { status: string; turns: number; potency: number; charges?: number },
  source?: Unit,
): void {
  if (target.downed) return;
  const before = turnBudget(ctx, target);
  const turnsLeft = status.turns + (ctx.acting === target.id ? 1 : 0);
  const flags = indexContent(ctx.content).statuses.get(status.status)?.flags;

  const existing = target.statuses.find((s) => s.status === status.status);
  if (existing) {
    existing.turnsLeft = Math.max(existing.turnsLeft, turnsLeft);
    existing.potency = Math.max(existing.potency, status.potency);
    if (status.charges !== undefined) {
      existing.charges = Math.max(existing.charges ?? 0, status.charges);
    }
    if (source) existing.source = source.id;
  } else {
    target.statuses.push({
      status: status.status,
      turnsLeft,
      potency: status.potency,
      ...(source ? { source: source.id } : {}),
      ...(status.charges !== undefined ? { charges: status.charges } : {}),
      ...(flags ? { flags: [...flags] } : {}),
    });
  }
  ctx.events.push({
    type: "statusApplied",
    unit: target.id,
    status: status.status,
    turns: status.turns,
    potency: status.potency,
    ...(status.charges !== undefined ? { charges: status.charges } : {}),
  });
  keepTurnInStep(ctx, target, before);
}

export function removeStatus(ctx: Ctx, target: Unit, statusId: string): void {
  if (!target.statuses.some((s) => s.status === statusId)) return;
  const before = turnBudget(ctx, target);
  target.statuses = target.statuses.filter((s) => s.status !== statusId);
  ctx.events.push({ type: "statusExpired", unit: target.id, status: statusId });
  keepTurnInStep(ctx, target, before);
}

/** Removes every status carrying a flag (a hidden unit is found, or gives itself away). */
export function removeFlagged(ctx: Ctx, target: Unit, flag: StatusFlag): void {
  for (const status of target.statuses.filter((s) => s.flags?.includes(flag))) {
    removeStatus(ctx, target, status.status);
  }
}

/**
 * Uses one charge of a status that has charges; the status ends with its last
 * charge. Statuses without charges are left alone.
 */
export function useStatusCharge(ctx: Ctx, target: Unit, statusId: string): void {
  const status = target.statuses.find((s) => s.status === statusId);
  if (!status || status.charges === undefined) return;
  status.charges--;
  ctx.events.push({
    type: "statusChargeUsed",
    unit: target.id,
    status: statusId,
    charges: status.charges,
  });
  if (status.charges <= 0) removeStatus(ctx, target, statusId);
}

/** What a unit's statuses give it per turn: read before they change, to see what the change takes or adds. */
interface TurnBudget {
  movement: number;
  actionPoints: number;
}

function turnBudget(ctx: Ctx, unit: Unit): TurnBudget {
  return {
    movement: effectiveMovement(ctx.content, unit),
    actionPoints: actionPointsPerTurn(ctx.content, unit),
  };
}

/**
 * When the statuses of the unit whose turn it is change, its turn follows:
 * a stun takes what is left of the turn, a root or a slow takes movement, and
 * a status that changes action points adds or takes that many at once.
 */
function keepTurnInStep(ctx: Ctx, unit: Unit, before: TurnBudget): void {
  const turn = ctx.state.turn;
  if (ctx.acting !== unit.id || !turn || turn.unit !== unit.id) return;
  if (hasStatusFlag(unit, "stun")) {
    turn.movementLeft = 0;
    changeActionPoints(ctx, unit, -turn.actionPoints);
    return;
  }
  const after = turnBudget(ctx, unit);
  const moved = after.movement - before.movement;
  if (moved !== 0) turn.movementLeft = Math.max(0, turn.movementLeft + moved);
  changeActionPoints(ctx, unit, after.actionPoints - before.actionPoints);
}

/**
 * Puts terrain on a hex, or clears it with null. New terrain replaces what
 * was there, unless the two react (terrains.json `reactions`: fire and ice
 * cancel each other).
 */
export function setTerrain(
  ctx: Ctx,
  h: Hex,
  terrain: { terrain: string; turns: number; potency: number } | null,
  source?: Unit,
): void {
  const key = hexKey(h);
  if (terrain === null) {
    if (!(key in ctx.state.arena.terrain)) return;
    delete ctx.state.arena.terrain[key];
    ctx.events.push({ type: "terrainChanged", hex: h, terrain: null });
    return;
  }

  const { terrains } = indexContent(ctx.content);
  let id = terrain.terrain;
  const under = ctx.state.arena.terrain[key];
  const reaction = under && terrains.get(id)?.reactions?.find((r) => r.with === under.terrain);
  if (reaction) {
    if (reaction.becomes === null) return setTerrain(ctx, h, null);
    id = reaction.becomes;
  }

  const moveCost = terrains.get(id)?.moveCost ?? 1;
  ctx.state.arena.terrain[key] = {
    terrain: id,
    turnsLeft: terrain.turns,
    potency: terrain.potency,
    ...(source ? { source: source.id } : {}),
    ...(moveCost !== 1 ? { moveCost } : {}),
  };
  ctx.events.push({ type: "terrainChanged", hex: h, terrain: id });
}

/**
 * What the terrain under a unit does to it when it steps on (`enter`) or
 * starts its turn there (`turnStart`), from the terrain's rules in
 * terrains.json. A trap (`consumed`) disappears once it has gone off.
 */
export function triggerTerrain(ctx: Ctx, unit: Unit, trigger: TerrainTrigger): void {
  const instance = ctx.state.arena.terrain[hexKey(unit.position)];
  if (!instance || unit.downed) return;
  const definition = indexContent(ctx.content).terrains.get(instance.terrain);
  const rules = (definition?.rules ?? []).filter((rule) => rule.on.includes(trigger));
  if (!definition || rules.length === 0) return;

  const at = unit.position;
  const source = instance.source === undefined ? undefined : ctx.state.units[instance.source];
  if (definition.consumed) setTerrain(ctx, at, null);
  for (const rule of rules) {
    if (unit.downed) break;
    if (rule.type === "damage") {
      dealDamage(ctx, unit, instance.potency, rule.kind, source);
    } else {
      applyStatus(
        ctx,
        unit,
        { status: rule.status, turns: rule.turns, potency: rule.potency ?? instance.potency },
        source,
      );
    }
  }
}

/**
 * A unit arrives on a hex, however it got there (walking, running, pushed):
 * the terrain there affects it, and hidden enemies next to the hex are found.
 */
export function enterHex(ctx: Ctx, unit: Unit, to: Hex): void {
  unit.position = to;
  triggerTerrain(ctx, unit, "enter");
  if (unit.downed) return;
  for (const enemy of enemiesOf(ctx.state, unit)) {
    if (hexDistance(enemy.position, to) === 1) removeFlagged(ctx, enemy, "hidden");
  }
}

/**
 * Pushes a unit up to `distance` hexes in a direction. It stops early at a
 * wall, another unit or the arena edge, or when the ground it lands on downs
 * it. Returns the hexes actually moved.
 */
export function pushUnit(ctx: Ctx, unit: Unit, direction: number, distance: number): number {
  if (unit.downed) return 0;
  const from = unit.position;
  // The push is reported first, then what the ground it crossed did.
  const mark = ctx.events.length;
  let moved = 0;
  while (moved < distance && !unit.downed) {
    const next = hexStep(unit.position, direction);
    if (!isFree(ctx.state, next)) break;
    enterHex(ctx, unit, next);
    moved++;
  }
  if (moved > 0) {
    const pushed: CombatEvent = { type: "pushed", unit: unit.id, from, to: unit.position };
    ctx.events.splice(mark, 0, pushed);
  }
  return moved;
}

/** Applies one on-hit effect of a gear affix to the target of a successful hit. */
export function applyOnHit(ctx: Ctx, attacker: Unit, target: Unit, apply: OnHitApply): void {
  switch (apply.type) {
    case "status":
      applyStatus(ctx, target, apply, attacker);
      return;
    case "push":
      pushUnit(ctx, target, hexDirection(attacker.position, target.position), apply.distance);
      return;
    case "terrain":
      setTerrain(
        ctx,
        target.position,
        { ...apply, potency: terrainPotency(ctx.content, attacker, apply.potency) },
        attacker,
      );
      return;
  }
}
