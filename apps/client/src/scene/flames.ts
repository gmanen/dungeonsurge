/** Flames as they are drawn in a film: a flat, licking shape in two tones, not a cloud of sparks. */
import {
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  type IUniform,
} from "three";

/** More than this many are never in view. */
const MOST = 64;

export interface Flames {
  readonly mesh: Mesh;
  /** Those that burn in this frame: where, and how large. */
  show(fires: ReadonlyArray<{ at: readonly [number, number, number]; size: number }>): void;
}

export function createFlames(time: IUniform<number>): Flames {
  const quad = new PlaneGeometry(1, 1);
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute("position", quad.getAttribute("position"));
  geometry.setIndex(quad.getIndex());
  const burning = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  burning.setUsage(DynamicDrawUsage);
  geometry.setAttribute("burning", burning);
  geometry.instanceCount = 0;
  const material = new ShaderMaterial({
    uniforms: { uTime: time },
    vertexShader: /* glsl */ `
      attribute vec4 burning; varying vec2 vAt; varying float vSeed;
      void main() {
        vAt = vec2(position.x * 2.0, position.y + 0.5);
        vSeed = burning.x * 3.7 + burning.z * 5.3 + burning.y;
        vec4 at = viewMatrix * vec4(burning.xyz, 1.0);
        at.xyz += vec3(position.x * 0.42, vAt.y * 0.66 - 0.1, 0.12) * burning.w;
        gl_Position = projectionMatrix * at;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; varying vec2 vAt; varying float vSeed;
      /** Below 1 inside a tongue of flame this high and wide. */
      float tongue(vec2 p, float high, float wide) {
        float y = p.y / high;
        if (y <= 0.0 || y >= 1.0) return 9.0;
        // Round at the foot, drawn out to a point.
        return abs(p.x) / (wide * sin(3.1416 * pow(y, 0.5)) * (1.0 - y * 0.35) + 0.001);
      }
      void main() {
        // Drawn on twos: it holds each shape for a moment.
        float t = floor(uTime * 12.0) / 12.0;
        vec2 p = vAt;
        p.x += (sin(p.y * 5.0 - t * 9.0 + vSeed) * 0.22 + sin(p.y * 9.0 - t * 14.0 + vSeed * 2.0) * 0.08) * p.y;
        float high = 0.86 + 0.12 * sin(t * 7.0 + vSeed * 3.0);
        // Three tongues, each with its own life; now and then a scrap tears off the tallest.
        float left = 0.5 + 0.14 * sin(t * 8.3 + vSeed * 5.0);
        float right = 0.62 + 0.13 * sin(t * 6.1 + vSeed);
        vec2 l = p - vec2(-0.3 - p.y * 0.22, 0.03);
        vec2 r = p - vec2(0.27 + p.y * 0.2, 0.05);
        float outer = min(tongue(p, high, 0.46), min(tongue(l, left, 0.27), tongue(r, right, 0.26)));
        // They share one body at the foot.
        outer = min(outer, length((p - vec2(0.0, 0.2)) / vec2(0.5, 0.19)));
        float torn = fract(t * 0.9 + vSeed);
        outer = min(outer, length((p - vec2(0.16 + torn * 0.1, 0.66 + torn * 0.24)) / vec2(0.1, 0.055) / (1.05 - torn)));
        float inner = min(tongue(p - vec2(0.02, 0.06), high * 0.58, 0.28), tongue(r - vec2(-0.04, 0.03), right * 0.5, 0.13));
        float w = fwidth(p.x) * 2.5;
        float shape = 1.0 - smoothstep(1.0 - w, 1.0 + w, outer);
        if (shape < 0.01) discard;
        vec3 tone = mix(vec3(1.0, 0.36, 0.06), vec3(1.0, 0.62, 0.16), smoothstep(0.5, 0.1, p.y));
        tone = mix(tone, vec3(1.0, 0.9, 0.62), 1.0 - smoothstep(1.0 - w, 1.0 + w, inner));
        gl_FragColor = vec4(tone, shape);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 20;
  return {
    mesh,
    show(fires) {
      let n = 0;
      for (const { at, size } of fires)
        if (size > 0 && n < MOST) burning.setXYZW(n++, at[0], at[1], at[2], size);
      geometry.instanceCount = n;
      burning.needsUpdate = true;
    },
  };
}
