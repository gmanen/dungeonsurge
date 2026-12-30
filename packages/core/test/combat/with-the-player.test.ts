/** Companions who fight with the player: out of harm's way, shield in front of friends, and striking along. */
import { describe, expect, it } from "vitest";
import { content } from "../helpers.ts";
import { begin, body, of, play, scene, suffer, unit, type Place, type Scene } from "./helpers.ts";

const gap = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.hypot(a.x - b.x, a.y - b.y);

/** The same rules, with some of them changed. */
const tuned = (change: (c: typeof content) => void) => {
  const c = JSON.parse(JSON.stringify(content)) as typeof content;
  change(c);
  return c;
};
/** Everybody notices everything, so that a test does not hang on chance. */
const watchful = tuned((c) => {
  c.combat.minds.sidestep = { react: 0.2, plain: 1, skills: 1 };
});
const careless = tuned((c) => {
  c.combat.minds.sidestep = { react: 0.2, plain: 0, skills: 0 };
});
const sturdy = (sc: Scene) => {
  for (const u of Object.values(sc.state.units)) u.hp = u.maxHp = 9999;
};

describe("companions keep out of what strikes an area", () => {
  /** An archer's piercing shot at Finch, from afar. */
  const shot = (rules: typeof content) => {
    const sc = scene(
      { brakk: [3, 4], companions: { finch: [5, 0] }, monsters: [["skeleton-archer", [0, 0]]] },
      { content: rules },
    );
    // Busy enough not to wander off by itself.
    body(sc, "finch").nextAt = 0;
    begin(sc, "m1", "piercing-bone", "finch");
    const events = play(sc, 2.2);
    return of(events, "moveStruck").find((e) => e.unit === "m1")?.hit;
  };

  it("a companion who notices a line steps out of it, and one who does not is struck", () => {
    expect(shot(watchful)).toEqual([]);
    expect(shot(careless)).toEqual(["p2"]);
  });

  it("they notice most of the special attacks, and fewer of the plain ones", () => {
    const { plain, skills } = content.combat.minds.sidestep;
    expect(skills).toBeGreaterThan(plain);
    expect(skills).toBeLessThan(1);
  });

  it("a companion steps off burning ground, and walks round it", () => {
    const sc = scene(
      { brakk: [2, -4], companions: { dorn: [0, 0] }, monsters: [["goblin-chief", [5, 0]]] },
      { content: watchful },
    );
    const fire = (x: number) => ({
      ground: "fire",
      at: { x, y: 0 },
      radius: 1.3,
      until: 99,
      team: "monsters" as const,
      by: "m1",
    });
    sc.state.grounds.push(fire(0) as never);
    const inside = () => gap(body(sc, "dorn").pos, { x: 0, y: 0 }) < 1.3;
    play(sc, 1.2);
    expect(inside()).toBe(false);
    // The fight goes on, on the far side of another fire.
    sc.state.grounds.splice(0, 1, fire(2.6) as never);
    body(sc, "dorn").pos = { x: 0.4, y: 0 };
    let burnt = 0;
    for (let i = 0; i < 50; i++) {
      play(sc, 0.1);
      if (gap(body(sc, "dorn").pos, { x: 2.6, y: 0 }) < 1.25) burnt++;
    }
    expect(burnt).toBe(0);
    expect(gap(body(sc, "dorn").pos, body(sc, "m1").pos)).toBeLessThan(2.4);
  });

  it("badly hurt, with an enemy after them, a companion falls back behind the player", () => {
    const sc = scene({
      brakk: [0, 0],
      companions: { finch: [3, 0] },
      monsters: [["goblin-shieldbearer", [4.5, 0]]],
    });
    unit(sc, "finch").hp = 5;
    body(sc, "m1").target = "p2";
    play(sc, 1.5);
    expect(body(sc, "finch").plan?.kind).toBe("withdraw");
    expect(body(sc, "finch").pos.x).toBeLessThan(0);
  });
});

