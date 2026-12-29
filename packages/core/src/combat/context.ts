/** What the combat rules share while one step resolves, and the questions they all ask. Never leaves the engine. */
import {
  attackMove,
  companionLike,
  indexContent,
  mastered,
  masteredMoves,
  skillMastery,
  skillMove,
  skillPassives,
  type Companion,
  type Content,
  type Monster,
  type Move,
  type Passive,
  type Skill,
} from "@dungeonsurge/content";
import type { Rng } from "../rng.ts";
import { hasStatusFlag } from "./statuses.ts";
import type { Body, CombatEvent, CombatState, TeamId, Unit, UnitId } from "./types.ts";

export interface Ctx {
  readonly content: Content;
  readonly s: CombatState;
  readonly rng: Rng;
  readonly out: CombatEvent[];
}
/** Enough to look at a fight without changing it. */
export type View = Pick<Ctx, "content" | "s">;

// ---------------------------------------------------------------------------
// Moves

const moves = new WeakMap<Content, Map<string, Move>>();

/**
 * What `id` does when `unit` uses it: a skill at the unit's level, or a plain
 * attack from combat.json with the reach of the unit's weapon, as it has mastered it.
 */
export function moveOf(content: Content, unit: Pick<Unit, "skills" | "attack">, id: string): Move {
  let known = moves.get(content);
  if (!known) moves.set(content, (known = new Map()));
  const { skills } = indexContent(content);
  const skill = skills.get(id);
  let key = skill ? id : `${id}+${unit.attack.reach}`;
  for (let s = skill; s; s = skills.get(s.evolves ?? "")) key += `/${unit.skills[s.id] ?? 0}`;
  const masteries = skill ? [] : masteriesOf(content, id).filter((m) => unit.skills[m.id]);
  for (const m of masteries) key += `/${m.id}${unit.skills[m.id]}`;
  let move = known.get(key);
  if (!move) {
    const attack = content.combat.moves.find((m) => m.id === id);
    move = skill
      ? skillMove(content, skill, { ...unit.skills, [id]: Math.max(1, unit.skills[id] ?? 0) })
      : attack && reaching(attackMove(attack), unit.attack.reach);
    if (!move) throw new Error(`"${id}" is not a move`);
    const index = indexContent(content);
    for (const m of masteries)
      for (const rule of skillMastery(m, unit.skills)) {
        const weapon = index.weapons.get(m.weapon ?? "");
        if (weapon && masteredMoves(content, weapon, rule.of).includes(id))
          move = mastered(move, rule);
      }
    known.set(key, move);
  }
  return move;
}

const masteries = new WeakMap<Content, Map<string, Skill[]>>();

/** The masteries that change a plain attack. */
function masteriesOf(content: Content, move: string): Skill[] {
  let known = masteries.get(content);
  if (!known) {
    masteries.set(content, (known = new Map()));
    const { weapons } = indexContent(content);
    for (const skill of content.skills) {
      const weapon = weapons.get(skill.weapon ?? "");
      const its = (skill.mastery ?? []).flatMap((r) =>
        weapon ? masteredMoves(content, weapon, r.of) : [],
      );
      for (const id of new Set(its)) known.set(id, [...(known.get(id) ?? []), skill]);
    }
  }
  return known.get(move) ?? [];
}

/** A plain attack with a longer (or shorter) weapon. */
function reaching(move: Move, more: number): Move {
  const { shape } = move;
  switch (shape.type) {
    case "arc":
      return { ...move, shape: { ...shape, reach: shape.reach + more } };
    case "line":
    case "dash":
      return { ...move, shape: { ...shape, length: shape.length + more } };
    case "single":
    case "spot":
    case "wall":
      return { ...move, shape: { ...shape, range: shape.range + more } };
    case "circle":
      return { ...move, shape: { ...shape, radius: shape.radius + more } };
  }
}

/** What the passive skills somebody knows do, at their levels. */
export const passivesOf = (content: Content, skills: Readonly<Record<string, number>>): Passive[] =>
  content.skills
    .filter((s) => s.passive && (skills[s.id] ?? 0) > 0)
    .flatMap((s) => skillPassives(content, s, skills));

export const passivesOfType = <T extends Passive["type"]>(
  unit: Pick<Unit, "passives">,
  type: T,
): Array<Extract<Passive, { type: T }>> =>
  unit.passives.filter((p): p is Extract<Passive, { type: T }> => p.type === type);

type Use = NonNullable<Skill["use"]>;

/** The skills somebody uses on such an occasion, in the order of their loadout. */
export function skillsFor<W extends Use["when"]>(
  content: Content,
  unit: Unit,
  when: W,
): Array<{ id: string; use: Extract<Use, { when: W }>; move: Move }> {
  const { skills } = indexContent(content);
  return unit.loadout.flatMap((id) => {
    const use = skills.get(id)?.use;
    return use?.when === when
      ? [{ id, use: use as Extract<Use, { when: W }>, move: moveOf(content, unit, id) }]
      : [];
  });
}

