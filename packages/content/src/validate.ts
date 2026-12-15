/**
 * Cross-file checks that a schema alone can't express.
 * Every rule here exists so that editing data can't silently break the game.
 */
import { ContentSchema, type Content } from "./schemas.ts";

export type ValidationResult =
  { ok: true; content: Content; issues: [] } | { ok: false; issues: string[] };

export function validateContent(raw: unknown): ValidationResult {
  const parsed = ContentSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      issues: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`),
    };
  }
  const issues = crossCheck(parsed.data);
  return issues.length === 0
    ? { ok: true, content: parsed.data, issues: [] }
    : { ok: false, issues };
}

function crossCheck(c: Content): string[] {
  const issues: string[] = [];
  const err = (msg: string) => issues.push(msg);

  // Unique ids per list.
  for (const [name, list] of Object.entries({
    stats: c.stats,
    rarities: c.rarities,
    slots: c.slots,
    jobs: c.jobs,
    skills: c.skills,
    affixes: c.affixes,
    items: c.items,
    monsters: c.monsters,
  })) {
    const seen = new Set<string>();
    for (const { id } of list) {
      if (seen.has(id)) err(`${name}: duplicate id "${id}"`);
      seen.add(id);
    }
  }

  const statIds = new Set(c.stats.map((s) => s.id));
  const slotIds = new Set(c.slots.map((s) => s.id));
  const jobs = new Map(c.jobs.map((j) => [j.id, j]));
  const skills = new Map(c.skills.map((s) => [s.id, s]));

  const checkStatMap = (where: string, map: Record<string, number> | undefined) => {
    for (const key of Object.keys(map ?? {})) {
      if (!statIds.has(key)) err(`${where}: unknown stat "${key}"`);
    }
  };

  // Rarities: affix counts never decrease as rarity goes up (D12, D19).
  c.rarities.forEach((r, i) => {
    const prev = c.rarities[i - 1];
    if (prev && r.affixCount < prev.affixCount) {
      err(`rarities: "${r.id}" has fewer affixes than "${prev.id}" (list is ordered low to high)`);
    }
  });

  // Job tree: one root, known parents, tiers increase, no loops.
  const roots = c.jobs.filter((j) => j.parents.length === 0);
  if (roots.length !== 1) {
    err(
      `jobs: expected exactly one root job, found ${roots.map((j) => j.id).join(", ") || "none"}`,
    );
  }
  for (const job of c.jobs) {
    for (const p of job.parents) {
      const parent = jobs.get(p);
      if (!parent) err(`jobs.${job.id}: unknown parent "${p}"`);
      else if (parent.tier >= job.tier) err(`jobs.${job.id}: tier must be above parent "${p}"`);
    }
    if (job.hidden && !job.unlock) err(`jobs.${job.id}: hidden jobs need an unlock condition`);
    job.statBonuses.forEach((b, i) => checkStatMap(`jobs.${job.id}.statBonuses[${i}]`, b.stats));
    if (job.maxPoints !== undefined) {
      for (const b of job.statBonuses) {
        if (b.points > job.maxPoints)
          err(`jobs.${job.id}: stat bonus at ${b.points} points exceeds maxPoints`);
      }
    }
  }
  const ancestorsOf = (id: string, seen = new Set<string>()): Set<string> => {
    for (const p of jobs.get(id)?.parents ?? []) {
      if (seen.has(p)) continue;
      seen.add(p);
      ancestorsOf(p, seen);
    }
    return seen;
  };
  for (const job of c.jobs) {
    if (ancestorsOf(job.id).has(job.id)) err(`jobs.${job.id}: job tree has a loop`);
  }

  // Skills.
  for (const skill of c.skills) {
    const where = `skills.${skill.id}`;
    if (skill.job !== undefined && !jobs.has(skill.job))
      err(`${where}: unknown job "${skill.job}"`);
    if (skill.kind === "active" && !skill.targeting) err(`${where}: active skills need targeting`);
    if (skill.kind !== "active" && skill.targeting)
      err(`${where}: only active skills have targeting`);

    for (const pre of skill.prerequisites) {
      const req = skills.get(pre.skill);
      if (!req) {
        err(`${where}: unknown prerequisite "${pre.skill}"`);
        continue;
      }
      if (pre.skill === skill.id) err(`${where}: requires itself`);
      if (req.job !== skill.job)
        err(`${where}: prerequisite "${pre.skill}" is in another job tree (D10)`);
      if (pre.level > req.maxLevel)
        err(`${where}: requires "${pre.skill}" level ${pre.level} above its max ${req.maxLevel}`);
    }

    if (skill.evolves !== undefined) {
      const base = skills.get(skill.evolves);
      if (!base) {
        err(`${where}: evolves unknown skill "${skill.evolves}"`);
      } else if (skill.job === undefined || base.job === undefined) {
        err(`${where}: evolutions link two job skills`);
      } else if (!ancestorsOf(skill.job).has(base.job)) {
        err(
          `${where}: evolves "${base.id}" from "${base.job}", which is not an earlier job of "${skill.job}" (D7)`,
        );
      } else if (base.kind !== skill.kind) {
        err(`${where}: an evolution keeps the kind of its base skill`);
      }
    }
  }
  // Prerequisite loops.
  const visiting = new Set<string>();
  const done = new Set<string>();
  const visit = (id: string): void => {
    if (done.has(id)) return;
    if (visiting.has(id)) {
      err(`skills.${id}: prerequisite loop`);
      return;
    }
    visiting.add(id);
    for (const p of skills.get(id)?.prerequisites ?? []) visit(p.skill);
    visiting.delete(id);
    done.add(id);
  };
  for (const s of c.skills) visit(s.id);
  // A skill is evolved at most once (one skill replaces it, D7).
  const evolvedBy = new Map<string, string>();
  for (const s of c.skills) {
    if (!s.evolves) continue;
    const other = evolvedBy.get(s.evolves);
    if (other) err(`skills: "${s.evolves}" is evolved by both "${other}" and "${s.id}"`);
    evolvedBy.set(s.evolves, s.id);
  }

  // Affixes.
  for (const a of c.affixes) {
    for (const s of a.slots) if (!slotIds.has(s)) err(`affixes.${a.id}: unknown slot "${s}"`);
    for (const e of a.effects) {
      if (e.kind === "stat" && !statIds.has(e.stat))
        err(`affixes.${a.id}: unknown stat "${e.stat}"`);
    }
  }

  // Items.
  const slotCount = new Map(c.slots.map((s) => [s.id, s.count]));
  for (const item of c.items) {
    const where = `items.${item.id}`;
    const used = new Map<string, number>();
    for (const s of item.occupies) {
      if (!slotIds.has(s)) err(`${where}: unknown slot "${s}"`);
      used.set(s, (used.get(s) ?? 0) + 1);
    }
    for (const [s, n] of used) {
      if (n > (slotCount.get(s) ?? 0))
        err(`${where}: occupies "${s}" ${n} times, but characters have ${slotCount.get(s) ?? 0}`);
    }
    if (item.kind === "weapon" && !item.attack) err(`${where}: weapons need an attack`);
    if (item.attack && !statIds.has(item.attack.stat))
      err(`${where}: unknown attack stat "${item.attack.stat}"`);
    checkStatMap(where, item.stats);
    for (const g of item.grantsSkills ?? []) {
      const s = skills.get(g);
      if (!s) err(`${where}: grants unknown skill "${g}"`);
      else if (s.job !== undefined)
        err(`${where}: grants job skill "${g}"; gear grants job-less skills`);
    }
  }
  // Every affix can appear on at least one item.
  for (const a of c.affixes) {
    if (!c.items.some((i) => i.occupies.some((s) => a.slots.includes(s)))) {
      err(`affixes.${a.id}: no item occupies any of its slots`);
    }
  }

  // Monsters.
  for (const m of c.monsters) {
    const where = `monsters.${m.id}`;
    checkStatMap(where, m.stats);
    for (const s of statIds) if (!(s in m.stats)) err(`${where}: missing stat "${s}"`);
    if (!statIds.has(m.attack.stat)) err(`${where}: unknown attack stat "${m.attack.stat}"`);
    for (const id of m.skills) {
      const s = skills.get(id);
      if (!s) err(`${where}: unknown skill "${id}"`);
      else if (s.job !== undefined) err(`${where}: uses job skill "${id}"`);
    }
  }

  // Rules.
  const { elite } = c.rules;
  if (!(
    elite.winsToElite < elite.winsForExtraSkill && elite.winsForExtraSkill < elite.winsToBoss
  )) {
    err("rules.elite: thresholds must increase (elite < extra skill < boss)");
  }

  return issues;
}
