/** Units coming into a fight: at its start, with a wave, or called by one of the monsters. */
import type { Content, Move } from "@dungeonsurge/content";
import type { Rng } from "../rng.ts";
import { add, angleTo, distance, fromAngle, scale, type Vec } from "../space.ts";
import { standable, untilWall } from "./arena.ts";
import { bodyOf, skillsFor, standing, type Ctx } from "./context.ts";
import type { Body, CombatState, Placement, TeamId, Unit, UnitId } from "./types.ts";

/** The number of the next one of a team to come: nobody's id is given twice, not even one still waited for. */
export function nextNumber(s: CombatState, team: TeamId): number {
  const known = [
    ...Object.values(s.units),
    ...s.reserve.flatMap((w) => w.units.map((u) => u.unit)),
  ];
  return 1 + Math.max(0, ...known.filter((u) => u.team === team).map((u) => Number(u.id.slice(1))));
}

/** How far from whoever called them the others come in. */
const BESIDE = 1.8;

/** Those a monster calls to its side, as many as there is room for. Returns their ids. */
export function callIn(ctx: Ctx, by: Unit, { monster, count, most }: NonNullable<Move["calls"]>) {
  const { s, content } = ctx;
  const spec = by.brood?.[monster];
  if (!spec) return [];
  const there = standing(s, by.team).filter((u) => u.sourceId === monster).length;
  const first = nextNumber(s, by.team);
  const { pos } = bodyOf(s, by.id);
  const turn = ctx.rng.next() * Math.PI * 2;
  const coming = Math.min(count, Math.max(0, most - there));
  const arrivals = Array.from({ length: coming }, (_, i) => {
    const beside = add(pos, scale(fromAngle(turn + (i * Math.PI * 2) / coming), BESIDE));
    return {
      unit: newUnit({ spec, team: by.team, at: pos }, `m${first + i}`),
      at: standable(s.arena, untilWall(s.arena, pos, beside), content.combat.bodyRadius),
    };
  });
  enter(content, s, ctx.rng, arrivals);
  const ids = arrivals.map((a) => a.unit.id);
  if (ids.length > 0) ctx.out.push({ type: "waveArrived", units: ids, by: by.id });
  return ids;
}

export const newUnit = ({ spec, team, hp }: Placement, id: UnitId): Unit => ({
  ...spec,
  id,
  team,
  hp: Math.max(1, Math.min(spec.maxHp, hp ?? spec.maxHp)),
  statuses: [],
  downed: false,
});

export function enter(
  content: Content,
  s: CombatState,
  rng: Rng,
  arrivals: ReadonlyArray<{ unit: Unit; at: Vec }>,
): void {
  for (const { unit, at } of arrivals) {
    s.units[unit.id] = unit;
    s.bodies[unit.id] = newBody(content, s, unit, at, rng.next(), rng.next());
  }
  for (const { unit } of arrivals) {
    const body = bodyOf(s, unit.id);
    const [nearest] = standing(s)
      .filter((u) => u.team !== unit.team)
      .map((u) => bodyOf(s, u.id).pos)
      .sort((a, b) => distance(a, body.pos) - distance(b, body.pos));
    if (nearest) body.angle = angleTo(body.pos, nearest);
  }
}

/** `luck` spreads the first blows out, so that nobody starts in step. */
function newBody(
  content: Content,
  s: CombatState,
  unit: Unit,
  at: Vec,
  temper: number,
  luck: number,
): Body {
  const now = s.time;
  return {
    pos: standable(s.arena, at, content.combat.bodyRadius),
    angle: 0,
    walking: { x: 0, y: 0 },
    push: null,
    move: null,
    next: null,
    aloft: null,
    fallen: null,
    rose: false,
    backUntil: 0,
    flight: null,
    staggerUntil: 0,
    dodge: null,
    dodgeReadyAt: 0,
    ready: firstUses(content, unit, now, temper),
    blockAt: 0,
    nextAt: now + 0.4 + luck * 1.2,
    thinkAt: now + luck * content.combat.minds.thinkSeconds,
    target: null,
    chain: 0,
    chainUntil: 0,
    press: null,
    pressed: null,
    buffer: null,
    plan: null,
    order: null,
    answeredAt: 0,
    openedAt: 0,
    said: {},
    chanted: 0,
    blows: {},
    anger: null,
    temper,
  };
}

/** Big moves are not there from the first second (`after`), nor a long spell always at the same one. */
function firstUses(
  content: Content,
  unit: Unit,
  now: number,
  luck: number,
): Record<string, number> {
  if (unit.role === "leader") return {};
  const long = new Set(skillsFor(content, unit, "crowd").map(({ id }) => id));
  return Object.fromEntries(
    content.skills
      .filter((skill) => skill.after !== undefined && unit.loadout.includes(skill.id))
      .map(({ id, after = 0 }) => [id, now + after * (long.has(id) ? 0.4 + luck * 1.2 : 1)]),
  );
}
