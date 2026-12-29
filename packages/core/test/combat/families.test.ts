import { indexContent, type Content, type Manner } from "@dungeonsurge/content";
import { describe, expect, it } from "vitest";
import { monsterUnitSpec, moveOf } from "../../src/index.ts";
import { content } from "../helpers.ts";
import { begin, body, of, play, scene, suffer, unit, type Scene } from "./helpers.ts";

/** Nobody of the party strikes or falls, and nobody has a skill ready: only how they move is seen. */
const calm = (sc: Scene): Scene => {
  for (const u of Object.values(sc.state.units)) {
    if (u.team === "players") u.hp = u.maxHp = 1e6;
    for (const id of u.loadout) sc.state.bodies[u.id]!.ready[id] = 1e6;
  }
  return sc;
};
const gap = (sc: Scene, a: string, b: string): number =>
  Math.hypot(body(sc, a).pos.x - body(sc, b).pos.x, body(sc, a).pos.y - body(sc, b).pos.y);
const kill = (sc: Scene, id: string): void => {
  unit(sc, id).hp = 1;
  begin(sc, "brakk", "blade-1", id);
};
const manner = (family: string): Manner => indexContent(content).families.get(family)!.manner;

describe("rats", () => {
  it("bite and get out of reach again, then come back", () => {
    const sc = calm(
      scene({ brakk: [0, 0], monsters: [["cellar-rat", [1.1, 0]]] }, { awake: true }),
    );
    let farthest = 0;
    let bites = 0;
    while (sc.state.time < 8) {
      bites += of(play(sc, content.combat.tickSeconds), "moveStruck").length;
      if (bites === 1) farthest = Math.max(farthest, gap(sc, "m1", "brakk"));
    }
    expect(farthest).toBeGreaterThan(2);
    expect(bites).toBeGreaterThan(1);
  });

  it("go wild when one of them falls, but only in dungeons deep enough for it", () => {
    const { from } = manner("rats").avenges!;
    for (const level of [from! - 1, from!]) {
      const sc = scene({
        brakk: [0, 0],
        monsters: [
          ["cellar-rat", [1, 0]],
          ["cellar-rat", [3, 1]],
        ],
      });
      for (const id of ["m1", "m2"])
        unit(sc, id).manner = monsterUnitSpec(content, "cellar-rat", undefined, level).manner!;
      kill(sc, "m1");
      play(sc, 0.3);
      expect(unit(sc, "m1").downed).toBe(true);
      expect(unit(sc, "m2").statuses.map((s) => s.status)).toEqual(
        level === from ? [manner("rats").avenges!.status] : [],
      );
    }
  });
});

describe("goblins", () => {
  it("archers stand behind whoever has a shield", () => {
    const sc = calm(
      scene(
        {
          brakk: [0, 0],
          monsters: [
            ["goblin-doorkeeper", [2, 0]],
            ["goblin-lookout", [2, 3]],
          ],
        },
        { awake: true },
      ),
    );
    play(sc, 5);
    expect(gap(sc, "m2", "brakk")).toBeGreaterThan(gap(sc, "m1", "brakk") + 1);
    const [front, back] = [body(sc, "m1").pos, body(sc, "m2").pos];
    expect(Math.abs(Math.atan2(front.y, front.x) - Math.atan2(back.y, back.x))).toBeLessThan(0.6);
  });

  const troop = (first: string) =>
    calm(
      scene(
        {
          brakk: [0, 0],
          monsters: [
            [first, [1.2, 0]],
            ["goblin-bruiser", [2.5, 1]],
            ["goblin-bruiser", [2.5, -1]],
          ],
        },
        { awake: true },
      ),
    );

  it("run for it when one of them falls, once, and come back", () => {
    const sc = troop("goblin-lookout");
    kill(sc, "m1");
    const before = gap(sc, "m2", "brakk");
    expect(
      of(play(sc, 1.5), "routed")
        .flatMap((e) => e.units)
        .toSorted(),
    ).toEqual(["m2", "m3"]);
    expect(gap(sc, "m2", "brakk")).toBeGreaterThan(before + 1);
    play(sc, 5);
    expect(gap(sc, "m2", "brakk")).toBeLessThan(4);
    body(sc, "m2").pos = { x: 1.2, y: 0 };
    kill(sc, "m2");
    expect(of(play(sc, 1), "routed")).toEqual([]);
  });

  it("hold while their leader stands, and all run when the leader falls", () => {
    const sc = troop("goblin-lookout");
    const led = troop("goblin-chief");
    unit(sc, "m2").tags = [...unit(sc, "m2").tags, "elite"];
    kill(sc, "m1");
    expect(of(play(sc, 1), "routed")).toEqual([]);
    kill(led, "m1");
    expect(of(play(led, 1), "routed").flatMap((e) => e.units)).toHaveLength(2);
  });
});

