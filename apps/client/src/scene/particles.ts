/**
 * Sparks, flames, motes: soft glowing points with a life of their own. One
 * draw call for all of them. Nothing here matters to the rules, so it may use
 * `Math.random`.
 */
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DynamicDrawUsage,
  Points,
  ShaderMaterial,
} from "three";

export interface Spark {
  x: number;
  y: number;
  z: number;
  vx?: number;
  vy?: number;
  vz?: number;
  /** Seconds. */
  life: number;
  /** Size in scene units at birth; it shrinks to `end` times that. */
  size: number;
  end?: number;
  color: number;
  /** Colour at the end of its life. */
  to?: number;
  /** Pull downwards, units per second squared (negative: it rises faster). */
  gravity?: number;
  alpha?: number;
}

export interface Particles {
  readonly points: Points;
  add(spark: Spark): void;
  /** `n` sparks thrown outwards from a point. */
  burst(
    at: { x: number; y: number; z: number },
    n: number,
    spark: Pick<Spark, "life" | "size" | "color" | "to" | "gravity" | "alpha"> & {
      speed: number;
      up?: number;
      spread?: number;
    },
  ): void;
  /** `scale`: canvas pixels per scene unit. */
  update(seconds: number, scale: number): void;
  clear(): void;
}

const MAX = 900;

export function createParticles(): Particles {
  const live: Array<Required<Spark> & { age: number }> = [];
  const position = new BufferAttribute(new Float32Array(MAX * 3), 3);
  const color = new BufferAttribute(new Float32Array(MAX * 4), 4);
  const size = new BufferAttribute(new Float32Array(MAX), 1);
  for (const a of [position, color, size]) a.setUsage(DynamicDrawUsage);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", position);
  geometry.setAttribute("tone", color);
  geometry.setAttribute("size", size);
  const material = new ShaderMaterial({
    uniforms: { scale: { value: 1 } },
    vertexShader: `attribute vec4 tone; attribute float size; uniform float scale; varying vec4 vTone;
      void main() {
        vTone = tone;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = max(1.0, size * scale);
      }`,
    fragmentShader: `varying vec4 vTone;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float a = smoothstep(1.0, 0.0, d);
        gl_FragColor = vec4(vTone.rgb, vTone.a * a * a);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  const points = new Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 20;
  const a = new Color();
  const b = new Color();

  const add = (s: Spark): void => {
    if (live.length >= MAX) live.shift();
    live.push({
      vx: 0,
      vy: 0,
      vz: 0,
      end: 0.3,
      to: s.color,
      gravity: 0,
      alpha: 1,
      ...s,
      age: 0,
    });
  };

  return {
    points,
    add,
    burst(at, n, spark) {
      for (let i = 0; i < n; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = spark.speed * (0.4 + Math.random() * 0.8);
        const spread = spark.spread ?? 0.1;
        add({
          x: at.x + (Math.random() - 0.5) * spread,
          y: at.y + (Math.random() - 0.5) * spread,
          z: at.z + (Math.random() - 0.5) * spread,
          vx: Math.cos(angle) * speed,
          vz: Math.sin(angle) * speed,
          vy: (spark.up ?? speed) * (0.3 + Math.random()),
          life: spark.life * (0.6 + Math.random() * 0.6),
          size: spark.size * (0.6 + Math.random() * 0.7),
          color: spark.color,
          to: spark.to ?? spark.color,
          gravity: spark.gravity ?? 0,
          alpha: spark.alpha ?? 1,
        });
      }
    },
    update(seconds, scale) {
      material.uniforms.scale!.value = scale;
      let n = 0;
      for (let i = 0; i < live.length; i++) {
        const s = live[i]!;
        s.age += seconds;
        if (s.age >= s.life) continue;
        s.vy -= s.gravity * seconds;
        s.x += s.vx * seconds;
        s.y = Math.max(0.03, s.y + s.vy * seconds);
        s.z += s.vz * seconds;
        const t = s.age / s.life;
        a.setHex(s.color).lerp(b.setHex(s.to), t);
        position.setXYZ(n, s.x, s.y, s.z);
        color.setXYZW(n, a.r, a.g, a.b, s.alpha * Math.min(1, (1 - t) * 2) * Math.min(1, t * 8));
        size.setX(n, s.size * (1 + (s.end - 1) * t));
        live[n++] = s;
      }
      live.length = n;
      geometry.setDrawRange(0, n);
      points.visible = n > 0;
      for (const attribute of [position, color, size]) attribute.needsUpdate = true;
    },
    clear() {
      live.length = 0;
    },
  };
}
