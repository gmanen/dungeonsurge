/**
 * Small, slow movement in places where nothing happens: drops that fall into
 * still water, dust in the daylight, cloth and webs in a breath of air. None
 * of it matters to the rules, so it may use `Math.random`. It is never red,
 * never fast, and the weakest machines go without.
 */
import { Vector4, type IUniform, type Material } from "three";
import type { Particles } from "./particles.ts";

/** Rings on the water at one time. */
const RINGS = 3;
/** Seconds until a ring has faded. */
const RING_LIFE = 3.2;
/** From how high a drop falls (scene units), and how fast it gets faster. */
const CEILING = 3.6;
const PULL = 9.8;
const FALL = Math.sqrt((2 * CEILING) / PULL);

export interface Life {
  time: IUniform<number>;
  /** 1, or 0 where nothing stirs. */
  stir: IUniform<number>;
  /** Rings on water: where (x, z), their age in seconds, how strong they are. */
  rings: IUniform<Vector4[]>;
}

export const createLife = (time: IUniform<number>): Life => ({
  time,
  stir: { value: 1 },
  rings: { value: Array.from({ length: RINGS }, () => new Vector4(0, 0, 0, 0)) },
});

/** `dsRings(at, fine)`: how bright the rings are at a point of the water; `fine`: how wide a pixel is. */
export const WATER_RINGS = /* glsl */ `
uniform vec4 uRings[${RINGS}];
float dsRings(vec2 at, float fine) {
  float all = 0.0;
  for (int i = 0; i < ${RINGS}; i++) {
    vec4 ring = uRings[i];
    if (ring.w <= 0.0) continue;
    float far = distance(at, ring.xy);
    if (far > 0.55) continue;
    // Two circles, one after the other, and they slow down as they widen. They stay well under the
    // size of the ring under a person, which has much the same colour.
    for (float k = 0.0; k < 2.0; k++) {
      float age = ring.z - k * 0.5;
      if (age <= 0.0) continue;
      float wide = 0.46 * (1.0 - exp(-age * 0.8));
      float line = 1.0 - smoothstep(0.012 + fine * 0.5, 0.022 + fine * 1.5, abs(far - wide));
      all = max(all, line * ring.w * (1.0 - 0.4 * k) * max(0.0, 1.0 - age / ${RING_LIFE.toFixed(1)}));
    }
  }
  return all;
}`;

/** How far down cloth hangs until it moves the most (scene units), and from where. */
const POLE = 1.95;

/**
 * Lets hanging things move in a breath of air: "cloth" more the further it is
 * below its pole, a "web" in its middle, as its threads hold it all round.
 * Every piece has its own time.
 */
export function stirred<M extends Material>(material: M, life: Life, kind: "cloth" | "web"): M {
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    Object.assign(shader.uniforms, { uLifeTime: life.time, uStir: life.stir });
    const free =
      kind === "cloth"
        ? `clamp((${POLE.toFixed(2)} - position.y) / 1.2, 0.0, 1.0)`
        : "16.0 * uv.x * (1.0 - uv.x) * uv.y * (1.0 - uv.y)";
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform float uLifeTime; uniform float uStir;",
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        {
          float dsFree = ${free};
          vec2 dsPlace = vec2(0.0);
          #ifdef USE_INSTANCING
            dsPlace = instanceMatrix[3].xz;
          #endif
          float dsOwn = dsPlace.x * 1.7 + dsPlace.y * 2.3;
          // Still most of the time; now and then a draught comes through.
          float dsDraught = 0.35 + 0.65 * smoothstep(0.1, 0.9, sin(uLifeTime * 0.31 + dsOwn));
          float dsWave = sin(uLifeTime * 1.25 + dsOwn - dsFree * 2.2) * 0.6 + sin(uLifeTime * 0.77 + dsOwn * 2.0 + position.x * 4.0) * 0.4;
          // Out from the wall, never into it.
          transformed.z += uStir * dsFree * dsFree * dsDraught * (dsWave * 0.5 + 0.5) * ${kind === "cloth" ? "0.17" : "0.06"};
          transformed.x += uStir * dsFree * dsFree * dsDraught * dsWave * ${kind === "cloth" ? "0.04" : "0.02"};
        }`,
      );
  };
  material.customProgramCacheKey = () => `${key}-stirred-${kind}`;
  return material;
}

/** Drops from the roof into a pool, one at a time, each with its rings. */
export function createDrips(life: Life, particles: Particles) {
  let wait = 1;
  let falling: { x: number; z: number; left: number } | null = null;
  let next = 0;
  return {
    /** `pool`: the middle of the water in sight, if any. */
    update(seconds: number, pool: readonly [number, number] | null): void {
      for (const ring of life.rings.value) {
        ring.z += seconds;
        if (ring.z > RING_LIFE) ring.w = 0;
      }
      if (falling) {
        falling.left -= seconds;
        if (falling.left > 0) return;
        const { x, z } = falling;
        falling = null;
        life.rings.value[next]!.set(x, z, 0, 1);
        next = (next + 1) % RINGS;
        particles.burst({ x, y: 0.06, z }, 3, {
          speed: 0.25,
          up: 0.9,
          life: 0.3,
          size: 0.035,
          color: 0x9cc8cc,
          gravity: 5,
          alpha: 0.6,
        });
        return;
      }
      if (!pool || life.stir.value === 0) return;
      wait -= seconds;
      if (wait > 0) return;
      wait = 1.8 + Math.random() * 3;
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * 1.4;
      falling = { x: pool[0] + Math.cos(a) * r, z: pool[1] + Math.sin(a) * r, left: FALL };
      particles.add({
        x: falling.x,
        y: CEILING,
        z: falling.z,
        gravity: PULL,
        life: FALL * 1.05,
        size: 0.06,
        end: 1,
        color: 0x9cc8cc,
        alpha: 0.75,
      });
    },
  };
}

/** Motes a second in a shaft of daylight, and the seconds each drifts. */
const MOTES = 1.7;
const DRIFT = 8;

/** Dust that drifts through a shaft: `spot` is where it falls and how wide and strong it is, `lean` its slant. */
export function driftDust(
  particles: Particles,
  seconds: number,
  spot: Vector4,
  lean: { x: number; y: number },
): void {
  if (Math.random() > MOTES * seconds * spot.w) return;
  const high = 0.4 + Math.random() * 3.4;
  const a = Math.random() * Math.PI * 2;
  const r = Math.sqrt(Math.random()) * spot.z * 0.8;
  particles.add({
    x: spot.x + lean.x * high + Math.cos(a) * r,
    y: high,
    z: spot.y + lean.y * high + Math.sin(a) * r,
    vx: (Math.random() - 0.5) * 0.09,
    vy: -0.02 - Math.random() * 0.05,
    vz: (Math.random() - 0.5) * 0.09,
    life: DRIFT * (0.7 + Math.random() * 0.6),
    size: 0.08 + Math.random() * 0.06,
    end: 1,
    color: 0xb9cdd8,
    alpha: 0.9,
  });
}
