import type { Checker } from "./context.ts";

/** Affixes and item bases. */
export const checkGear: Checker = ({ c, err, ids, checkStatMap }) => {
  const skills = new Map(c.skills.map((s) => [s.id, s]));

  for (const a of c.affixes) {
    const where = `affixes.${a.id}`;
    for (const s of a.slots) if (!ids.slots.has(s)) err(`${where}: unknown slot "${s}"`);
    for (const e of a.effects) {
      if (e.kind === "stat" && !ids.stats.has(e.stat)) err(`${where}: unknown stat "${e.stat}"`);
      if (e.kind === "on-hit") {
        if (e.apply.type === "status" && !ids.statuses.has(e.apply.status)) {
          err(`${where}: unknown status "${e.apply.status}"`);
        }
        if (e.apply.type === "terrain" && !ids.terrains.has(e.apply.terrain)) {
          err(`${where}: unknown terrain "${e.apply.terrain}"`);
        }
      }
    }
    // Every affix can appear on at least one item.
    const carriers = c.items.filter((i) => i.occupies.some((s) => a.slots.includes(s)));
    if (carriers.length === 0) err(`${where}: no item occupies any of its slots`);
    // Reach lengthens a basic attack, so it needs a weapon to sit on.
    else if (a.effects.some((e) => e.kind === "reach") && !carriers.some((i) => i.attack)) {
      err(`${where}: a reach affix needs an item with an attack in one of its slots`);
    }
  }

  const slotCount = new Map(c.slots.map((s) => [s.id, s.count]));
  for (const item of c.items) {
    const where = `items.${item.id}`;
    const used = new Map<string, number>();
    for (const s of item.occupies) {
      if (!ids.slots.has(s)) err(`${where}: unknown slot "${s}"`);
      used.set(s, (used.get(s) ?? 0) + 1);
    }
    for (const [s, n] of used) {
      const have = slotCount.get(s) ?? 0;
      if (n > have) err(`${where}: occupies "${s}" ${n} times, but characters have ${have}`);
    }
    if (item.kind === "weapon" && !item.attack) err(`${where}: weapons need an attack`);
    if ((item.attack?.ap ?? 0) > c.rules.combat.actionPoints.perTurn) {
      err(`${where}: its attack costs more action points than a turn gives`);
    }
    if (item.attack && !ids.stats.has(item.attack.stat)) {
      err(`${where}: unknown attack stat "${item.attack.stat}"`);
    }
    checkStatMap(where, item.stats);
    for (const g of item.grantsSkills ?? []) {
      const s = skills.get(g);
      if (!s) err(`${where}: grants unknown skill "${g}"`);
      else if (s.job !== undefined) {
        err(`${where}: grants job skill "${g}"; gear grants job-less skills`);
      }
    }
  }
};
