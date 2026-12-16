import type { Checker } from "./context.ts";

const key = (h: { q: number; r: number }) => `${h.q},${h.r}`;
const distanceFromCentre = (h: { q: number; r: number }) =>
  (Math.abs(h.q) + Math.abs(h.r) + Math.abs(h.q + h.r)) / 2;

type Hex = { q: number; r: number };
const DIRECTIONS: readonly Hex[] = [
  { q: 1, r: 0 },
  { q: 1, r: -1 },
  { q: 0, r: -1 },
  { q: -1, r: 0 },
  { q: -1, r: 1 },
  { q: 0, r: 1 },
];

/** Keys of every hex that can be walked to from `start` without crossing a wall. */
function walkable(start: Hex, radius: number, blocked: ReadonlySet<string>): Set<string> {
  const seen = new Set([key(start)]);
  for (let frontier = [start]; frontier.length > 0;) {
    const next: Hex[] = [];
    for (const h of frontier) {
      for (const d of DIRECTIONS) {
        const n = { q: h.q + d.q, r: h.r + d.r };
        if (distanceFromCentre(n) > radius || blocked.has(key(n)) || seen.has(key(n))) continue;
        seen.add(key(n));
        next.push(n);
      }
    }
    frontier = next;
  }
  return seen;
}

/** Monsters and encounters. */
export const checkMonsters: Checker = ({ c, err, ids, checkStatMap }) => {
  const skills = new Map(c.skills.map((s) => [s.id, s]));
  const monsters = new Map(c.monsters.map((m) => [m.id, m]));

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
    // D29: a monster must be able to pay for its attack and for each of its skills.
    const { perTurn, attack } = c.rules.combat.actionPoints;
    const points = m.actionPoints ?? perTurn;
    const attackCost = m.attack.ap ?? attack;
    if (attackCost > points) {
      err(`${where}: its attack costs ${attackCost} action points and it has ${points} per turn`);
    }
    for (const id of m.skills) {
      const cost = skills.get(id)?.cost?.ap ?? 0;
      if (cost > points) {
        err(`${where}: "${id}" costs ${cost} action points and it has ${points} per turn`);
      }
    }
    // An AI profile only works if the monster has what the profile plays with.
    if (m.ai === "kiter" && m.attack.range < 2) {
      err(`${where}: a kiter needs an attack that reaches at least 2 hexes`);
    }
    if (m.ai === "support") {
      const helps = m.skills.some((id) => {
        const t = skills.get(id)?.targeting;
        return t?.target === "ally" || (t?.target === "self" && t.area.shape !== "single");
      });
      if (!helps) err(`${where}: a support needs a skill it can use on its allies`);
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
    e.blocked.forEach((h, i) => {
      if (distanceFromCentre(h) > e.arenaRadius) {
        err(`${where}: blocked hex ${key(h)} is outside the arena`);
      }
      if (e.blocked.findIndex((other) => key(other) === key(h)) !== i) {
        err(`${where}: blocked hex ${key(h)} is listed twice`);
      }
    });
    e.playerStarts.forEach((h, i) => place(`player start ${i + 1}`, h));
    if (e.playerStarts.length < c.rules.party.size) {
      err(`${where}: needs ${c.rules.party.size} player starts, has ${e.playerStarts.length}`);
    }

    // Walls must not seal anybody off: a fight nobody can reach never ends.
    const reachable = e.playerStarts[0]
      ? walkable(e.playerStarts[0], e.arenaRadius, blocked)
      : new Set<string>();
    e.playerStarts.forEach((h, i) => {
      if (!reachable.has(key(h))) {
        err(`${where}: player start ${i + 1} is walled off from player start 1`);
      }
    });

    const eliteNames = new Set<string>();
    e.monsters.forEach((m, i) => {
      const what = `monster ${i + 1} (${m.monster})`;
      if (!ids.monsters.has(m.monster)) err(`${where}: unknown monster "${m.monster}"`);
      place(what, m.position);
      if (!reachable.has(key(m.position))) err(`${where}: ${what} is walled off from the party`);
      if (!m.elite) return;

      // D14: an elite has a name of its own and at least one skill its kind does not have.
      const elite = `elite "${m.elite.name}"`;
      if (eliteNames.has(m.elite.name)) err(`${where}: two elites are called "${m.elite.name}"`);
      eliteNames.add(m.elite.name);
      if (m.elite.extraSkills.length === 0) err(`${where}: ${elite} needs an extra skill`);
      for (const id of m.elite.extraSkills) {
        const s = skills.get(id);
        if (!s) err(`${where}: ${elite} has unknown skill "${id}"`);
        else if (s.job !== undefined) err(`${where}: ${elite} uses job skill "${id}"`);
        if (monsters.get(m.monster)?.skills.includes(id)) {
          err(`${where}: ${elite} already has "${id}" as a ${m.monster}`);
        }
        const points = monsters.get(m.monster)?.actionPoints ?? c.rules.combat.actionPoints.perTurn;
        if ((s?.cost?.ap ?? 0) > points) {
          err(`${where}: ${elite} cannot pay for "${id}" with ${points} action points per turn`);
        }
      }
    });
  }

  // Tiers: a recommended level on some encounters and not on others is an oversight.
  const tiered = c.encounters.filter((e) => e.recommendedLevel !== undefined);
  if (tiered.length > 0) {
    for (const e of c.encounters) {
      if (e.recommendedLevel === undefined) {
        err(`encounters.${e.id}: missing recommendedLevel (the other encounters have one)`);
      }
    }
  }
};
