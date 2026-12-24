import { describe, expect, it } from "vitest";
import { Vector4 } from "three";
import { createDrips, createLife, driftDust } from "../src/scene/life.ts";
import { createParticles, type Particles, type Spark } from "../src/scene/particles.ts";

const watched = (): { particles: Particles; sparks: Spark[] } => {
  const particles = createParticles();
  const sparks: Spark[] = [];
  const { add } = particles;
  particles.add = (s) => (sparks.push(s), add(s));
  return { particles, sparks };
};

describe("small movement", () => {
  it("a drop falls into water in sight, and only then come its rings", () => {
    const life = createLife({ value: 0 });
    const { particles, sparks } = watched();
    const drips = createDrips(life, particles);
    const rings = () => life.rings.value.filter((r) => r.w > 0).length;
    for (let i = 0; i < 200; i++) drips.update(0.05, null);
    expect(sparks.length).toBe(0);
    while (sparks.length === 0) drips.update(0.05, [10, 20]);
    expect(rings()).toBe(0);
    for (let i = 0; i < 19; i++) drips.update(0.05, [10, 20]);
    expect(rings()).toBe(1);
    const { x, y } = life.rings.value.find((r) => r.w > 0)!;
    expect(Math.hypot(x - 10, y - 20)).toBeLessThan(1.5);
    // They fade once no water is in sight any more.
    for (let i = 0; i < 100; i++) drips.update(0.05, null);
    expect(rings()).toBe(0);
  });

  it("rests on the weakest machines, and while the game is paused", () => {
    const life = createLife({ value: 0 });
    const { particles, sparks } = watched();
    const drips = createDrips(life, particles);
    for (let i = 0; i < 500; i++) drips.update(0, [0, 0]);
    life.stir.value = 0;
    for (let i = 0; i < 500; i++) drips.update(0.05, [0, 0]);
    expect(sparks.length).toBe(0);
  });

  it("dust stays few, slow and pale", () => {
    const { particles, sparks } = watched();
    const spot = new Vector4(3, 4, 1.4, 1);
    for (let i = 0; i < 60 * 60; i++) driftDust(particles, 1 / 60, spot, { x: 0.3, y: 0.2 });
    // A minute's worth.
    expect(sparks.length).toBeGreaterThan(50);
    expect(sparks.length).toBeLessThan(170);
    for (const s of sparks) {
      expect(Math.hypot(s.vx!, s.vy!, s.vz!)).toBeLessThan(0.12);
      expect(s.color >> 16).toBeLessThan(s.color & 0xff);
    }
  });
});
