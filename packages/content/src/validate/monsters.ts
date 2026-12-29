import { skillsOf } from "../families.ts";
import type { Content, Monster, Skill } from "../schemas/index.ts";
import type { CheckContext, Checker } from "./context.ts";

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

/** A monster decides by a skill's `use`, and never answers or opens for a player. */
function checkUses(
  err: (message: string) => void,
  where: string,
  ids: readonly string[],
  skills: ReadonlyMap<string, Skill>,
): void {
  for (const id of ids) {
    const skill = skills.get(id);
    if (!skill?.move) continue;
    if (!skill.use) err(`${where}: "${id}" does not say when it is used (\`use\`)`);
    else if (!["attack", "hurt", "fighting"].includes(skill.use.when))
      err(`${where}: "${id}" is used on "${skill.use.when}", which monsters do not do`);
  }
}

/** What an elite can do that its kind can't: at least one thing, and nothing of a job's. */
function checkExtraSkills(
  err: (message: string) => void,
  where: string,
  extra: readonly string[],
  monster: string,
  monsters: ReadonlyMap<string, Content["monsters"][number]>,
  skills: ReadonlyMap<string, Skill>,
): void {
  checkUses(err, where, extra, skills);
  if (extra.length === 0) err(`${where} needs an extra skill`);
  for (const id of extra) {
    const s = skills.get(id);
    if (!s) err(`${where} has unknown skill "${id}"`);
    else if (s.job !== undefined) err(`${where} uses job skill "${id}"`);
    const kind = monsters.get(monster);
    if (kind && skillsOf(kind).includes(id)) err(`${where} already has "${id}" as a ${monster}`);
  }
}

/** How much taller or smaller than its kind a variant may be: all of them are hit alike. */
const VARIED = 0.1;

/** Variants show the same monster: about as large, out of the same file, and each its own look. */
function checkVariants(
  err: (message: string) => void,
  where: string,
  { model, scale, variants = [] }: Content["monsters"][number]["figure"],
): void {
  const seen = new Set([model]);
  variants.forEach((v, i) => {
    const at = `${where}.figure.variants[${i}]`;
    if (Math.abs(v.scale / scale - 1) > VARIED + 1e-9)
      err(`${at}: scale ${v.scale} is too far from the monster's own ${scale}`);
    if (v.model.split(":")[0] !== model?.split(":")[0])
      err(`${at}: "${v.model}" is not from the file of the monster's own model`);
    if (seen.has(v.model)) err(`${at}: "${v.model}" is there twice`);
    seen.add(v.model);
  });
}

/** Skills that come later: known ones, each once, and each step above the one before. */
function checkLater(
  err: (message: string) => void,
  where: string,
  { skills: first, later = [] }: Monster,
  skills: ReadonlyMap<string, Skill>,
): void {
  const seen = new Set(first);
  later.forEach((step, i) => {
    const before = later[i - 1];
    if (before && step.level <= before.level)
      err(`${where}.later: level ${step.level} comes after level ${before.level}`);
    for (const id of step.skills) {
      const s = skills.get(id);
      if (!s) err(`${where}.later: unknown skill "${id}"`);
      else if (s.job !== undefined) err(`${where}.later: uses job skill "${id}"`);
      if (seen.has(id)) err(`${where}.later: it already has "${id}"`);
      seen.add(id);
    }
  });
}

/** A family's way of fighting names statuses and a move that exist, and gets up with a blow one can walk out of. */
function checkFamilies({ c, err, ids }: CheckContext): void {
  const used = new Set(c.monsters.map((m) => m.family));
  for (const { id, manner } of c.families) {
    const where = `families.${id}`;
    if (!used.has(id)) err(`${where}: no monster is of this family`);
    for (const s of [...(manner.preysOn ?? []), ...(manner.avenges ? [manner.avenges.status] : [])])
      if (!ids.statuses.has(s)) err(`${where}: unknown status "${s}"`);
    const blow = manner.rises?.blow;
    const move = c.combat.moves.find((m) => m.id === blow?.move);
    if (blow && !move) err(`${where}: unknown move "${blow.move}"`);
    if (move && move.shape.type !== "circle")
      err(`${where}: gets up with "${move.id}", which does not strike all round`);
  }
}

/** Monsters, encounters and their arenas. */
export const checkMonsters: Checker = (ctx) => {
  const { c, err, ids, checkStatMap } = ctx;
  checkFamilies(ctx);
  const families = new Set(c.families.map((f) => f.id));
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
    checkLater(err, where, m, skills);
    checkUses(err, where, skillsOf(m), skills);
    if (!families.has(m.family)) err(`${where}: unknown family "${m.family}"`);
    if (m.boss && !m.skills.includes(m.boss.entrance))
      err(`${where}: comes in with "${m.boss.entrance}", which is not one of its skills`);
    checkVariants(err, where, m.figure);
  }

  const props = new Map(c.props.map((p) => [p.id, p]));
  for (const a of c.arenas) {
    const where = `arenas.${a.id}`;
    if (!ids.biomes.has(a.biome)) err(`${where}: unknown biome "${a.biome}"`);
    for (const id of [...Object.values(a.arches), a.fire, ...a.blocks, ...Object.values(a.corners)])
      if (!props.has(id)) err(`${where}: unknown prop "${id}"`);
    // Nobody walks there in the rules, so it must look like it.
    for (const id of [a.fire, ...a.blocks])
      if (props.get(id)?.blocksMove === false)
        err(`${where}: "${id}" stands in the way, but one can walk through that prop`);
    if (props.get(a.fire) && !props.get(a.fire)?.light)
      err(`${where}: its fire "${a.fire}" gives no light`);
  }

  for (const e of c.encounters) {
    const where = `encounters.${e.id}`;
    if (!ids.arenas.has(e.arena)) err(`${where}: unknown arena "${e.arena}"`);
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
    const waves = [e.monsters, ...(e.waves ?? []).map((w) => w.monsters)];
    waves.flat().forEach((m, i) => {
      const what = `monster ${i + 1} (${m.monster})`;
      if (!ids.monsters.has(m.monster)) err(`${where}: unknown monster "${m.monster}"`);
      place(what, m.position);
      if (!reachable.has(key(m.position))) err(`${where}: ${what} is walled off from the party`);
      if (!m.elite) return;

      // D14: an elite has a name of its own and at least one skill its kind does not have.
      const elite = `elite "${m.elite.name}"`;
      if (eliteNames.has(m.elite.name)) err(`${where}: two elites are called "${m.elite.name}"`);
      eliteNames.add(m.elite.name);
      const known = [...(monsters.get(m.monster)?.skills ?? []), ...m.elite.extraSkills];
      if (m.elite.boss && !known.includes(m.elite.boss.entrance))
        err(`${where}: ${elite} comes in with "${m.elite.boss.entrance}", which it can't do`);
      checkExtraSkills(err, `${where}: ${elite}`, m.elite.extraSkills, m.monster, monsters, skills);
    });
  }

  // Elites met on the harder runs.
  const called = new Set<string>();
  for (const e of c.elites) {
    const where = `elites.${e.id}`;
    for (const id of e.monsters) {
      const monster = monsters.get(id);
      if (!monster) err(`${where}: unknown monster "${id}"`);
      if (monster?.boss) err(`${where}: "${id}" is a boss, and those are never elites on the way`);
      checkExtraSkills(err, `${where}: a ${id}`, e.extraSkills, id, monsters, skills);
    }
    for (const name of e.names) {
      if (called.has(name)) err(`${where}: another elite is called "${name}" too`);
      called.add(name);
    }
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
