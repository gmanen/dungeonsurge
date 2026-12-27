import { hex, hexDistance, hexNeighbors, hexToWorld } from "@dungeonsurge/core";
import { describe, expect, it } from "vitest";
import { standAside } from "../src/run/aside.ts";
import { toPixels, worldToView } from "../src/scene/iso.ts";

const fire = hex(0, 0);
const flat = { x: 0, y: 0, width: 0, height: 0, zoom: 1 };
const onScreen = (h: { q: number; r: number }) => worldToView(flat, toPixels(hexToWorld(h)));
/** The hexes next to `of`, those nearest to the camera first. */
const nearest = (of: { q: number; r: number }) =>
  [...hexNeighbors(of)].sort((a, b) => onScreen(b).y - onScreen(a).y);

describe("where the player listens from", () => {
  it("whoever stands right in front of somebody steps aside", () => {
    const [front] = nearest(fire);
    const dorn = hexNeighbors(fire).find((h) => hexDistance(h, front!) === 2)!;
    const spot = standAside(() => true, front!, fire, [dorn]);
    expect(spot).not.toBeNull();
    const [me, them, flame] = [onScreen(spot!), onScreen(dorn), onScreen(fire)];
    for (const other of [them, flame])
      expect(me.y <= other.y || Math.abs(me.x - other.x) > 30).toBe(true);
  });

  it("only to where one can stand, and not where somebody stands already", () => {
    const [front, second] = nearest(fire);
    const people = [hex(2, -1), hex(-2, 1)];
    const open = [second!, ...people];
    const spot = standAside(
      (h) => open.some((o) => o.q === h.q && o.r === h.r),
      front!,
      fire,
      people,
    );
    expect(spot).toEqual(second);
  });

  it("whoever hides nobody stays where they are", () => {
    const first = standAside(() => true, nearest(fire)[0]!, fire, [hex(0, -2)])!;
    expect(standAside(() => true, first, fire, [hex(0, -2)])).toBeNull();
  });

  it("they stand among the others rather than far out to a side: an upright phone is narrow", () => {
    const people = [hex(-2, 1), hex(0, -1), hex(2, -1)];
    const left = Math.min(...people.map((h) => onScreen(h).x));
    const spot = standAside(() => true, hex(-2, -1), fire, people);
    expect(onScreen(spot!).x).toBeGreaterThanOrEqual(left - 1);
  });
});
