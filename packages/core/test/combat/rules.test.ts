/** What skills, statuses, ground and gear do in a fight, one rule at a time. */
import { describe, expect, it } from "vitest";
import { distance, hexToWorld } from "../../src/index.ts";
import { content, contentWith } from "../helpers.ts";
import { begin, body, of, play, scene, suffer, unit, type Scene } from "./helpers.ts";

const east = { x: 9, y: 0 };
/** What the first blow on `who` took from it. */
const taken = (sc: Scene, seconds: number, input: Parameters<typeof play>[2], who = "m1") =>
  of(play(sc, seconds, input), "damaged").find((e) => e.unit === who)?.amount ?? 0;

describe("skills that help allies", () => {
  it("Heal goes to the ally pointed at", () => {
    const sc = scene(
      {
        brakk: [0, 0],
        companions: { dorn: [3, 0], finch: [0, 3] },
        monsters: [["giant-rat", [-9, 0]]],
      },
      { leader: "acolyte-healer" },
    );
    for (const id of ["dorn", "finch"]) unit(sc, id).hp = 10;
    const events = play(sc, 0.6, { skill: "heal", aim: { x: 3, y: 0 } });
    expect(of(events, "healed").map((e) => e.unit)).toEqual(["p2"]);
  });

  it("Heal pointed at nobody goes to whoever is worst off", () => {
    const sc = scene(
      {
        brakk: [0, 0],
        companions: { dorn: [3, 0], finch: [0, 3] },
        monsters: [["giant-rat", [-9, 0]]],
      },
      { leader: "acolyte-healer" },
    );
    unit(sc, "finch").hp = 10;
    const events = play(sc, 0.6, { skill: "heal", aim: { x: -5, y: -5 } });
    expect(of(events, "healed").map((e) => e.unit)).toEqual(["p3"]);
  });

  it("First Aid heals the one who does it, wherever it is pointed", () => {
    const sc = scene(
      { brakk: [0, 0], companions: { dorn: [3, 0] }, monsters: [["giant-rat", [-9, 0]]] },
      { skills: { brakk: { "first-aid": 1 } } },
    );
    unit(sc, "brakk").hp = 10;
    unit(sc, "dorn").hp = 5;
    const events = play(sc, 0.6, { skill: "first-aid", aim: { x: 3, y: 0 } });
    expect(of(events, "healed").map((e) => e.unit)).toEqual(["p1"]);
  });

  it("a chaplain cleanses an ally who suffers", () => {
    const sc = scene(
      { brakk: [0, 0], companions: { odo: [3, 0] }, monsters: [["giant-rat", [-9, 0]]] },
      { skills: { odo: { purify: 1 } } },
    );
    body(sc, "odo").ready = {};
    suffer(sc, "brakk", "poison", 30);
    play(sc, 2.5);
    expect(unit(sc, "brakk").statuses.map((x) => x.status)).not.toContain("poison");
  });
});

describe("statuses", () => {
  it("one that hurts does so every 1.5 seconds, armor or not, until it runs out", () => {
    const sc = scene({ brakk: [0, 0], monsters: [["goblin-chief", [8, 0]]] });
    suffer(sc, "m1", "poison", 4, 2);
    const events = play(sc, 6);
    expect(of(events, "damaged").map((e) => e.unit)).toEqual(["m1", "m1"]);
    expect(of(events, "statusExpired")).toMatchObject([{ unit: "m1", status: "poison" }]);
  });

  it("somebody rooted stays where they are, but still strikes", () => {
    const sc = scene({ brakk: [0, 0], monsters: [["goblin-chief", [8, 0]]] });
    suffer(sc, "brakk", "root");
    const events = play(sc, 0.5, { move: { x: 0, y: 1 }, attack: true, aim: { x: 0, y: 5 } });
    expect(of(events, "moveStarted").length).toBeGreaterThan(0);
    expect(body(sc, "brakk").pos.y).toBeLessThan(0.7);
  });

  it("somebody stunned neither walks nor strikes nor dodges", () => {
    const sc = scene({ brakk: [0, 0], monsters: [["goblin-chief", [8, 0]]] });
    suffer(sc, "brakk", "stunned");
    const events = play(sc, 0.5, { move: { x: 1, y: 0 }, attack: true, dodge: true });
    expect(events).toEqual([]);
    expect(body(sc, "brakk").pos).toEqual({ x: 0, y: 0 });
  });

  it("monsters do not go for somebody hidden, whom the first blow gives away", () => {
    const sc = scene(
      {
        brakk: [0, 0],
        companions: { dorn: [0, 6] },
        monsters: [["goblin-shieldbearer", [3, 0]]],
      },
      { leader: "thief-daggers", skills: { brakk: { hide: 1 } }, awake: true },
    );
    play(sc, 1, { skill: "hide" });
    expect(body(sc, "m1").target).toBe("p2");
    body(sc, "m1").pos = { x: 1.2, y: 0 };
    const events = play(sc, 0.4, { attack: true, aim: { x: 1.2, y: 0 } });
    expect(of(events, "statusExpired").map((e) => e.status)).toContain("hidden");
  });

  it("what makes skills come back sooner does", () => {
    const quick = contentWith((c) => {
      const blessed = c.statuses.find((x) => x.id === "blessed");
      if (blessed) blessed.rules = [{ type: "cooldowns", perPotency: 1 }];
    });
    const sc = scene({ brakk: [0, 0], monsters: [["giant-rat", [9, 0]]] }, { content: quick });
    play(sc, 0.5, { skill: "swipe" });
    suffer(sc, "brakk", "blessed", 30, 1);
    play(sc, 2);
    expect(of(play(sc, 0.1, { skill: "swipe" }), "refused")).toEqual([]);
  });
});

