/** Smoke over chimneys as it is painted: a few round puffs in two flat tones that grow, drift and thin out. All in one call. */
import {
  Color,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  type IUniform,
  type Vector3,
} from "three";

/** A plume over a chimney of size 1 is this wide and high. */
const WIDE = 4;
const HIGH = 5;

/** `at`: the mouth of each chimney and how large it is. `dusk`: 0 by day to 1. `party`: where they stand, who are to be seen through it. */
export function createSmoke(
  at: ReadonlyArray<{ mouth: Vector3; size: number }>,
  time: IUniform<number>,
  dusk: number,
  party: Vector3[],
): Mesh {
  const quad = new PlaneGeometry(1, 1);
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute("position", quad.getAttribute("position"));
  geometry.setIndex(quad.getIndex());
  geometry.setAttribute(
    "rising",
    new InstancedBufferAttribute(
      new Float32Array(at.flatMap(({ mouth, size }) => [...mouth.toArray(), size])),
      4,
    ),
  );
  geometry.instanceCount = at.length;
  const between = (day: string, evening: string) => new Color(day).lerp(new Color(evening), dusk);
  const material = new ShaderMaterial({
    uniforms: {
      uTime: time,
      uParty: { value: party },
      uPale: { value: between("#fdf3e2", "#77709c") },
      uDark: { value: between("#a99dba", "#4a4676") },
    },
    vertexShader: /* glsl */ `
      attribute vec4 rising; varying vec2 vAt; varying vec2 vSeen; varying float vSeed;
      void main() {
        vAt = vec2((position.x + 0.35) * ${WIDE.toFixed(1)}, (position.y + 0.5) * ${HIGH.toFixed(1)} - 0.35);
        vSeed = fract(rising.x * 0.37 + rising.z * 0.53) * 10.0;
        vec4 at = viewMatrix * modelMatrix * vec4(rising.xyz, 1.0);
        at.xy += vAt * rising.w;
        vSeen = at.xy;
        gl_Position = projectionMatrix * at;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform vec3 uPale, uDark; uniform vec3 uParty[${party.length}];
      varying vec2 vAt; varying vec2 vSeen; varying float vSeed;
      void main() {
        float all = 0.0, lit = 0.0;
        for (int i = 0; i < 8; i++) {
          float turn = uTime * 0.055 + vSeed + float(i) / 8.0;
          float k = fract(turn);
          float dice = fract(sin((floor(turn) + float(i) * 7.0) * 12.99 + vSeed) * 437.58);
          vec2 middle = vec2(1.5 * k * k + sin(k * 5.0 + vSeed + dice * 3.0) * 0.12 * k, k * 3.6);
          float wide = (0.26 + 0.62 * k) * (0.8 + 0.4 * dice);
          vec2 d = (vAt - middle) / wide;
          // Lobes round its edge, so that no puff is a ball.
          float edge = 1.0 + 0.1 * sin(atan(d.y, d.x) * 3.0 + dice * 6.0 + uTime * 0.2);
          float in_ = 1.0 - smoothstep(0.7, 1.0, length(d) / edge);
          float there = in_ * smoothstep(0.0, 0.08, k) * pow(1.0 - k, 0.9) * 0.8;
          float bright = 1.0 - smoothstep(0.72, 0.9, length(d - vec2(-0.28, 0.3)));
          lit = mix(lit, bright, there / max(there + all * (1.0 - there), 0.001));
          all += there * (1.0 - all);
        }
        // The view has no vanishing point: what lies over somebody has their place in it.
        for (int i = 0; i < ${party.length}; i++) {
          vec2 off = vSeen - (viewMatrix * vec4(uParty[i] + vec3(0.0, 0.95, 0.0), 1.0)).xy;
          all *= mix(0.12, 1.0, smoothstep(0.8, 2.0, length(off * vec2(1.0, 0.8))));
        }
        if (all < 0.01) discard;
        gl_FragColor = vec4(mix(uDark, uPale, lit), all);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new Mesh(geometry, material);
  mesh.name = "smoke";
  // The quads stand elsewhere than three.js believes.
  mesh.frustumCulled = false;
  mesh.renderOrder = 19;
  return mesh;
}