describe("a shield for the others, not only against bosses", () => {
  /** An archer's shot at the player's character, with Dorn standing by. */
  const cover = (dorn: Place, ready = 0) => {
    const sc = scene({
      brakk: [5, 0],
      companions: { dorn },
      monsters: [["skeleton-archer", [0, 0]]],
    });
    body(sc, "dorn").ready["shield-wall"] = ready;
    begin(sc, "m1", "piercing-bone", "brakk");
    return { sc, events: play(sc, 2.2) };
  };

  it("before a hard shot at the player a shieldbearer steps in front of them", () => {
    const { sc, events } = cover([4, 1.2]);
    expect(of(events, "moveStarted").map((e) => e.move)).toContain("shield-wall");
    const { hp, maxHp } = unit(sc, "brakk");
    expect(hp).toBeGreaterThan(maxHp * 0.95);
  });

  it("not when it is too far away, nor again at once", () => {
    for (const { events } of [cover([5, 7]), cover([4, 1.2], 1e6)])
      expect(of(events, "moveStarted").map((e) => e.move)).not.toContain("shield-wall");
  });

  it("a rush ends at a raised shield", () => {
    const rush = (raised: boolean) => {
      const sc = scene({
        brakk: [5, 0],
        companions: { dorn: [3.4, 0] },
        monsters: [["goblin-chief", [0, 0]]],
      });
      sturdy(sc);
      const now = sc.state.time;
      body(sc, "dorn").angle = Math.PI;
      body(sc, "dorn").staggerUntil = 99;
      if (raised)
        body(sc, "dorn").move = {
          id: "shield-wall",
          startedAt: now,
          hitsAt: now,
          endsAt: now + 9,
          struck: true,
        };
      begin(sc, "m1", "bull-rush", "brakk");
      play(sc, 2);
      return body(sc, "m1").pos.x;
    };
    expect(rush(true)).toBeLessThan(3.4);
    expect(rush(false)).toBeGreaterThan(rush(true) + 0.5);
  });
});

describe("companions strike along with the player", () => {
  const charge = { skill: "charge", aim: { x: 3, y: 0 } };
  const swing = { attack: true, aim: { x: 1, y: 0 } };

  it("without a skill for it, a companion joins in with a plain blow, harder than usual", () => {
    const sc = scene({
      brakk: [0, 0],
      companions: { finch: [-1, 4] },
      monsters: [["goblin-chief", [2.5, 0]]],
    });
    sturdy(sc);
    const events = play(sc, 2, charge);
    expect(of(events, "answered")).toHaveLength(1);
    const { move } = of(events, "answered")[0]!;
    expect(content.combat.moves.map((m) => m.id)).toContain(move);
    const loss = (force?: number) => {
      const own = scene({
        brakk: [-6, 0],
        companions: { finch: [0, 0] },
        monsters: [["goblin-chief", [4, 0]]],
      });
      sturdy(own);
      Object.assign(body(own, "finch"), {
        order: { kind: "answer", move, target: "m1", from: 0, until: 2, ...(force && { force }) },
      });
      play(own, 1);
      return 9999 - unit(own, "m1").hp;
    };
    expect(loss(1.8) / loss()).toBeGreaterThan(1.4);
  });

  it("keeping a status up is nothing new: only the first time is answered", () => {
    const sc = scene({
      brakk: [0, 0],
      companions: { dorn: [2, 2] },
      monsters: [["goblin-chief", [2.5, 0]]],
    });
    const [laid] = of(play(sc, 1.5, charge), "answered");
    expect(laid?.status).toBeDefined();
    const again = scene({
      brakk: [0, 0],
      companions: { dorn: [2, 2] },
      monsters: [["goblin-chief", [2.5, 0]]],
    });
    suffer(again, "m1", laid!.status!, 9);
    expect(
      of(play(again, 1.5, charge), "answered").filter((e) => e.status === laid!.status),
    ).toEqual([]);
  });

  it("when the player stuns an enemy, everybody near strikes at once", () => {
    const sc = scene({
      brakk: [0, 0],
      companions: { dorn: [1.5, 1.5], finch: [-2, 3], odo: [-1, -1] },
      monsters: [["goblin-shieldbearer", [1.2, 0]]],
    });
    sturdy(sc);
    // A parry stuns whoever it stops.
    begin(sc, "m1", "goblin-club", "brakk");
    play(sc, body(sc, "m1").move!.hitsAt - sc.state.time - 0.2);
    const events = play(sc, 1.5, { special: true, aim: { x: 1, y: 0 } });
    expect(of(events, "parried")).toHaveLength(1);
    const joined = of(events, "answered");
    expect(joined.length).toBeGreaterThan(1);
    expect(new Set(joined.map((e) => e.status))).toEqual(new Set(["stunned"]));
  });

  it("a heavy blow that leaves nothing behind is followed up as well", () => {
    const sc = scene(
      {
        brakk: [0, 0],
        companions: { dorn: [4.5, 1.2] },
        monsters: [["goblin-chief", [4, 0]]],
      },
      { leader: "thief-archer" },
    );
    sturdy(sc);
    const events = [...play(sc, 1.6, swing), ...play(sc, 1.5, { aim: { x: 1, y: 0 } })];
    expect(of(events, "answered").map((e) => e.unit)).toEqual(["p2"]);
  });

  it("from afar they shoot at the enemy the player fights", () => {
    const sc = scene({
      brakk: [0, 0],
      companions: { finch: [-3, 0] },
      monsters: [
        ["goblin-shieldbearer", [1.2, 1]],
        ["goblin-shieldbearer", [1.2, -1]],
      ],
    });
    sturdy(sc);
    for (const [who, y] of [
      ["m1", 1],
      ["m2", -1],
    ] as const) {
      play(sc, 2.5, { attack: true, aim: { x: 1, y } });
      expect(body(sc, "brakk").target).toBe(who);
      expect(body(sc, "finch").target).toBe(who);
    }
  });

  it("two against one, the front line takes the other side of the enemy", () => {
    const sc = scene({
      brakk: [0, 0],
      companions: { dorn: [-1, 1] },
      monsters: [["goblin-chief", [1.4, 0]]],
    });
    sturdy(sc);
    /** How far round the enemy from the player Dorn gets. */
    let round = 0;
    play(sc, 0.1, swing);
    for (let i = 0; i < 40; i++) {
      play(sc, 0.1);
      const foe = body(sc, "m1").pos;
      const way = (who: string) =>
        Math.atan2(body(sc, who).pos.y - foe.y, body(sc, who).pos.x - foe.x);
      const turn = Math.abs(way("brakk") - way("dorn"));
      round = Math.max(round, Math.min(turn, Math.PI * 2 - turn));
    }
    expect(round).toBeGreaterThan(1.4);
  });
});

