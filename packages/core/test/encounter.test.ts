import { describe, expect, it } from "vitest";
import {
  createCombat,
  ELITE_TAG,
  encounterSetup,
  monsterUnitSpec,
  partyBuilds,
  simulateFight,
} from "../src/index.ts";
import { content } from "./helpers.ts";

const starter = partyBuilds(content, "starter");
const monsterById = (id: string) => content.monsters.find((m) => m.id === id)!;

/** Every elite placed by an encounter in the data. */
const elites = content.encounters.flatMap((encounter) =>
  encounter.monsters.flatMap((placed, i) =>
    placed.elite ? [{ encounter: encounter.id, index: i, placed, elite: placed.elite }] : [],
  ),
);

describe("monsters", () => {
  it.each(content.monsters.map((m) => m.id))("%s becomes a unit straight from the data", (id) => {
    const monster = monsterById(id);
    const unit = monsterUnitSpec(content, id);
    expect(unit).toMatchObject({
      name: monster.name,
      kind: "monster",
      sourceId: id,
      level: monster.level,
      ai: monster.ai,
      stats: monster.stats,
      attack: monster.attack,
      armor: monster.armor ?? 0,
    });
    expect(unit.loadout).toEqual(monster.skills);
    expect(unit.tags).toEqual(monster.tags);
  });

  it("an unknown monster is refused by name", () => {
    expect(() => monsterUnitSpec(content, "dragon")).toThrow(/unknown monster "dragon"/);
  });

  it("an elite has its own name, an extra skill and better stats (D14)", () => {
    const plain = monsterUnitSpec(content, "giant-rat");
    const elite = monsterUnitSpec(content, "giant-rat", {
      name: "Old Gnawer",
      extraSkills: ["web-spit"],
    });
    const { statBonus, levelBonus } = content.rules.elite;
    expect(elite.name).toBe("Old Gnawer");
    expect(elite.tags).toContain(ELITE_TAG);
    expect(plain.tags).not.toContain(ELITE_TAG);
    expect(elite.loadout).toContain("web-spit");
    expect(elite.level).toBe(plain.level + levelBonus);
    expect(elite.stats.con).toBe(plain.stats.con! + statBonus);
  });
});

describe("encounters", () => {
  it("the first fights of the sandbox are still there", () => {
    const ids = content.encounters.map((e) => e.id);
    expect(ids).toEqual(expect.arrayContaining(["rat-cellar", "goblin-camp"]));
    expect(content.parties.map((p) => p.id)).toContain("starter");
  });

  it.each(content.encounters.map((e) => e.id))(
    "%s places the party on the player starts and the monsters where the data says",
    (id) => {
      const encounter = content.encounters.find((e) => e.id === id)!;
      const setup = encounterSetup(content, { encounter: id, party: starter, seed: 1 });

      const players = setup.units.filter((u) => u.team === "players");
      expect(players.map((u) => u.position)).toEqual(
        encounter.playerStarts.slice(0, starter.length),
      );
      expect(players.map((u) => u.spec.name)).toEqual(starter.map((b) => b.name));

      const monsters = setup.units.filter((u) => u.team === "monsters");
      expect(monsters.map((u) => u.position)).toEqual(encounter.monsters.map((m) => m.position));
      expect(monsters.map((u) => u.spec.sourceId)).toEqual(
        encounter.monsters.map((m) => m.monster),
      );
      expect(setup.arenaRadius).toBe(encounter.arenaRadius);
      expect(setup.blocked).toEqual(encounter.blocked);

      // The engine accepts the layout: nobody on a wall, on another unit or off the arena.
      const { state } = createCombat(content, setup);
      expect(Object.keys(state.units)).toHaveLength(setup.units.length);
    },
  );

  it("an unknown encounter or party is refused by name", () => {
    expect(() => encounterSetup(content, { encounter: "moon", party: starter, seed: 1 })).toThrow(
      /unknown encounter "moon"/,
    );
    expect(() => partyBuilds(content, "nobody")).toThrow(/unknown party "nobody"/);
  });

  it("a party too large for the player starts is refused", () => {
    const encounter = content.encounters[0]!;
    const crowd = Array.from({ length: encounter.playerStarts.length + 1 }, () => starter[0]!);
    expect(() =>
      encounterSetup(content, { encounter: encounter.id, party: crowd, seed: 1 }),
    ).toThrow(/has room for/);
  });
});

describe("elites in the encounters (D14 preview)", () => {
  it("at least one encounter has an elite", () => {
    expect(elites.length).toBeGreaterThan(0);
  });

  it.each(elites.map((e) => [e.elite.name, e.encounter, e] as const))(
    "%s is in the fight at %s, with its name, its mark and its extra skill",
    (_name, _encounter, { encounter, index, placed, elite }) => {
      const setup = encounterSetup(content, { encounter, party: starter, seed: 1 });
      const { state } = createCombat(content, setup);
      const unit = Object.values(state.units).find(
        (u) => u.team === "monsters" && u.name === elite.name,
      );
      expect(unit, `${elite.name} is not in the fight`).toBeDefined();
      if (!unit) return;

      const plain = monsterUnitSpec(content, placed.monster);
      expect(unit.id).toBe(`m${index + 1}`);
      expect(unit.sourceId).toBe(placed.monster);
      expect(unit.tags).toContain(ELITE_TAG);
      expect(unit.level).toBe(plain.level + content.rules.elite.levelBonus);
      expect(unit.maxHp).toBeGreaterThan(plainMaxHp(placed.monster));
      expect(elite.extraSkills.length).toBeGreaterThan(0);
      for (const skill of elite.extraSkills) {
        expect(plain.loadout).not.toContain(skill);
        expect(unit.loadout).toContain(skill);
        expect(unit.skills[skill]).toBeGreaterThan(0);
      }
    },
  );

  it.each(elites.map((e) => [e.elite.name, e.encounter, e] as const))(
    "%s uses the active skills that make it an elite at %s",
    (_name, _encounter, { encounter, index, elite }) => {
      const id = `m${index + 1}`;
      const active = elite.extraSkills.filter(
        (skill) => content.skills.find((s) => s.id === skill)?.kind === "active",
      );
      // An elite whose extra skills are all reactions or passives has nothing to choose.
      if (active.length === 0) return;

      let used = 0;
      for (let seed = 1; seed <= 10; seed++) {
        const fight = simulateFight(
          content,
          encounterSetup(content, { encounter, party: starter, seed }),
        );
        const report = fight.units.find((u) => u.id === id)!;
        expect(report.name).toBe(elite.name);
        expect(report.elite).toBe(true);
        if (active.some((skill) => (report.skillsUsed[skill] ?? 0) > 0)) used++;
      }
      expect(used, `${elite.name} never used ${active.join(" or ")}`).toBeGreaterThan(0);
    },
    60_000,
  );
});

/** Max HP of the plain monster, as the engine computes it. */
function plainMaxHp(monsterId: string): number {
  const { state } = createCombat(content, {
    seed: 1,
    arenaRadius: 2,
    blocked: [],
    units: [
      {
        spec: monsterUnitSpec(content, monsterId),
        team: "monsters",
        position: { q: 0, r: 0 },
      },
    ],
  });
  return Object.values(state.units)[0]!.maxHp;
}
