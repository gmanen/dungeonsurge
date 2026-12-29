/**
 * How hard a run is (Guillaume, 28 Dec 2026). A territory is made for its
 * `level` and a full party. A run in it is fitted by itself to the level of
 * the player's character and to how many companions come along; the player
 * then chooses how hard that is (difficulties.json). The numbers are in
 * `rules.run.scaling`. A higher level means more XP, more things and finer
 * ones; companions bring back materials for their own craft instead.
 */
import {
  indexContent,
  type CharacterBuild,
  type Content,
  type Difficulty,
} from "@dungeonsurge/content";
import type { UnitSpec } from "../combat/types.ts";
import { nearestOpen } from "../grid.ts";
import { hexKey } from "../hex.ts";
import type { Rng } from "../rng.ts";
import { walkGrid } from "./paths.ts";
import type { DungeonMap, GroupMonster, MonsterGroup, RunScale } from "./types.ts";

/** What a run is fitted to, and how many monsters of each group there are, as a share. */
export interface RunFit {
  scale: RunScale;
  monsters: number;
}

/** 1 at level 1, and `perLevel` more with each level. */
const grown = (perLevel: number, level: number): number => 1 + perLevel * (level - 1);

/** The difficulty chosen until the player says otherwise. */
export const usualDifficulty = (content: Content): Difficulty =>
  content.difficulties.find((d) => d.usual) ?? (content.difficulties[0] as Difficulty);

/**
 * How a run is fitted to a party, the player's character first. Null where nothing is: without a difficulty, and
 * where newcomers go in, whose every fight is set.
 */
export function fitRun(
  content: Content,
  options: {
    territory: string;
    party: ReadonlyArray<Pick<CharacterBuild, "level">>;
    difficulty?: string | undefined;
  },
): RunFit | null {
  if (options.difficulty === undefined) return null;
  const index = indexContent(content);
  const territory = index.territories.get(options.territory);
  if (!territory) throw new Error(`unknown territory "${options.territory}"`);
  if (territory.newcomers) return null;
  const chosen = index.difficulties.get(options.difficulty);
  if (!chosen) throw new Error(`unknown difficulty "${options.difficulty}"`);

  const { scaling } = content.rules.run;
  const companions = options.party.length - 1;
  const party = scaling.parties.find((p) => p.companions === companions);
  if (!party) throw new Error(`rules.run.scaling.parties has nothing for ${companions} companions`);

  const level = Math.max(1, (options.party[0]?.level ?? 1) + chosen.levels);
  const against = (perLevel: number): number =>
    grown(perLevel, level) / grown(perLevel, territory.level);
  return {
    monsters: chosen.monsters * party.monsters,
    scale: {
      difficulty: chosen.id,
      level,
      levels: level - territory.level,
      health: against(scaling.healthPerLevel) * party.health,
      damage: against(scaling.damagePerLevel) * party.damage,
      loot: grown(scaling.lootPerLevel, level) * chosen.loot,
      rarity: grown(scaling.rarityPerLevel, level) * chosen.rarity,
      xp: party.xp,
      pressure: chosen.pressure,
    },
  };
}

/** A monster as strong as the run asks for. */
export function scaledSpec(spec: UnitSpec, scale: RunScale | null): UnitSpec {
  if (!scale) return spec;
  const { health, damage, levels } = scale;
  return {
    ...spec,
    level: Math.max(1, spec.level + levels),
    maxHp: Math.max(1, Math.round(spec.maxHp * health)),
    // A blow is weapon and stat together, so both grow.
    attack: { ...spec.attack, damage: spec.attack.damage * damage },
    stats: Object.fromEntries(Object.entries(spec.stats).map(([id, n]) => [id, n * damage])),
  };
}

/** `n` rounded up or down by chance, so that it comes out right on average. No dice are rolled for a whole number. */
export function roundBy(rng: Rng, n: number): number {
  const whole = Math.floor(n + 1e-9);
  const rest = n - whole;
  return rest < 1e-6 ? whole : whole + (rng.chance(rest) ? 1 : 0);
}

/**
 * The groups of a dungeon with more or fewer monsters, each part of a group (those who are there, and each wave that
 * follows) by itself. Bosses stay as they are, and so does the first of a group, whom waves may wait for. More
 * monsters are more of the same, standing near them where the room has space.
 */
export function crowd(
  content: Content,
  map: DungeonMap,
  groups: readonly MonsterGroup[],
  share: number,
  rng: Rng,
): MonsterGroup[] {
  const { monsters } = indexContent(content);
  const isBoss = (m: GroupMonster): boolean =>
    m.elite?.boss !== undefined || monsters.get(m.monster)?.boss !== undefined;
  const grid = walkGrid(content, map);
  const taken = new Set([
    hexKey(map.start),
    ...groups.flatMap((g) => g.monsters.map((m) => hexKey(m.home))),
  ]);

  return groups.map((group) => {
    const room = new Set(map.rooms[group.room]?.hexes);
    const first = group.monsters[0];
    const gone = new Set<GroupMonster>();
    const more: GroupMonster[] = [];
    for (const wave of new Set(group.monsters.map((m) => m.wave))) {
      const plain = group.monsters.filter((m) => m.wave === wave && !isBoss(m));
      if (plain.length === 0) continue;
      const wanted = Math.max(1, roundBy(rng, plain.length * share));
      for (const m of rng
        .shuffle(plain.filter((m) => m !== first))
        .slice(0, plain.length - Math.min(wanted, plain.length)))
        gone.add(m);
      for (let n = plain.length; n < wanted; n++) {
        const { elite: _, ...like } = rng.pick(plain);
        const home = nearestOpen(
          grid,
          like.home,
          (h) => room.has(hexKey(h)) && !taken.has(hexKey(h)),
        );
        if (!home) break;
        taken.add(hexKey(home));
        more.push({ ...like, home });
      }
    }
    return { ...group, monsters: [...group.monsters.filter((m) => !gone.has(m)), ...more] };
  });
}
