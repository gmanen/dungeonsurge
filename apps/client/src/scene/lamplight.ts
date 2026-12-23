/**
 * How a place is lit: like a painted background, not like a photograph. A
 * lamp gives a small pool of light in two tones with an edge between them,
 * hot next to the flame and amber further out, and a faint brown beyond.
 * What no lamp reaches is nearly black, with a hint of blue. The moon comes
 * in only where the roof has a hole: one pale shaft, with its own shadows.
 * Figures are lit apart from this, so that they can be told from the dark.
 */
import {
  AdditiveBlending,
  Mesh,
  PlaneGeometry,
  ShaderChunk,
  ShaderMaterial,
  Vector2,
  Vector4,
  type IUniform,
  type Vector3,
  type WebGLProgramParametersWithUniforms,
} from "three";

/** What a surface's colour is multiplied with (linear light). */
const HOT = "vec3(4.0, 2.8, 1.65)";
const AMBER = "vec3(1.4, 0.93, 0.62)";
const FAINT = "vec3(0.26, 0.19, 0.15)";
const PALE = "vec3(1.75, 2.0, 2.15)";
/** In the dark: what faces the sky, and what does not. */
const NIGHT_UP = "vec3(0.16, 0.205, 0.31)";
const NIGHT_SIDE = "vec3(0.09, 0.115, 0.18)";

/** How a lamp's reach (in scene units) is written into its light's `distance`, which figures are lit by too. */
export const reachOf = (radius: number): number => radius * 3 + 4;

/** Where the shaft falls on the floor (x, z), how wide it is, and how bright. */
export interface Shaft {
  spot: IUniform<Vector4>;
  /** How far it moves sideways for each unit of height. */
  lean: IUniform<Vector2>;
}

export const createShaft = (): Shaft => ({
  spot: { value: new Vector4(0, 0, 1, 0) },
  lean: { value: new Vector2() },
});

/** Its sides: which way each lies, and how far off, as a share of the shaft's radius. */
const SIDES = [
  [0.2, 1.0],
  [1.0, 0.86],
  [1.75, 1.12],
  [2.7, 0.8],
  [3.6, 1.02],
  [4.35, 0.78],
  [5.4, 1.06],
] as const;

/** Below 1 inside the shaft. Where stones have fallen out of a roof, the hole has sides and corners. */
const HOLE = /* glsl */ `
  float dsHole(vec2 from) {
    vec2 p = from / uShaft.z;
    p += vec2(sin(p.y * 7.0 + 1.0), sin(p.x * 8.0)) * 0.035;
    float out_ = 0.0;
    ${SIDES.map(([a, d]) => `out_ = max(out_, dot(p, vec2(${Math.cos(a).toFixed(3)}, ${Math.sin(a).toFixed(3)})) / ${d.toFixed(2)});`).join("\n    ")}
    return out_;
  }`;

const PARS = /* glsl */ `
varying vec3 vViewPosition;
struct LambertMaterial { vec3 diffuseColor; float specularStrength; };
uniform vec4 uShaft;
uniform vec2 uLean;
${HOLE}
/** The brightest lamp counts, not the sum: pools stay pools where they meet. */
float dsLamp = 0.0;
float dsFar = 0.0;
float dsMoon = 0.0;
// There are lights to go through.
#define RE_Direct
void dsFire(const in float reach, const in float away, const in float facing, const in float shadow, const in float strength) {
  float near = max(0.0, 1.0 - away / reach);
  float turned = smoothstep(-0.15, 0.75, facing);
  dsLamp = max(dsLamp, near * (0.25 + 0.75 * turned) * shadow * strength);
  float far = max(0.0, 1.0 - away / (reach * 2.1));
  dsFar = max(dsFar, far * far * (0.35 + 0.65 * turned) * (0.45 + 0.55 * shadow) * strength);
}
`;

const swap = (text: string, from: string, to: string): string => {
  if (!text.includes(from)) throw new Error(`three.js changed its light loops: see lamplight.ts`);
  return text.replace(from, to);
};

/** three.js's own loops, for their shadows; what they add up is ours. */
const CALL =
  "RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );";
const [HEAD, ...REST] = ShaderChunk.lights_fragment_begin.split(CALL);
const LIGHTS =
  // The tones follow the shape; its fine relief only roughens their edges.
  "vec3 dsForm = normalize(mix(normalize(vNormal), normal, 0.45));\n" +
  swap(
    `${HEAD}`,
    "getPointLightInfo( pointLight, geometryPosition, directLight );",
    `getPointLightInfo( pointLight, geometryPosition, directLight );
    directLight.color = vec3(1.0);`,
  ) +
  /* glsl */ `if (directLight.visible) {
      vec3 dsTo = pointLight.position - geometryPosition;
      // Its colour's brightness carries the flicker and the lighting up.
      float dsReach = (pointLight.distance - 4.0) / 3.0;
      float dsBurn = clamp(pointLight.color.r / (9.0 + dsReach * 3.0), 0.0, 1.15);
      // How high it hangs counts for less than how far off it is: a torch held up still lights the floor.
      vec3 dsAloft = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
      dsTo -= dsAloft * dot(dsTo, dsAloft) * 0.6;
      dsFire(dsReach, length(dsTo), dot(dsForm, directLight.direction), directLight.color.r, dsBurn);
    }` +
  REST.join(CALL)
    .replace(
      "getDirectionalLightInfo( directionalLight, directLight );",
      "getDirectionalLightInfo( directionalLight, directLight );\ndirectLight.color = vec3(1.0);",
    )
    .replaceAll(
      CALL,
      "dsMoon = directLight.color.r * smoothstep(0.02, 0.12, dot(geometryNormal, directLight.direction));",
    );

