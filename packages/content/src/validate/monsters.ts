import type { Checker } from "./context.ts";

const key = (h: { q: number; r: number }) => `${h.q},${h.r}`;
const distanceFromCentre = (h: { q: number; r: number }) =>
  (Math.abs(h.q) + Math.abs(h.r) + Math.abs(h.q + h.r)) / 2;

/** Monsters and encounters. */
export const checkMonsters: Checker = ({ c, err, ids, checkStatMap }) => {
  const skills = new Map(c.skills.map((s) => [s.id, s]));

  for (const m of c.monsters) {
    const where = `monsters.${m.id}`;
    checkStatMap(where, m.stats);
    for (const s of ids.stats) if (!(s in m.stats)) err(`${where}: missing stat "${s}"`);
    if (!ids.stats.has(m.attack.stat)) err(`${where}: unknown attack stat "${m.attack.stat}"`);
    for (const id of m.skills) {
      const s = skills.get(id);
      if (!s) err(`${where}: unknown skill "${id}"`);
      else if (s.job !== undefined) err(`${where}: uses job skill "${id}"`);
    }
  }

  for (const e of c.encounters) {
    const where = `encounters.${e.id}`;
    const blocked = new Set(e.blocked.map(key));
    const taken = new Set<string>();
    const place = (what: string, h: { q: number; r: number }) => {
      if (distanceFromCentre(h) > e.arenaRadius) err(`${where}: ${what} is outside the arena`);
      if (blocked.has(key(h))) err(`${where}: ${what} is on a blocked hex`);
      if (taken.has(key(h))) err(`${where}: ${what} shares a hex with another unit`);
      taken.add(key(h));
    };
    for (const h of e.blocked) {
      if (distanceFromCentre(h) > e.arenaRadius) {
        err(`${where}: blocked hex ${key(h)} is outside the arena`);
      }
    }
    e.playerStarts.forEach((h, i) => place(`player start ${i + 1}`, h));
    if (e.playerStarts.length < c.rules.party.size) {
      err(`${where}: needs ${c.rules.party.size} player starts, has ${e.playerStarts.length}`);
    }
    e.monsters.forEach((m, i) => {
      if (!ids.monsters.has(m.monster)) err(`${where}: unknown monster "${m.monster}"`);
      place(`monster ${i + 1} (${m.monster})`, m.position);
      for (const id of m.elite?.extraSkills ?? []) {
        const s = skills.get(id);
        if (!s) err(`${where}: elite "${m.elite?.name}" has unknown skill "${id}"`);
        else if (s.job !== undefined)
          err(`${where}: elite "${m.elite?.name}" uses job skill "${id}"`);
      }
    });
  }
};