describe("spiders", () => {
  it("make for somebody's back, and keep further away than rats while they wait", () => {
    const wait = (who: string) => {
      const sc = calm(
        scene(
          {
            brakk: [0, 0],
            monsters: [
              [who, [2, 0.5]],
              [who, [2, -0.5]],
              [who, [3, 0]],
            ],
          },
          { awake: true },
        ),
      );
      let [far, behind, n] = [0, 0, 0];
      while (sc.state.time < 14) {
        play(sc, 0.1, { aim: { x: 9, y: 0 } });
        if (sc.state.time < 4) continue;
        for (const id of ["m1", "m2", "m3"]) {
          far += gap(sc, id, "brakk");
          behind += body(sc, id).pos.x < 0 ? 1 : 0;
          n++;
        }
      }
      return { far: far / n, behind: behind / n };
    };
    const [spiders, rats] = [wait("cellar-spider"), wait("cellar-rat")];
    expect(spiders.behind).toBeGreaterThan(0.6);
    expect(spiders.far).toBeGreaterThan(rats.far);
  });

  it("go for whoever is stuck in a web", () => {
    const at = (stuck: boolean) => {
      const sc = calm(
        scene(
          { brakk: [0, 0], companions: { dorn: [0, 3] }, monsters: [["cellar-spider", [3, 0.5]]] },
          { awake: true },
        ),
      );
      if (stuck) suffer(sc, "dorn", "slow", 5);
      play(sc, 0.1);
      return body(sc, "m1").target;
    };
    expect(at(false)).toBe("p1");
    expect(at(true)).toBe("p2");
  });

  it("drag somebody in with a thread, but not onto them", () => {
    const sc = scene({ brakk: [0, 0], monsters: [["cellar-spinner", [5, 0]]] });
    // No shield in the way.
    body(sc, "brakk").blockAt = 1e6;
    begin(sc, "m1", "reel-in", "brakk");
    play(sc, moveOf(content, unit(sc, "m1"), "reel-in").windup + 0.6);
    expect(gap(sc, "m1", "brakk")).toBeLessThan(2.6);
    expect(gap(sc, "m1", "brakk")).toBeGreaterThan(content.combat.bodyRadius * 2 - 0.05);
  });

  it("go up to the ceiling one at a time", () => {
    const sc = scene(
      {
        brakk: [0, 0],
        monsters: [
          ["cave-spider", [2, 0]],
          ["cave-spider", [-2, 0]],
        ],
      },
      { awake: true },
    );
    unit(sc, "brakk").hp = unit(sc, "brakk").maxHp = 1e6;
    for (const id of ["m1", "m2"]) {
      unit(sc, id).hp = Math.floor(unit(sc, id).maxHp / 2);
      body(sc, id).ready = { spring: 1e6, "from-above": 0 };
    }
    let climbs = 0;
    while (sc.state.time < 20) {
      climbs += of(play(sc, 0.05), "climbed").length;
      const up = Object.values(sc.state.bodies).filter((b) => b.aloft).length;
      expect(up).toBeLessThanOrEqual(1);
    }
    expect(climbs).toBeGreaterThan(1);
  });
});

