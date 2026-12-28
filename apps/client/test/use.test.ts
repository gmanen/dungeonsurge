import { loadCity, loadContent } from "@dungeonsurge/content";
import { createRng } from "@dungeonsurge/core";
import { describe, expect, it } from "vitest";
import { Company, offersOf } from "../src/town/company.ts";
import { gatherFolk, peopled, settled } from "../src/town/folk.ts";
import { Hand, type Usable } from "../src/town/use.ts";
import { clear, gather, tappable, walk, type Spot, type Walker } from "../src/town/walk.ts";
import { Ground, route } from "../src/town/way.ts";

const city = loadCity();
const content = loadContent();
const all = new Set([
  city.entrance.model,
  ...[...city.buildings, ...city.stalls].map((b) => b.id),
  ...[...city.props, ...city.background].map((b) => b.model),
]);
const ground = new Ground(settled(city), all);
while (!ground.work(1000));
const STEP = 1 / 20;
const far = (a: Spot, b: Spot) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** A party in the city whose first uses things, as in `screen.ts`. */
function visit(at: Spot, seed = 1) {
  const party = gather(city, all, at, 4);
  const company = new Company(settled(city), all, ground, content, party, [], createRng(seed));
  const hand = new Hand(city, all, company);
  const folk = gatherFolk(city);
  const people = peopled(city, folk);
  let first: Walker = party[0]!;
  let way: Spot[] = [];
  const go = (seconds: number, push: Spot | null = null, each?: () => void) => {
    for (let t = 0; t < seconds; t += STEP) {
      if (push) {
        hand.stop();
        way = [];
      }
      const was = first.at;
      first =
        hand.step(first, folk, way.length === 0, STEP) ??
        walk(people, all, [first], push, way[0] ?? null, STEP)[0]!;
      if (way[0] && far(way[0], first.at) < (way.length > 1 ? 0.4 : 0.1)) way = way.slice(1);
      company.step(people, first, far(first.at, was) > STEP, folk, STEP);
      each?.();
    }
  };
  return {
    company,
    hand,
    folk,
    go,
    first: () => first,
    use(what: Usable) {
      const goal = hand.use(what, first, folk);
      way = far(goal, first.at) < 0.1 ? [] : route(ground, hand.from(first.at), goal);
    },
  };
}
const { company: any } = visit(city.start);
const usable = (offer: (typeof any.offers)[number]): Usable => ({
  kind: "offer",
  offer,
  label: offer.label,
});

