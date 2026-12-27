import { describe, expect, it } from "vitest";
import {
  besidePanels,
  easeGiving,
  foeToWatch,
  GIVE_ROOM,
  giveWay,
  type Box,
} from "../src/fight/clear.ts";
import type { Point } from "../src/layout.ts";
import { viewToWorld, WORLD_HEX, worldToView, type IsoView } from "../src/scene/iso.ts";

const view: IsoView = { x: 0, y: 0, zoom: 1.2, width: 1200, height: 750 };
const skills: Box = { left: 320, right: 880, top: 640, bottom: 740 };
const cards: Box = { left: 16, right: 245, top: 16, bottom: 275 };
const panels = [skills, cards];
/** Somebody whose feet are at this point of the view. */
const at = (x: number, y: number): Point => viewToWorld(view, { x, y });
const leader = at(600, 375);
/** Where they are after the view gave way. */
const seen = (who: Point, by: Point): Point => {
  const p = worldToView(view, who);
  return { x: p.x + by.x, y: p.y + by.y };
};

describe("the party stays in sight behind the panels", () => {
  it("the view holds still while nobody is hidden", () => {
    const by = giveWay(view, leader, [at(500, 420), at(700, 300)], panels);
    expect(Math.hypot(by.x, by.y)).toBeLessThan(1);
  });

  it("a companion behind the skills comes out above them, and the leader stays in the view", () => {
    const maren = at(600, 680);
    const by = giveWay(view, leader, [maren], panels);
    expect(seen(maren, by).y).toBeLessThan(skills.top);
    expect(seen(leader, by).y).toBeGreaterThan(2 * WORLD_HEX * view.zoom);
  });

  it("a companion behind the party's cards comes out beside or below them", () => {
    const hale = at(200, 260);
    const by = giveWay(view, leader, [hale], panels);
    const { x, y } = seen(hale, by);
    const head = y - 1.4 * WORLD_HEX * view.zoom;
    expect(x > cards.right || head > cards.bottom).toBe(true);
  });

  it("somebody far off does not pull the view away, and it never gives way beyond its room", () => {
    const lost = viewToWorld(view, { x: 600, y: 4000 });
    const by = giveWay(view, leader, [lost], panels);
    expect(Math.hypot(by.x, by.y)).toBeLessThan(1);
    const corner = giveWay(view, leader, [at(600, 1000), at(-200, 900)], panels);
    expect(Math.abs(corner.x)).toBeLessThanOrEqual(GIVE_ROOM.across * view.width + 1e-9);
    expect(Math.abs(corner.y)).toBeLessThanOrEqual(GIVE_ROOM.up * view.height + 1e-9);
  });

  it("companions who keep their distance do not pull the enemy out of a narrow view", () => {
    const phone: IsoView = { x: 0, y: 0, zoom: 1.8, width: 390, height: 780 };
    const on = (x: number, y: number): Point => viewToWorld(phone, { x, y });
    const [me, foe, archer] = [on(100, 360), on(20, 330), on(420, 500)];
    const by = giveWay(phone, me, [archer], [], { x: 0, y: 0 }, { at: foe, size: 1 });
    const x = worldToView(phone, foe).x + by.x;
    expect(x).toBeGreaterThan(25);
    expect(giveWay(phone, me, [archer], [], { x: 0, y: 0 }).x).toBeLessThanOrEqual(by.x);
  });

  it("a boss is the one to watch, though a helper stands nearer", () => {
    const [helper, boss] = [
      { at: at(640, 375), size: 1 },
      { at: at(760, 375), size: 1.3 },
    ];
    expect(foeToWatch(leader, [helper, boss])).toBe(boss);
    // Among equals it is the nearest, and nobody watches a boss at the other end of the hall.
    expect(foeToWatch(leader, [{ ...boss, size: 1.05 }, helper])).toBe(helper);
    expect(foeToWatch(leader, [helper, { ...boss, at: at(4000, 375) }])).toBe(helper);
    expect(foeToWatch(leader, [])).toBeNull();
  });

  it("on an upright phone a boss beside the player is seen whole, with what he lifts", () => {
    const phone: IsoView = { x: 0, y: 0, zoom: 1.8, width: 412, height: 915 };
    const on = (x: number, y: number): Point => viewToWorld(phone, { x, y });
    const [me, boss] = [on(290, 420), on(390, 420)];
    const behind = [on(120, 480), on(90, 520), on(150, 540)];
    const by = giveWay(phone, me, behind, [], { x: 0, y: 0 }, { at: boss, size: 1.3 });
    expect(worldToView(phone, boss).x + by.x).toBeLessThan(412 - 45);
    expect(worldToView(phone, me).x + by.x).toBeGreaterThan(40);
  });

  it("on a phone held sideways an enemy waiting near the fight comes out from behind the buttons", () => {
    const phone: IsoView = { x: 0, y: 0, zoom: 1.1, width: 915, height: 412 };
    const on = (x: number, y: number): Point => viewToWorld(phone, { x, y });
    const buttons: Box = { left: 601, right: 905, top: 239, bottom: 404 };
    const [me, fought, waiting] = [on(480, 200), on(520, 200), on(630, 300)];
    const none = { x: 0, y: 0 };
    const by = giveWay(phone, me, [], [buttons], none, { at: fought, size: 1 }, [waiting]);
    const { x, y } = worldToView(phone, waiting);
    expect(x + by.x < buttons.left || y + by.y < buttons.top).toBe(true);
    // Whoever plays stays clear of everything themselves.
    expect(worldToView(phone, me).x + by.x).toBeGreaterThan(200);
  });

  it("the view follows somebody who walks behind the skills without a jump", () => {
    let by = { x: 0, y: 0 };
    for (let y = 500; y < 740; y += 2) {
      const next = giveWay(view, leader, [at(600, y)], panels, by);
      expect(Math.hypot(next.x - by.x, next.y - by.y)).toBeLessThan(12);
      by = next;
    }
    expect(by.y).toBeLessThan(-80);
  });

  it("goes back when nobody is hidden any more", () => {
    const by = giveWay(view, leader, [], panels, { x: 40, y: -110 });
    expect(Math.hypot(by.x, by.y)).toBeLessThan(2);
  });

  it("moves slowly, slower still while the player takes aim, and arrives", () => {
    const target = { x: 0, y: -120 };
    const calm = easeGiving({ x: 0, y: 0 }, target, 1 / 60);
    const aiming = easeGiving({ x: 0, y: 0 }, target, 1 / 60, true);
    expect(calm.y).toBeGreaterThan(-3);
    expect(aiming.y).toBeGreaterThan(-1);
    let now = { x: 0, y: 0 };
    for (let i = 0; i < 300; i++) now = easeGiving(now, target, 1 / 60);
    expect(now.y).toBeCloseTo(-120, 0);
  });
});

describe("a label over the scene", () => {
  const size = { width: 200, height: 60 };
  const free = ({ x, y }: Point) =>
    panels.every(
      (p) => x >= p.right || x + size.width <= p.left || y >= p.bottom || y + size.height <= p.top,
    );

  it("stays where it belongs when nothing is in its way", () => {
    expect(besidePanels({ x: 500, y: 300 }, size, panels, view, 8)).toEqual({ x: 500, y: 300 });
  });

  it("stops at the edge of the screen", () => {
    expect(besidePanels({ x: 1190, y: -40 }, size, panels, view, 8)).toEqual({ x: 992, y: 8 });
  });

  it("moves out from under a panel, to the nearest free place", () => {
    const place = besidePanels({ x: 100, y: 240 }, size, panels, view, 8);
    expect(free(place)).toBe(true);
    expect(place).toEqual({ x: 100, y: cards.bottom + 8 });
  });
});
