/** From a build to the unit that fights: stats, attack, armor, skills, loadout and on-hit effects. */
import {
  readyBuilds,
  type CharacterBuild,
  type Content,
  type ItemInstance,
} from "@dungeonsurge/content";
import { describe, expect, it } from "vitest";
import { buildUnitSpec, jobPoints, knownSkills, validateBuild } from "../src/index.ts";
import { content } from "./helpers.ts";

const preset = (id: string): CharacterBuild => {
  const build = readyBuilds(content).find((p) => p.id === id);
  if (!build) throw new Error(`no preset ${id}`);
  return JSON.parse(JSON.stringify(build)) as CharacterBuild;
};

/** The real data with an edit, for rules the real data does not exercise yet. */
const contentWith = (edit: (c: Content) => void): Content => {
  const copy = JSON.parse(JSON.stringify(content)) as Content;
  edit(copy);
  return copy;
};

const item = (id: string, rarity = "common", ...affixes: string[]): ItemInstance => ({
  item: id,
  rarity,
  affixes,
});

const base = content.rules.character.baseStat;

describe("building a character", () => {
  it("counts job points as the points spent on that job's skills (D9)", () => {
    expect(jobPoints(content, preset("warrior-sword-and-board"))).toEqual({
      adventurer: 1,
      warrior: 11,
    });
  });

  it("gives a sword-and-shield Warrior the sword's attack, armor from every piece and the shield's block", () => {
    const unit = buildUnitSpec(content, preset("warrior-sword-and-board"));
    expect(unit.attack).toEqual({ reach: 0, damage: 6, stat: "str" });
    expect(unit.chain).toEqual(["blade-1", "blade-2", "blade-3"]);
    expect(unit.armor).toBe(2 + 1 + 3 + 1);
    expect(unit.skills["shield-block"]).toBe(1);
    expect(unit.loadout).toEqual(["swipe", "charge", "provoke", "crushing-blow", "first-aid"]);
  });

  it("adds job stat bonuses and gear affixes to the base stats", () => {
    const unit = buildUnitSpec(content, preset("warrior-sword-and-board"));
    // 11 Warrior points: +4 STR, +4 DEX, +6 CON from the pattern; "of the Bear" adds +2 CON.
    expect(unit.stats).toMatchObject({
      str: base + 4,
      dex: base + 4,
      con: base + 6 + 2,
      agi: base,
    });
  });

  it("has every stat of the game, even those nothing raised", () => {
    const unit = buildUnitSpec(content, preset("mage-fire"));
    expect(Object.keys(unit.stats)).toEqual(content.stats.map((s) => s.id));
  });

  it("a Knight gains the Knight's stats for points spent on Knight skills", () => {
    const build = preset("knight-shield-wall");
    build.equipment = [];
    const unit = buildUnitSpec(content, build);
    // 11 Warrior points: +4 STR, +6 CON. 8 Knight points: +5 STR, +8 CON.
    expect(jobPoints(content, build)).toEqual({ adventurer: 1, warrior: 11, knight: 8 });
    expect(unit.stats).toMatchObject({ str: base + 4 + 5, con: base + 6 + 8 });
    expect(unit.tags).toEqual(["adventurer", "warrior", "knight"]);
  });
});