describe("the player's use of the town", () => {
  it("offers beside a thing what companions do there, and nothing in the open", () => {
    for (const offer of any.offers) {
      const { hand, first } = visit(offer.approach);
      const near = hand.near(first().at, []);
      expect(near?.kind, offer.thing.id).toBe("offer");
    }
    expect(visit([0, -22]).hand.near([0, -22], [])).toBeNull();
  });

  it("does each kind of thing until the next step, from where one can walk again", () => {
    const kinds = new Map(any.offers.map((o) => [`${o.thing.id} ${o.idle.id}`, o]));
    expect(kinds.size).toBeGreaterThan(15);
    for (const [kind, offer] of kinds) {
      const { hand, go, first, use } = visit(offer.approach);
      use(usable(offer));
      go(6);
      expect(hand.doing, kind).toBe(offer.idle.action);
      expect(far(first().at, offer.at), kind).toBeLessThan(0.05);
      expect(first().facing, kind).toEqual(offer.facing);
      expect(hand.line === null, kind).toBe(offer.lines.length === 0);
      // For as long as one likes.
      go(40);
      expect(hand.doing, kind).toBe(offer.idle.action);
      go(STEP, [0, -1]);
      expect(hand.doing, kind).toBeNull();
      go(1);
      expect(far(clear(city, all, first().at), first().at), kind).toBeLessThan(0.05);
    }
  });

  it("walks to a thing that is tapped, and says something else the second time", () => {
    const well = tappable(city).find(({ id }) => id === "well")!;
    const { hand, go, folk, use } = visit([well.at[0], well.at[1] - 12]);
    const what = hand.tapped(well.at, well, folk.slice(0, 0));
    expect(what?.kind).toBe("offer");
    use(what!);
    go(10);
    const line = hand.line;
    expect(line).not.toBeNull();
    use(what!);
    go(6);
    expect(hand.line).not.toBeNull();
    expect(hand.line).not.toBe(line);
  });

  it("means the board where its foot is tapped", () => {
    const [x, y] = city.buildings.find((b) => b.id === "quest-board")!.at;
    const { hand } = visit(city.start);
    expect(hand.tapped([x, y - 0.3], null, [])?.label).toBe("Read the notices");
    expect(hand.tapped([x, y - 2.5], null, [])).toBeNull();
  });

  it("does not wait for somebody who just stands in the place", () => {
    const board = any.offers.find((o) => o.thing.id === "quest-board")!;
    const { hand, company, go, use } = visit(board.approach);
    company.walkers[0]!.at = [board.at[0] + 0.1, board.at[1] - 0.6];
    use(usable(board));
    go(3);
    expect(hand.doing).toBe(board.idle.action);
  });

  it("means the ground where a wall is only good to lean on", () => {
    const wall = any.offers.find((o) => o.thing.id === "guild-wall")!;
    expect(visit(city.start).hand.tapped(wall.at, null, [])).toBeNull();
  });

  it("shares a bench, and is made room for when both places are taken", () => {
    const bench = city.props.find((p) => p.model === "bench")!;
    const seats = offersOf(settled(city), all, content.idles).filter(
      (o) => o.thing.id === "bench" && far(o.thing.at, bench.at) < 0.1,
    );
    expect(seats.length).toBe(2);
    let shared = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const { hand, company, go, first, use } = visit(seats[0]!.approach, seed);
      go(20 + seed);
      const sitting = company.walkers.filter((m) => m.doing === "sit-bench").length;
      const what = hand.near(first().at, []);
      if (what?.kind !== "offer") continue;
      use(what);
      go(6, null, () => {
        if (hand.doing)
          for (const mate of company.walkers)
            expect(far(mate.at, first().at), `seed ${seed}`).toBeGreaterThan(0.8);
      });
      expect(hand.doing, `seed ${seed}`).not.toBeNull();
      if (sitting > 0) shared++;
    }
    expect(shared).toBeGreaterThan(0);
  });

  it("gets to a thing that is tapped with the whole party about", () => {
    const board = city.buildings.find((b) => b.id === "quest-board")!;
    const other = city.props.find((p) => p.model === "well")!;
    let tried = 0;
    for (const { at, id } of [board, { ...other, id: "well" }])
      for (let seed = 1; seed <= 24; seed++) {
        const a = seed * 2.4;
        const from = clear(city, all, [
          at[0] + Math.cos(a) * 9,
          at[1] - 4 - Math.abs(Math.sin(a)) * 6,
        ]);
        // Some of these places are gardens nobody gets out of.
        const end = route(ground, from, [at[0], at[1] - 3]).at(-1);
        if (!end || far(end, [at[0], at[1] - 3]) > 0.5) continue;
        tried++;
        const { hand, go, use } = visit(from, seed);
        go(seed % 3 ? 0 : 12);
        use(hand.tapped(at, { id, at, turn: 0 }, [])!);
        go(9);
        expect(hand.doing, `${id} ${seed}`).not.toBeNull();
      }
    expect(tried).toBeGreaterThan(20);
  });

  it("greets whom one stands before, in words, and is answered", () => {
    const { hand, company, go, folk, use } = visit(city.start);
    const who = folk.find((f) => f.id === "neighbour")!;
    const what = hand.tapped(who.at, null, folk);
    expect(what).toEqual({ kind: "greet", who: who.id, label: "Say hello" });
    use(what!);
    const said: (number | string)[] = [];
    go(15, null, () => {
      const by = company.words?.by;
      if (hand.doing && by !== undefined && said.at(-1) !== by) said.push(by);
    });
    expect(said).toEqual([0, who.id]);
    expect(hand.doing).toBeNull();
  });

  it("is over at once when the player walks on", () => {
    const { hand, company, go, folk, use } = visit(city.start);
    use(hand.tapped(folk.find((f) => f.id === "neighbour")!.at, null, folk)!);
    go(15, null, () => {
      if (!company.words || !hand.doing) return;
      go(STEP, [0, -1]);
      expect(hand.doing).toBeNull();
      expect(company.words).toBeNull();
    });
  });
});