// ---------------------------------------------------------------------------
// Who is who

export const bodyOf = (s: CombatState, id: UnitId): Body => {
  const body = s.bodies[id];
  if (!body) throw new Error(`"${id}" is not in this fight`);
  return body;
};

/**
 * How a companion behaves. One built by hand behaves like the first companion
 * of its job in the data, but has nothing to say.
 */
export function companionRules(content: Content, unit: Unit): Companion | undefined {
  if (unit.role !== "companion") return undefined;
  const like = companionLike(content, unit.sourceId, unit.tags);
  if (!like || like.id === unit.sourceId) return like;
  const { bonds: _, ...rest } = like;
  return { ...rest, lines: {} };
}

export const monsterRules = (content: Content, unit: Unit): Monster | undefined =>
  unit.kind === "monster" ? indexContent(content).monsters.get(unit.sourceId) : undefined;

/** What a companion strikes with: the skill it prefers to its weapon when it knows it, or its weapon. */
export const plainAttack = (rules: Companion, unit: Unit): string =>
  rules.attack !== undefined && unit.skills[rules.attack] ? rules.attack : unit.strike;

export const leader = (s: CombatState): Unit | undefined =>
  Object.values(s.units).find((u) => u.team === "players" && u.role === "leader");

/** Units still standing. */
export const standing = (s: CombatState, team?: TeamId): Unit[] =>
  Object.values(s.units).filter((u) => !u.downed && (team === undefined || u.team === team));
export const characters = (s: CombatState): Unit[] => standing(s, "players");
/** Not up out of everybody's reach (`climbs`). */
const inReach = (s: CombatState, id: UnitId): boolean => !s.bodies[id]?.aloft;
/** The monsters that can be struck. One that is aloft still stands: `standing` has them all. */
export const monsters = (s: CombatState): Unit[] =>
  standing(s, "monsters").filter((u) => inReach(s, u.id));
/** The enemies of somebody that can be struck. */
export const foesOf = (s: CombatState, unit: Pick<Unit, "team">): Unit[] =>
  unit.team === "players" ? monsters(s) : characters(s);

/** The monsters companions go for: a heap that may get up again is the player's to break, or to leave. */
export const threats = (s: CombatState): Unit[] =>
  monsters(s).filter((m) => !isHeap(bodyOf(s, m.id)));

/** The enemies that are after somebody. */
export const hunters = (s: CombatState, id: UnitId): Unit[] =>
  threats(s).filter((m) => bodyOf(s, m.id).target === id);

// ---------------------------------------------------------------------------
// What is going on

export const isReady = (s: CombatState, body: Body, skill: string): boolean =>
  (body.ready[skill] ?? 0) <= s.time;

/** Fallen apart, and not up again yet. */
export const isHeap = (body: Body): boolean => Boolean(body.fallen);

/** In the middle of something, thrown off, or stunned. */
export const isBusy = (s: CombatState, unit: Unit, body: Body): boolean =>
  body.move !== null ||
  isHeap(body) ||
  body.dodge !== null ||
  body.staggerUntil > s.time ||
  hasStatusFlag(unit, "stun");

/** The long spell somebody is in the middle of, and the seconds it still needs. */
export function longCast(
  content: Content,
  s: CombatState,
  id: UnitId,
): { move: Move; left: number } | null {
  const state = bodyOf(s, id).move;
  const unit = s.units[id];
  if (!state || !unit || state.struck) return null;
  const move = moveOf(content, unit, state.id);
  return move.windup >= content.combat.minds.longCast && move.long
    ? { move, left: state.hitsAt - s.time }
    : null;
}

/** A big sweeping blow that `team`'s enemies are about to land. */
export interface Danger {
  by: Unit;
  body: Body;
  move: Move;
  left: number;
}

export const dangers = (content: Content, s: CombatState, team: TeamId): Danger[] =>
  standing(s, team === "players" ? "monsters" : "players").flatMap((by) => {
    const body = bodyOf(s, by.id);
    if (!body.move || body.move.struck) return [];
    const move = moveOf(content, by, body.move.id);
    const sweeps = move.shape.type === "circle" || move.shape.type === "spot";
    return sweeps && move.power >= content.combat.minds.bigBlow
      ? [{ by, body, move, left: body.move.hitsAt - s.time }]
      : [];
  });

/** The player's skills that pay off on a status, and on which. */
export const leaderPayoffs = (
  content: Content,
  s: CombatState,
): Array<{ skill: string; statuses: string[] }> => {
  const player = leader(s);
  return (player?.loadout ?? []).flatMap((skill) => {
    const payoff = player && moveOf(content, player, skill).payoff;
    return payoff ? [{ skill, statuses: payoff.statuses }] : [];
  });
};