describe("companions set the player up", () => {
  /** Finch and Dorn know one opening each, and a boss stands in front of the player. */
  const opened = () => {
    const sc = scene({
      brakk: [0, 0],
      companions: { dorn: [1.5, 1.5], finch: [-3, 0] },
      monsters: [["goblin-chief", [1.4, 0]]],
    });
    sturdy(sc);
    // Nothing but the weapon to pay off with.
    unit(sc, "brakk").loadout = [];
    return sc;
  };
  const east = { x: 1, y: 0 };

  it("for the heavy attack of the weapon too, without a skill that pays off", () => {
    const sc = opened();
    sc.state.openingReadyAt = 0;
    play(sc, 0.1, { attack: true, aim: east });
    const [open] = of(play(sc, 2, { aim: east }), "opened");
    expect(open?.skill).toBe(unit(sc, "brakk").heavy);
    const events = play(sc, 1.5, { attack: true, aim: east });
    expect(of(events, "paidOff")[0]).toMatchObject({
      unit: "p1",
      on: "m1",
      statuses: [open?.status],
      with: [open?.unit],
    });
    expect(sc.state.opening).toBeNull();
  });

  it("one pays off once: the mark is used up", () => {
    const sc = opened();
    suffer(sc, "m1", "marked", 9);
    expect(of(play(sc, 2.5, { attack: true, aim: east }), "paidOff")).toHaveLength(1);
  });

  it("they take turns at it", () => {
    const sc = opened();
    const by: string[] = [];
    for (let i = 0; i < 2; i++) {
      sc.state.openingReadyAt = 0;
      sc.state.opening = null;
      unit(sc, "m1").statuses = [];
      play(sc, 0.1, { attack: true, aim: east });
      const [open] = of(play(sc, 3, { aim: east }), "opened");
      if (open) by.push(open.unit);
    }
    expect([...by].sort()).toEqual(["p2", "p3"]);
  });

  it("every weapon with a heavy attack pays off on something a companion can leave", () => {
    const left = new Set(
      content.skills
        .filter((s) => s.use?.when === "open")
        .flatMap((s) => (s.move?.applies ?? []).map((a) => a.status)),
    );
    for (const { id, heavy } of content.weapons.filter((w) => w.heavy)) {
      const { payoff } = content.combat.moves.find((m) => m.id === heavy)!;
      expect(payoff?.statuses.filter((x) => left.has(x)).length ?? 0, id).toBeGreaterThan(0);
    }
  });

  it("the first three companions each bring something else: a shield, a mark, a blessing", () => {
    const uses = content.meetings[0]!.members.map(
      ({ loadout }) =>
        new Set(loadout.flatMap((id) => content.skills.find((s) => s.id === id)?.use?.when ?? [])),
    );
    const [dorn, finch, odo] = uses;
    expect(dorn).toContain("shelter");
    expect(dorn).toContain("open");
    expect(finch).toContain("open");
    expect(odo).toContain("hurt");
    expect(odo).toContain("fighting");
  });
});