describe("blades and coatings", () => {
  it("a poisoned blade poisons whoever it strikes, a few times", () => {
    const sc = scene(
      { brakk: [0, 0], monsters: [["goblin-chief", [1.2, 0]]] },
      { leader: "thief-daggers", skills: { brakk: { "poison-blade": 1 } } },
    );
    play(sc, 0.3, { skill: "poison-blade" });
    const charges = () =>
      unit(sc, "brakk").statuses.find((x) => x.status === "poisoned-blade")?.charges;
    const before = charges() ?? 0;
    play(sc, 0.12, { attack: true, aim: east });
    expect(unit(sc, "m1").statuses.map((x) => x.status)).toContain("poison");
    expect(charges()).toBe(before - 1);
  });

  it("a shield on the arm softens a blow from the front, not from behind, and not twice at once", () => {
    const struckFrom = (x: number) => {
      const sc = scene(
        { brakk: [0, 0], monsters: [["goblin-shieldbearer", [x, 0]]] },
        { skills: { brakk: { "shield-block": 1 } } },
      );
      body(sc, "brakk").angle = 0;
      begin(sc, "m1", "goblin-club", "brakk");
      const first = play(sc, 1.2);
      body(sc, "brakk").pos = { x: 0, y: 0 };
      body(sc, "m1").pos = { x, y: 0 };
      begin(sc, "m1", "goblin-club", "brakk");
      return [first, play(sc, 1.2)].map((e) => of(e, "shielded").length);
    };
    expect(struckFrom(1.2)).toEqual([1, 0]);
    expect(struckFrom(-1.2)).toEqual([0, 0]);
  });

  it("Backstab hurts far more from behind", () => {
    const damage = (looking: number) => {
      const sc = scene(
        { brakk: [0, 0], monsters: [["goblin-chief", [1.3, 0]]] },
        { leader: "thief-daggers" },
      );
      body(sc, "m1").angle = looking;
      body(sc, "m1").staggerUntil = 99;
      return taken(sc, 0.3, { skill: "backstab", aim: east });
    };
    expect(damage(0)).toBeGreaterThan(damage(Math.PI) * 1.5);
  });

  it("a guard makes blows on the ally next to them hurt less", () => {
    const damage = (guard: boolean) => {
      const sc = scene(
        {
          brakk: [0, 0],
          companions: { dorn: guard ? [0, 1.3] : [0, 7] },
          monsters: [["goblin-chief", [1.4, 0]]],
        },
        { leader: "mage-fire" },
      );
      body(sc, "dorn").staggerUntil = 99;
      begin(sc, "m1", "chief-cleave", "brakk");
      return taken(sc, 1.2, {}, "p1");
    };
    expect(damage(true)).toBeLessThan(damage(false));
  });
});

describe("ground", () => {
  const mage = { leader: "mage-fire" };
  it("Firebolt leaves fire that burns enemies who stand in it, and not the party", () => {
    const sc = scene(
      { brakk: [0, 0], companions: { dorn: [4, 0.9] }, monsters: [["goblin-chief", [4, 0]]] },
      mage,
    );
    body(sc, "dorn").staggerUntil = 99;
    const events = play(sc, 0.8, { skill: "firebolt", aim: east });
    expect(of(events, "groundLaid")).toMatchObject([{ ground: "burning-ground" }]);
    expect(unit(sc, "m1").statuses.map((x) => x.status)).toContain("burning");
    expect(unit(sc, "dorn").statuses).toEqual([]);
  });

  it("the fire goes out by itself", () => {
    const sc = scene({ brakk: [0, 0], monsters: [["goblin-chief", [4, 0]]] }, mage);
    play(sc, 0.4, { skill: "firebolt", aim: east });
    expect(sc.state.grounds).toHaveLength(1);
    play(sc, 5.2);
    expect(sc.state.grounds).toEqual([]);
  });
});