describe("weapons set the basic attack", () => {
  it("fights unarmed without a weapon", () => {
    const build = preset("mage-fire");
    build.equipment = [];
    const { style, ...unarmed } = content.rules.combat.unarmed;
    const unit = buildUnitSpec(content, build);
    expect(unit.attack).toMatchObject(unarmed);
    expect(unit.chain).toEqual(content.combat.styles.find((x) => x.id === style)?.chain);
  });

  it("a spear hits two hexes away, a longbow six, a wand four with intelligence", () => {
    const build = preset("warrior-sword-and-board");
    const fightWith = (weapon: string) =>
      buildUnitSpec(content, { ...build, equipment: [item(weapon)] });
    expect(fightWith("spear")).toMatchObject({ strike: "spear-strike", attack: { stat: "str" } });
    expect(fightWith("longbow")).toMatchObject({ strike: "bow-strike", attack: { stat: "dex" } });
    expect(fightWith("wand")).toMatchObject({ strike: "wand-strike", attack: { stat: "int" } });
  });

  it("a Long spear reaches farther", () => {
    const build = preset("warrior-sword-and-board");
    build.equipment = [item("spear", "uncommon", "long")];
    expect(buildUnitSpec(content, build).attack.reach).toBeGreaterThan(0);
  });

  it("the same gear listed in another order gives the same unit", () => {
    const build = preset("knight-shield-wall");
    const reversed = { ...build, equipment: [...build.equipment].reverse() };
    expect(buildUnitSpec(content, reversed)).toEqual(buildUnitSpec(content, build));
  });

  it("with a weapon in each hand, the main hand strikes", () => {
    // A parrying dagger: a weapon for the off hand, which the real data does not have yet.
    const dualWield = contentWith((c) => {
      c.items.push({
        id: "parrying-dagger",
        name: "Parrying Dagger",
        kind: "weapon",
        symbol: "dagger",
        occupies: ["off-hand"],
        attack: { style: "dagger", damage: 3, stat: "dex" },
        stats: { agi: 1 },
      });
      c.affixes.find((a) => a.id === "barbed")!.slots.push("off-hand");
      c.affixes.find((a) => a.id === "long")!.slots.push("off-hand");
      c.affixes.find((a) => a.id === "of-strength")!.slots.push("off-hand");
    });
    const build = preset("warrior-sword-and-board");
    const sword = item("short-sword", "uncommon", "heavy");
    const offHand = (...affixes: string[]) => item("parrying-dagger", "uncommon", ...affixes);

    // Whatever the order, the sword in the main hand makes the attack.
    for (const equipment of [
      [sword, offHand("barbed")],
      [offHand("barbed"), sword],
    ]) {
      const unit = buildUnitSpec(dualWield, { ...build, equipment });
      expect(unit.attack).toEqual({ reach: 0, damage: 6, stat: "str" });
      expect(unit.strike).toBe("sword-strike");
      // The off-hand weapon does not strike: its on-hit affix stays out, the sword's applies.
      expect(unit.onHit.map((e) => e.apply.type)).toEqual(["push"]);
    }

    // Its reach affix does not lengthen the sword.
    const long = buildUnitSpec(dualWield, { ...build, equipment: [sword, offHand("long")] });
    expect(long.attack.reach).toBe(0);

    // Its own stats and stat affixes still count.
    const plain = buildUnitSpec(dualWield, { ...build, equipment: [sword] });
    const strong = buildUnitSpec(dualWield, {
      ...build,
      equipment: [sword, offHand("of-strength")],
    });
    expect(strong.stats.agi).toBe(plain.stats.agi! + 1);
    expect(strong.stats.str).toBe(plain.stats.str! + 2);

    // Alone, the off-hand weapon is the one that strikes.
    const alone = buildUnitSpec(dualWield, { ...build, equipment: [offHand("barbed")] });
    expect(alone.attack).toEqual({ reach: 0, damage: 3, stat: "dex" });
    expect(alone.onHit.map((e) => e.apply.type)).toEqual(["status"]);
  });
});

describe("gear affixes", () => {
  it("passes weapon on-hit affixes to the unit", () => {
    const unit = buildUnitSpec(content, preset("warrior-sword-and-board"));
    expect(unit.onHit).toEqual([
      {
        kind: "on-hit",
        chance: 0.3,
        apply: { type: "status", status: "bleed", seconds: 6, potency: 1 },
      },
    ]);
  });

  it("an on-hit affix on a shield applies to the weapon's hits, after the weapon's own", () => {
    const build = preset("warrior-sword-and-board");
    build.equipment = [
      item("wooden-shield", "uncommon", "smouldering"),
      item("short-sword", "uncommon", "barbed"),
    ];
    const unit = buildUnitSpec(content, build);
    expect(unit.onHit.map((e) => e.apply)).toMatchObject([
      { type: "status", status: "bleed", seconds: 6, potency: 1 },
      { type: "ground", ground: "burning-ground" },
    ]);
  });

  it("an epic weapon brings all three of its on-hit effects", () => {
    const build = preset("warrior-sword-and-board");
    build.equipment = [item("spear", "epic", "barbed", "venomous", "snaring")];
    const unit = buildUnitSpec(content, build);
    expect(unit.onHit.map((e) => (e.apply.type === "status" ? e.apply.status : ""))).toEqual([
      "bleed",
      "poison",
      "root",
    ]);
  });

  it("heavy armor trades agility for armor, light armor does the opposite", () => {
    const build = preset("warrior-sword-and-board");
    const wearing = (body: string) => buildUnitSpec(content, { ...build, equipment: [item(body)] });
    const plate = wearing("plate-armor");
    const leathers = wearing("scout-leathers");
    expect(plate.armor).toBeGreaterThan(leathers.armor);
    expect(plate.stats.agi).toBeLessThan(base);
    expect(leathers.stats.agi).toBeGreaterThan(base);
  });

  it("a stat never drops below zero, however heavy the gear", () => {
    const build = preset("warrior-sword-and-board");
    build.equipment = [item("warhammer"), item("plate-armor")];
    const leaden = contentWith((c) => (c.rules.character.baseStat = 1));
    expect(buildUnitSpec(leaden, build).stats.agi).toBe(0);
  });

  it("a tower shield grants the same block as a wooden shield, with more armor", () => {
    const build = preset("warrior-sword-and-board");
    const holding = (shield: string) =>
      buildUnitSpec(content, { ...build, equipment: [item(shield)] });
    expect(holding("tower-shield").skills["shield-block"]).toBe(1);
    expect(holding("tower-shield").armor).toBeGreaterThan(holding("wooden-shield").armor);
  });
});

