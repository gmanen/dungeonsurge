import type { Content, Skill } from "./schemas/index.ts";

/** Value of a level-scaled attribute: base + perLevel * (level - 1). Level 0 = not learned. */
export function scaledValue(scaling: { base: number; perLevel: number }, level: number): number {
  if (level <= 0) return 0;
  return scaling.base + scaling.perLevel * (level - 1);
}

/**
 * Attributes of a skill at a level, including what it inherits from the skill
 * it evolves (D10: base levels keep raising base attributes; evolved levels
 * raise the attributes the evolution adds or overrides).
 *
 * `levels` maps skill id -> learned level.
 */
export function skillAttributes(
  content: Pick<Content, "skills">,
  skill: Skill,
  levels: Readonly<Record<string, number>>,
): Record<string, number> {
  const byId = new Map(content.skills.map((s) => [s.id, s]));
  const out: Record<string, number> = {};
  if (skill.evolves) {
    const base = byId.get(skill.evolves);
    if (base) Object.assign(out, skillAttributes(content, base, levels));
  }
  const level = levels[skill.id] ?? 0;
  for (const [key, scaling] of Object.entries(skill.attributes)) {
    out[key] = scaledValue(scaling, level);
  }
  return out;
}

/**
 * Names of every attribute a skill can read: its own and those inherited from
 * the skills it evolves (D10).
 */
export function skillAttributeNames(content: Pick<Content, "skills">, skill: Skill): Set<string> {
  const byId = new Map(content.skills.map((s) => [s.id, s]));
  const names = new Set<string>();
  const seen = new Set<string>();
  for (let s: Skill | undefined = skill; s && !seen.has(s.id);) {
    seen.add(s.id);
    for (const name of Object.keys(s.attributes)) names.add(name);
    s = s.evolves === undefined ? undefined : byId.get(s.evolves);
  }
  return names;
}