describe("pages that open in the town", () => {
  const keepers = city.folk.filter((f) => f.opens);
  /** The party stands beside a keeper, who asks for nothing but to be spoken to. */
  function speakTo(id: string, opens: boolean) {
    const at = city.folk.find((f) => f.id === id)!.at;
    const party = gather(city, all, clear(city, all, [at[0], at[1] - 1.5]), 1);
    const company = new Company(settled(city), all, ground, content, party, [], createRng(1));
    const hand = new Hand(city, all, company, opens);
    const folk = gatherFolk(city);
    const what = hand.tapped(at, null, folk)!;
    hand.use(what, party[0]!, folk);
    expect(hand.takePage()).toBeNull();
    hand.step(party[0]!, folk, true, STEP);
    return { what, hand };
  }

  it("every guild has a quartermaster to trade with, and the player's craft a table", () => {
    const shops = keepers.flatMap((f) => (f.opens?.panel === "shop" ? [f.opens.guild] : []));
    expect(shops.toSorted()).toEqual(content.guilds.map((g) => g.id).toSorted());
    const own = content.crafts.find((c) => c.player)!.id;
    expect(keepers.some((f) => f.opens?.panel === "craft" && f.opens.craft === own)).toBe(true);
  });

  it("speaking to a keeper opens their page, once", () => {
    for (const { id, opens } of keepers) {
      const { what, hand } = speakTo(id, true);
      expect(what.label).toBe(opens!.label);
      expect(hand.takePage()).toEqual(opens);
      expect(hand.takePage()).toBeNull();
    }
  });

  it("where there is nothing to trade with, they are greeted like anybody", () => {
    const { what, hand } = speakTo(keepers[0]!.id, false);
    expect(what.label).toBe("Say hello");
    expect(hand.takePage()).toBeNull();
  });

  it("every guild has a quest board, and using one opens its notices, once", () => {
    for (const { id: guild } of content.guilds) {
      const [start] = gather(city, all, city.start, 1);
      const company = new Company(settled(city), all, ground, content, [start!], [], createRng(1));
      const hand = new Hand(city, all, company, true);
      const { what } = hand.board(guild, city.start)!;
      const at = hand.use(what, start!, []);
      let first = { ...start!, at };
      for (let i = 0; i < 200 && !hand.line; i++) first = hand.step(first, [], true, STEP) ?? first;
      expect(hand.takePage()).toMatchObject({ panel: "quests", guild });
      expect(hand.takePage()).toBeNull();
    }
  });

  it("the board in the square is the adventurers', though its kind is the blacksmiths'", () => {
    const company = new Company(settled(city), all, ground, content, [], [], createRng(1));
    const hand = new Hand(city, all, company, true);
    const near = hand.board("adventurers", city.start)!;
    expect(city.background.some(({ at }) => at === near.at)).toBe(true);
    expect(hand.board("blacksmiths", city.start)!.at).not.toBe(near.at);
    // A tap on its face is seen as one on it, not on the ground behind it.
    const seen = tappable(city).find(({ at }) => at === near.at)!;
    const behind: Spot = [near.at[0], near.at[1] + 2];
    expect(hand.tapped(behind, seen, [])).toEqual(near.what);
  });
});
