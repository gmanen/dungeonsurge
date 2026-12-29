import { skillsOf } from "@dungeonsurge/content";
import { describe, expect, it } from "vitest";
import {
  createCombat,
  ELITE_TAG,
  encounterSetup,
  monsterUnitSpec,
  partyBuilds,
  hexKey,
  hexToWorld,
  stepCombat,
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
      stats: monster.stats,
      strike: monster.attack.move,
      attack: { damage: monster.attack.damage, stat: monster.attack.stat, reach: 0 },
      speed: monster.speed,
      armor: monster.armor ?? 0,
    });
    expect(Object.keys(unit.skills)).toEqual(skillsOf(monster));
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

  it("whoever a dungeon leads up to is marked for it in the fight, and nobody else", () => {
    expect(monsterUnitSpec(content, "hask").boss).toEqual({ entrance: "hammer-fall" });
    expect(monsterUnitSpec(content, "giant-rat").boss).toBeUndefined();
    const boss = { entrance: "web-spit" };
    const elite = { name: "Old Gnawer", extraSkills: ["web-spit"], boss };
    expect(monsterUnitSpec(content, "giant-rat", elite).boss).toEqual(boss);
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
      expect(players.map((u) => u.at)).toEqual(
        encounter.playerStarts.slice(0, starter.length).map(hexToWorld),
      );
      expect(players.map((u) => u.spec.name)).toEqual(starter.map((b) => b.name));

      const monsters = setup.units.filter((u) => u.team === "monsters");
      expect(monsters.map((u) => u.at)).toEqual(
        encounter.monsters.map((m) => hexToWorld(m.position)),
      );
      expect(monsters.map((u) => u.spec.sourceId)).toEqual(
        encounter.monsters.map((m) => m.monster),
      );
      for (const h of encounter.blocked) expect(setup.floor).not.toContain(hexKey(h));
      expect(setup.waves).toHaveLength(encounter.waves?.length ?? 0);

      const state = createCombat(content, setup);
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
      const state = createCombat(content, setup);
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
      expect(unit.maxHp).toBeGreaterThan(plain.maxHp);
      expect(elite.extraSkills.length).toBeGreaterThan(0);
      for (const skill of elite.extraSkills) {
        expect(plain.skills[skill]).toBeUndefined();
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
      let used = false;
      for (let seed = 1; seed <= 5 && !used; seed++) {
        let state = createCombat(
          content,
          encounterSetup(content, { encounter, party: starter, seed }),
        );
        expect(state.units[id]?.name).toBe(elite.name);
        while (!state.winner && state.time < 60 && !used) {
          const step = stepCombat(content, state, {}, 5);
          state = step.state;
          used = step.events.some(
            (e) => e.type === "moveStruck" && e.unit === id && active.includes(e.move),
          );
        }
      }
      expect(used, `${elite.name} never used ${active.join(" or ")}`).toBe(true);
    },
    60_000,
  );

  it("a wave comes in once few enough of the one before are left", () => {
    const setup = encounterSetup(content, { encounter: "goblin-raid", party: starter, seed: 1 });
    const state = createCombat(content, setup);
    expect(state.reserve).toHaveLength(1);
    const { when } = state.reserve[0]!;
    if (!("standing" in when)) throw new Error("the raid's wave waits for something else");
    const { standing } = when;
    const first = Object.values(state.units).filter((u) => u.team === "monsters");
    expect(first.length).toBeGreaterThan(standing);
    for (const u of first.slice(standing)) {
      u.downed = true;
      u.hp = 0;
    }
    const step = stepCombat(content, state);
    const arrived = step.events.find((e) => e.type === "waveArrived");
    expect(arrived?.type === "waveArrived" && arrived.units.length).toBeGreaterThan(0);
    expect(step.state.reserve).toHaveLength(0);
    expect(step.state.winner).toBeNull();
  });
});