/** Lights a surface of a place (a Lambert material) this way. Needs `vGround` and `vHigh`. */
export function lampShader(shader: WebGLProgramParametersWithUniforms, shaft: Shaft): void {
  Object.assign(shader.uniforms, { uShaft: shaft.spot, uLean: shaft.lean });
  shader.fragmentShader = swap(
    swap(shader.fragmentShader, "#include <lights_lambert_pars_fragment>", PARS),
    "#include <lights_fragment_begin>",
    LIGHTS,
  );
  shader.fragmentShader = swap(
    shader.fragmentShader,
    "vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;",
    /* glsl */ `
    // The edges between the tones wander a little, as a brush would leave them.
    float dsBrush = (sin(vGround.x * 5.1 + sin(vGround.y * 3.7 + vHigh * 4.0)) + sin(vGround.y * 6.3 + vHigh * 5.0 + sin(vGround.x * 4.3))) * 0.014;
    float dsV = dsLamp + dsBrush * step(0.02, dsLamp);
    float dsW = fwidth(dsV) * 0.6 + 0.012;
    float dsSky = smoothstep(0.3, 0.5, dot(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz)));
    vec3 dsLight = mix(${NIGHT_SIDE}, ${NIGHT_UP}, dsSky);
    dsLight += ${FAINT} * dsFar * 2.0;
    dsLight = mix(dsLight, ${AMBER} * (0.62 + 0.75 * dsV), smoothstep(0.2 - dsW, 0.2 + dsW, dsV));
    dsLight = mix(dsLight, ${HOT} * (0.7 + 0.45 * dsV), smoothstep(0.56 - dsW, 0.56 + dsW, dsV));
    if (uShaft.w > 0.0) {
      float dsIn = dsHole(vGround - uLean * vHigh - uShaft.xy);
      float dsPale = (1.0 - smoothstep(0.985, 1.015, dsIn)) * dsMoon;
      dsLight = mix(dsLight, max(dsLight, ${PALE}), dsPale * uShaft.w);
      // What it lights up throws some of it back.
      dsLight += vec3(0.16, 0.19, 0.24) * uShaft.w * (1.0 - smoothstep(0.8, 2.6, dsIn)) * (1.0 - dsPale);
    }
    // Where a shape turns sharply, a board's edge or a stone's, runs a drawn
    // line: the colour of the thing itself, darkened.
    vec3 dsBend = fwidth(normalize(vNormal));
    float dsTurn = length(dsBend) / max(length(fwidth(vViewPosition)), 1e-5);
    float dsInk = smoothstep(9.0, 22.0, dsTurn);
    // And where it turns away from the eye.
    dsInk = max(dsInk, smoothstep(0.86, 0.94, 1.0 - abs(normalize(vNormal).z)));
    dsInk *= 1.0 - 0.35 * smoothstep(0.5, 0.9, dsV);
    vec3 outgoingLight = diffuseColor.rgb * dsLight * mix(vec3(1.0), vec3(0.2, 0.13, 0.13), dsInk);`,
  );
}

/** How high up the light of the shaft can be seen in the dust. */
const HIGH = 7;

/** The dust in the shaft: a flat, see-through shape that faces the camera. */
export function createBeam(shaft: Shaft, time: IUniform<number>): Mesh {
  const material = new ShaderMaterial({
    uniforms: { uShaft: shaft.spot, uLean: shaft.lean, uTime: time },
    vertexShader: /* glsl */ `
      uniform vec4 uShaft; uniform vec2 uLean; varying vec2 vAt;
      void main() {
        vAt = vec2(position.x * 2.0, position.y + 0.5);
        float high = vAt.y * ${HIGH.toFixed(1)};
        vec4 mid = viewMatrix * vec4(uShaft.x + uLean.x * high, high, uShaft.y + uLean.y * high, 1.0);
        vec3 along = normalize((viewMatrix * vec4(uLean.x, 1.0, uLean.y, 0.0)).xyz);
        vec3 aside = normalize(cross(along, vec3(0.0, 0.0, 1.0)));
        mid.xyz += aside * position.x * 2.0 * uShaft.z * 1.02;
        gl_Position = projectionMatrix * mid;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec4 uShaft; uniform float uTime; varying vec2 vAt;
      void main() {
        float x = vAt.x;
        float sides = 1.0 - smoothstep(0.55, 1.0, abs(x));
        // Streaks, where the hole's rim lets more or less through.
        float streaks = 0.72 + 0.16 * sin(x * 9.0 + 1.0) + 0.12 * sin(x * 21.0 + sin(uTime * 0.13) * 1.5);
        float ends = smoothstep(0.0, 0.22, vAt.y) * (1.0 - smoothstep(0.35, 1.0, vAt.y));
        gl_FragColor = vec4(vec3(0.62, 0.72, 0.86) * sides * streaks * ends * 0.1 * uShaft.w, 1.0);
        #include <colorspace_fragment>
      }`,
    blending: AdditiveBlending,
    transparent: true,
    depthWrite: false,
    // It would end in a line where it goes through something.
    depthTest: false,
  });
  const beam = new Mesh(new PlaneGeometry(1, 1, 1, 8), material);
  beam.frustumCulled = false;
  beam.renderOrder = 18;
  return beam;
}

/** Aims the shaft along the moon's light. */
export function leanWith(shaft: Shaft, moon: Vector3, target: Vector3): void {
  const high = moon.y - target.y;
  shaft.lean.value.set((moon.x - target.x) / high, (moon.z - target.z) / high);
}
