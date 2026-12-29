import { indexContent } from "./lookup.ts";
import type {
  AttackMove,
  Content,
  MasteryRule,
  PassiveRule,
  Scaling,
  Skill,
  WeaponType,
} from "./schemas/index.ts";

/** Value of a level-scaled number: base + perLevel * (level - 1). Level 0 = not learned. */
export function scaledValue(scaling: Scaling, level: number): number {
  if (level <= 0) return 0;
  return scaling.base + scaling.perLevel * (level - 1);
}

/** The same data with every level-scaled number worked out. */
export type AtLevel<T> = T extends Scaling
  ? number
  : T extends ReadonlyArray<infer U>
    ? AtLevel<U>[]
    : T extends object
      ? { [K in keyof T]: AtLevel<T[K]> }
      : T;

/** A move ready to be played: a skill's at its user's level, or a plain attack. */
export type Move = AtLevel<AttackMove>;
export type Passive = AtLevel<PassiveRule>;
export type Mastery = AtLevel<MasteryRule>;

const isScaling = (x: unknown): x is Scaling =>
  typeof x === "object" && x !== null && "base" in x && "perLevel" in x;

const child = (x: unknown, key: string | number): unknown =>
  typeof x === "object" && x !== null ? (x as Record<string | number, unknown>)[key] : undefined;

/**
 * Works out every level-scaled number of `data`. `under`: the same part of the
 * skill it evolves, whose levels keep counting (D10).
 */
function atLevel(data: unknown, level: number, under: ReadonlyArray<Layer>): unknown {
  if (isScaling(data)) {
    // Kept free of floating-point dust.
    const own = scaledValue(data, level);
    const kept = under.reduce(
      (sum, u) => sum + (isScaling(u.data) ? u.data.perLevel * Math.max(0, u.level - 1) : 0),
      0,
    );
    return Math.round((own + kept) * 1e6) / 1e6;
  }
  const inside = (key: string | number) =>
    under.map((u) => ({ data: child(u.data, key), level: u.level }));
  if (Array.isArray(data)) return data.map((x, i) => atLevel(x, level, inside(i)));
  if (typeof data === "object" && data !== null)
    return Object.fromEntries(
      Object.entries(data).map(([k, v]) => [k, atLevel(v, level, inside(k))]),
    );
  return data;
}

interface Layer {
  data: unknown;
  level: number;
}

/** The skills `skill` evolves from, nearest first. */
function evolvesFrom(content: Content, skill: Skill): Skill[] {
  const { skills } = indexContent(content);
  const out: Skill[] = [];
  for (let s = skills.get(skill.evolves ?? ""); s && !out.includes(s);) {
    out.push(s);
    s = skills.get(s.evolves ?? "");
  }
  return out;
}

const layers = (
  content: Content,
  skill: Skill,
  levels: Readonly<Record<string, number>>,
  part: "move" | "passive",
): Layer[] => evolvesFrom(content, skill).map((s) => ({ data: s[part], level: levels[s.id] ?? 0 }));

/** What an active skill does at the levels learned; undefined for one without a move. */
export function skillMove(
  content: Content,
  skill: Skill,
  levels: Readonly<Record<string, number>>,
): Move | undefined {
  if (!skill.move) return undefined;
  const under = layers(content, skill, levels, "move");
  const move = atLevel(skill.move, levels[skill.id] ?? 0, under) as Omit<Move, "id" | "name">;
  return { ...move, id: skill.id, name: skill.name };
}

/** What a passive skill does at the levels learned. */
export const skillPassives = (
  content: Content,
  skill: Skill,
  levels: Readonly<Record<string, number>>,
): Passive[] =>
  atLevel(
    skill.passive ?? [],
    levels[skill.id] ?? 0,
    layers(content, skill, levels, "passive"),
  ) as Passive[];

/** Plain attacks have no level: their numbers are the first level's. */
export const attackMove = (move: AttackMove): Move => atLevel(move, 1, []) as Move;

/** What a mastery changes at the levels learned. */
export const skillMastery = (skill: Skill, levels: Readonly<Record<string, number>>): Mastery[] =>
  atLevel(skill.mastery ?? [], levels[skill.id] ?? 0, []) as Mastery[];

/** The attacks of a weapon that a mastery changes, by id: the heavy one with the blows that follow it. */
export function masteredMoves(
  content: Content,
  weapon: WeaponType,
  of: MasteryRule["of"],
): string[] {
  switch (of) {
    case "basic":
      return weapon.basic;
    case "last":
      return weapon.basic.slice(-1);
    case "special":
      return weapon.special === undefined ? [] : [weapon.special];
    case "heavy": {
      const heavy = content.combat.moves.find((m) => m.id === weapon.heavy);
      return heavy ? [heavy.id, ...(heavy.then ?? [])] : [];
    }
  }
}

const more = (value: number, share = 0): number => Math.round(value * (1 + share) * 1e6) / 1e6;
const plus = (value: number, added = 0): number => Math.round((value + added) * 1e6) / 1e6;

function longer(shape: Move["shape"], share: number): Move["shape"] {
  switch (shape.type) {
    case "arc":
      return { ...shape, reach: more(shape.reach, share) };
    case "line":
    case "dash":
    case "wall":
      return { ...shape, length: more(shape.length, share) };
    case "circle":
    case "spot":
      return { ...shape, radius: more(shape.radius, share) };
    case "single":
      return { ...shape, range: more(shape.range, share) };
  }
}

/** Shots that were alone fly this far apart (degrees). */
const APART = 9;

/** An attack as somebody strikes it who has this mastery. */
export function mastered(move: Move, by: Mastery): Move {
  const out: Move = {
    ...move,
    power: more(move.power, by.power),
    windup: more(move.windup, -(by.quicker ?? 0)),
  };
  if (by.reach) out.shape = longer(move.shape, by.reach);
  if (by.shots && out.shape.type === "line") {
    const { fan } = out.shape;
    const shots = (fan?.shots ?? 1) + by.shots;
    const apart = fan ? fan.degrees / (fan.shots - 1) : APART;
    out.shape = { ...out.shape, fan: { shots, degrees: apart * (shots - 1) } };
  }
  if (move.cooldown !== undefined) out.cooldown = plus(move.cooldown, -(by.sooner ?? 0));
  if (by.push) out.push = plus(move.push ?? 0, by.push);
  if (move.heals !== undefined) out.heals = plus(move.heals, by.heals);
  if (by.behind) out.behind = plus(move.behind ?? 1, by.behind);
  if (move.bursts) out.bursts = { radius: plus(move.bursts.radius, by.bursts) };
  if (move.repeats) out.repeats = { ...move.repeats, times: move.repeats.times + (by.times ?? 0) };
  if (move.leaves) out.leaves = { ...move.leaves, seconds: plus(move.leaves.seconds, by.ground) };
  if (move.parry) {
    const { seconds, leaves } = move.parry;
    out.parry = {
      seconds: plus(seconds, by.parries),
      leaves: {
        ...leaves,
        seconds: plus(leaves.seconds, by.lasts),
        strong: plus(leaves.strong, (by.lasts ?? 0) / 2),
      },
    };
  }
  const applies = [
    ...(move.applies ?? []).map((a) => ({ ...a, seconds: plus(a.seconds, by.lasts) })),
    ...(by.applies ?? []),
  ];
  if (applies.length > 0) out.applies = applies;
  if (by.leaves) out.leaves = by.leaves;
  return out;
}
