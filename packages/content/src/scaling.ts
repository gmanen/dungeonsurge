import { indexContent } from "./lookup.ts";
import type { AttackMove, Content, PassiveRule, Scaling, Skill } from "./schemas/index.ts";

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