describe("skeletons", () => {
  const rises = manner("skeletons").rises!;
  const crypt = (others = 1, c: Content = content) =>
    scene(
      {
        brakk: [0, 0],
        monsters: [
          ["loose-bones", [1, 0]],
          ...Array.from(
            { length: others },
            (_, i) => ["loose-bones", [6, i * 2]] as [string, [number, number]],
          ),
        ],
      },
      { content: c },
    );

  it("struck down are a heap, and get up again once", () => {
    const sc = crypt();
    unit(sc, "m1").manner = monsterUnitSpec(content, "loose-bones", undefined, 1).manner!;
    kill(sc, "m1");
    const events = play(sc, 0.3);
    expect(of(events, "fellApart")).toHaveLength(1);
    expect(of(events, "downed")).toHaveLength(0);
    expect(of(play(sc, rises.seconds), "roseAgain")).toHaveLength(1);
    expect(unit(sc, "m1").hp).toBe(Math.round(unit(sc, "m1").maxHp * rises.health));
    kill(sc, "m1");
    expect(of(play(sc, 0.3), "downed").map((e) => e.unit)).toEqual(["m1"]);
  });

  it("companions leave a heap to the player, and go for whoever still stands", () => {
    const sc = scene({
      brakk: [-3, 3],
      companions: { dorn: [-1.2, 0], finch: [-4, 2] },
      monsters: [
        ["loose-bones", [0, 0]],
        ["loose-bones", [-4, 0]],
      ],
    });
    for (const id of ["m1", "m2"]) unit(sc, id).hp = unit(sc, id).maxHp = 1e5;
    for (const who of ["dorn", "finch"]) body(sc, who).nextAt = 0;
    body(sc, "m1").fallen = { since: 0, until: 1e6 };
    const struck = of(play(sc, 8), "damaged").map((e) => e.unit);
    expect(struck).toContain("m2");
    expect(struck).not.toContain("m1");
  });

  it("a broken heap stays down", () => {
    const sc = crypt();
    kill(sc, "m1");
    play(sc, 0.8);
    kill(sc, "m1");
    expect(of(play(sc, 0.3), "downed").map((e) => e.unit)).toEqual(["m1"]);
    expect(of(play(sc, rises.seconds + 2), "roseAgain")).toEqual([]);
  });

  it("nobody gets up once the last of them falls: the fight is won", () => {
    const sc = crypt();
    kill(sc, "m1");
    play(sc, 0.3);
    body(sc, "m2").pos = { x: -1, y: 0 };
    kill(sc, "m2");
    const events = play(sc, 0.3);
    expect(
      of(events, "downed")
        .map((e) => e.unit)
        .toSorted(),
    ).toEqual(["m1", "m2"]);
    expect(sc.state.winner).toBe("players");
  });

  it("a priest puts a heap back on its feet sooner", () => {
    const sc = scene({
      brakk: [0, 0],
      monsters: [
        ["loose-bones", [1, 0]],
        ["bone-priest", [5, 0]],
      ],
    });
    unit(sc, "m1").manner = monsterUnitSpec(content, "loose-bones", undefined, 1).manner!;
    kill(sc, "m1");
    play(sc, 0.3);
    begin(sc, "m2", "mend-bones", "m1");
    expect(of(play(sc, 1.6), "roseAgain")).toHaveLength(1);
  });

  it("deeper down get up with a blow that one can walk out of", () => {
    const strikes = (away: boolean) => {
      const sc = crypt();
      const { blow } = rises;
      expect(unit(sc, "m1").manner!.rises!.blow).toEqual(blow);
      kill(sc, "m1");
      play(sc, rises.seconds + 0.4);
      expect(body(sc, "m1").move?.id).toBe(blow!.move);
      const events = play(sc, 1.2, away ? { move: { x: -1, y: 0 } } : {});
      expect(of(events, "roseAgain")).toHaveLength(1);
      return of(events, "damaged").filter((e) => e.unit === "p1").length;
    };
    expect(strikes(false)).toBe(1);
    expect(strikes(true)).toBe(0);
  });
});

describe("what comes in later", () => {
  it("a monster knows less in the first dungeons", () => {
    for (const m of content.monsters)
      for (const step of m.later ?? []) {
        const knows = (level: number) => monsterUnitSpec(content, m.id, undefined, level).loadout;
        for (const id of step.skills) {
          expect(knows(step.level - 1)).not.toContain(id);
          expect(knows(step.level)).toContain(id);
        }
      }
  });

  it("bosses keep to their own way of fighting", () => {
    for (const m of content.monsters.filter((x) => x.boss))
      expect(monsterUnitSpec(content, m.id).manner).toEqual({});
  });
});