describe("payoffs", () => {
  it("one that readies its skill gives it back at once", () => {
    const sc = scene({ brakk: [0, 0], monsters: [["goblin-chief", [3, 0]]] });
    suffer(sc, "m1", "slow");
    const events = play(sc, 0.5, { skill: "charge", aim: { x: 3, y: 0 } });
    expect(of(events, "paidOff")).toMatchObject([{ skill: "charge", statuses: ["slow"] }]);
    expect(body(sc, "brakk").ready["charge"]).toBe(0);
  });

  it("one that consumes takes the status away", () => {
    const sc = scene({ brakk: [0, 0], monsters: [["goblin-chief", [1.3, 0]]] });
    suffer(sc, "m1", "marked");
    play(sc, 0.3, { skill: "swipe", aim: east });
    expect(unit(sc, "m1").statuses).toEqual([]);
  });

  it("one with an effect of its own adds it: Frost Nova stuns the slowed", () => {
    const sc = scene(
      { brakk: [0, 0], monsters: [["goblin-chief", [1.5, 0]]] },
      { leader: "mage-fire", skills: { brakk: { "frost-nova": 1 } } },
    );
    suffer(sc, "m1", "slow");
    play(sc, 0.3, { skill: "frost-nova" });
    expect(unit(sc, "m1").statuses.map((x) => x.status)).toContain("stunned");
  });
});

describe("walls", () => {
  const wall: Array<[number, number]> = [-3, -2, -1, 0, 1, 2, 3].map((r) => [2, r]);
  it("stop shots", () => {
    const shoot = (blocked: Array<[number, number]>) =>
      taken(
        scene(
          { brakk: [0, 0], monsters: [["goblin-chief", [5, 0]]] },
          { leader: "mage-fire", blocked },
        ),
        0.5,
        { attack: true, aim: east },
      );
    expect(shoot([])).toBeGreaterThan(0);
    expect(shoot(wall)).toBe(0);
  });

  it("stop walkers, whom nothing leaves inside a wall", () => {
    const sc = scene({ brakk: [0, 0], monsters: [["giant-rat", [9, 0]]] }, { blocked: wall });
    play(sc, 3, { move: { x: 1, y: 0 } });
    const rock = hexToWorld({ q: 2, r: 0 });
    expect(body(sc, "brakk").pos.x).toBeLessThan(rock.x - 0.4);
  });

  it("companions find their way round them", () => {
    const sc = scene(
      { brakk: [6, 0], companions: { dorn: [0, 0] }, monsters: [["goblin-chief", [7.4, 0]]] },
      { blocked: wall },
    );
    play(sc, 7);
    expect(distance(body(sc, "dorn").pos, body(sc, "m1").pos)).toBeLessThan(4);
  });
});

describe("the party keeps together", () => {
  it("a companion left far behind drops its fight and follows", () => {
    const sc = scene({
      brakk: [-9, 0],
      companions: { dorn: [6, 0] },
      monsters: [["goblin-chief", [7.4, 0]]],
    });
    play(sc, 1);
    expect(body(sc, "dorn").plan?.kind).toBe("follow");
    play(sc, 4);
    expect(distance(body(sc, "dorn").pos, body(sc, "brakk").pos)).toBeLessThan(
      content.combat.minds.leash,
    );
  });
});

describe("monsters' skills", () => {
  it("a priest mends the most hurt of its own", () => {
    const sc = scene(
      {
        brakk: [-9, 0],
        monsters: [
          ["bone-priest", [6, 0]],
          ["skeleton-warrior", [8, 0]],
        ],
      },
      { awake: true },
    );
    for (const id of ["m1", "m2"]) body(sc, id).ready = {};
    unit(sc, "m2").hp = 5;
    expect(of(play(sc, 2.5), "healed").map((e) => e.unit)).toContain("m2");
  });

  it("a spider webs somebody from afar", () => {
    const sc = scene({ brakk: [0, 0], monsters: [["web-spinner", [5, 0]]] }, { awake: true });
    body(sc, "m1").ready = {};
    const events = play(sc, 1.6);
    expect(of(events, "moveStarted").map((e) => e.move)).toContain("web-throw");
    expect(of(events, "statusApplied").map((e) => e.status)).toContain("slow");
    expect(of(events, "groundLaid").map((e) => e.ground)).toEqual(["webbed-ground"]);
  });
});
