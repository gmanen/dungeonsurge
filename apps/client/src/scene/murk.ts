/**
 * What lies beyond: a cold haze, a little lighter round the middle of the
 * view, in slow banks. It fills the picture behind the place, and what the
 * fog of war hides fades into the very same haze instead of into black, so
 * nothing of a place not yet seen shows against it.
 */
import { Mesh, PlaneGeometry, ShaderMaterial, Vector4, type IUniform } from "three";
import { TRUE_DARKS } from "./lamplight.ts";
import type { Tones } from "./tones.ts";

/** The middle of the view on the picture plane (scene units, x and y), how many units a pixel is; one more is free. */
export interface Murk {
  view: IUniform<Vector4>;
  /** The middle of the canvas, in pixels. */
  middle: IUniform<Vector4>;
}

export const createMurk = (): Murk => ({
  view: { value: new Vector4(0, 0, 0.02, 0) },
  middle: { value: new Vector4() },
});

/** `dsMurk()`: the haze at this pixel (linear light). */
export const MURK = /* glsl */ `
uniform vec4 uMurkView;
uniform vec4 uMurkMiddle;
uniform vec3 uHaze;
float dsBank(vec2 p) {
  p += 0.9 * vec2(sin(p.y * 0.31 + 1.3), sin(p.x * 0.27 + 0.4));
  float n = sin(p.x * 0.34 + sin(p.y * 0.23) * 1.7) * sin(p.y * 0.42 + sin(p.x * 0.19 + 2.0) * 1.4);
  n += 0.5 * sin(p.x * 0.83 + p.y * 0.36 + sin(p.y * 0.61) * 1.2) * sin(p.y * 0.95 - p.x * 0.21 + 0.8);
  return smoothstep(-0.95, 1.15, n);
}
vec3 dsMurk() {
  vec2 off = (gl_FragCoord.xy - uMurkMiddle.xy) * uMurkView.z;
  // It lies far below: it moves less than the place does.
  float bank = dsBank(off + uMurkView.xy * 0.8);
  float near = exp(-dot(off, off) / 190.0);
  // A grain finer than the steps of a dark colour, or those would show as rings.
  float grain = fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  return uHaze * (0.22 + 0.95 * bank * (0.25 + 0.75 * near)) * (1.0 + grain * 0.22);
}
`;

/** The haze itself, behind everything. */
export function createBackdrop(murk: Murk, tones: Tones): Mesh {
  const material = new ShaderMaterial({
    uniforms: { uMurkView: murk.view, uMurkMiddle: murk.middle, uHaze: tones.uHaze },
    vertexShader: "void main() { gl_Position = vec4(position.xy * 2.0, 1.0, 1.0); }",
    fragmentShader: /* glsl */ `
      ${MURK}
      void main() {
        gl_FragColor = vec4(dsMurk(), 1.0);
        ${TRUE_DARKS}
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    depthWrite: false,
    depthTest: false,
  });
  // Before the place, which is drawn over it.
  material.userData.turn = -1;
  const mesh = new Mesh(new PlaneGeometry(1, 1), material);
  mesh.frustumCulled = false;
  return mesh;
}