describe("skills and loadout of the unit", () => {
  it("knows every skill it spent points on, at that level", () => {
    const unit = buildUnitSpec(content, preset("mage-fire"));
    // Plus the Mage's signature mechanic, which comes with the job and costs no points.
    expect(unit.skills).toEqual({
      "keen-eye": 1,
      "elemental-attunement": 1,
      firebolt: 5,
      "frost-nova": 3,
      "spark-line": 3,
    });
  });

  it("a Knight who learned Cleave keeps Swipe's levels under it (D10)", () => {
    const unit = buildUnitSpec(content, preset("knight-cleaver"));
    expect(unit.skills).toMatchObject({ swipe: 5, cleave: 5 });
    expect(unit.loadout).toContain("cleave");
    expect(unit.loadout).not.toContain("swipe");
  });

  it("a loadout that still lists Swipe fights with Cleave once Cleave is learned (D7)", () => {
    const build = preset("knight-cleaver");
    build.loadout = ["swipe", "charge", "cleave"];
    expect(buildUnitSpec(content, build).loadout).toEqual(["cleave", "charge"]);
  });

  it("only active skills the unit knows go into the fight", () => {
    const build = preset("warrior-sword-and-board");
    build.loadout = ["swipe", "toughness", "heal", "swipe", "fly"];
    expect(buildUnitSpec(content, build).loadout).toEqual(["swipe"]);
  });

  it("knows the innate skills of its jobs at level 1 without spending points", () => {
    const withInnate = contentWith((c) => {
      c.skills.push({
        id: "battle-instinct",
        name: "Battle Instinct",
        job: "warrior",
        kind: "passive",
        maxLevel: 1,
        prerequisites: [],
        innate: true,
        description: "A Warrior signature mechanic.",
      });
    });
    expect(buildUnitSpec(withInnate, preset("warrior-sword-and-board")).skills).toMatchObject({
      "battle-instinct": 1,
    });
    expect(
      buildUnitSpec(withInnate, preset("mage-fire")).skills["battle-instinct"],
    ).toBeUndefined();
    expect(knownSkills(withInnate, preset("warrior-sword-and-board"))).toEqual({
      "first-aid": 1,
      swipe: 4,
      charge: 3,
      toughness: 2,
      provoke: 1,
      "crushing-blow": 1,
      "shield-block": 1,
      "battle-instinct": 1,
    });
  });

  it("a companion knows what is special about it for no points, and nobody else does", () => {
    const withOath = contentWith((c) => {
      c.skills.push({
        id: "oath",
        name: "Oath",
        kind: "passive",
        maxLevel: 1,
        prerequisites: [],
        description: "Harder to bring down.",
        passive: [{ type: "maxHp", amount: 25 }],
      });
      c.companions.find((x) => x.id === "dorn")!.special = { about: "Stubborn.", skill: "oath" };
    });
    const build = (c: Content, id: string) => readyBuilds(c).find((b) => b.id === id)!;
    const dorn = build(withOath, "dorn");
    expect(validateBuild(withOath, dorn)).toEqual([]);
    expect(buildUnitSpec(withOath, dorn).maxHp).toBe(
      buildUnitSpec(content, build(content, "dorn")).maxHp + 25,
    );
    expect(knownSkills(withOath, build(withOath, "hale")).oath).toBeUndefined();
  });
});
