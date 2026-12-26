/**
 * A light wind over the town: leaves stir, and cloth that hangs swings from its upper edge. The graphics card does
 * all of it, from where a thing stands and the time, so that nothing here costs a draw call or a line of code a frame.
 */
import { BufferAttribute, Vector3, type BufferGeometry, type IUniform, type Material } from "three";
import type { Daylight } from "./daylight.ts";

/** Lower than this it does not hang, it lies. */
const HANGS = 0.25;
/** How far all of a sheet has to look one way: a roll or a cushion looks every way. */
const FLAT = 0.6;

/**
 * How far each point of a cloth can swing, 0 to 1: none along its upper edge, the most at the foot of a long one. Rolls,
 * cushions and what lies flat stay as they are. The two sides of a sheet get the same.
 */
export function looseness(geometry: BufferGeometry): Float32Array {
  const position = geometry.getAttribute("position");
  const index = geometry.index!;
  // Corners in the same place belong together, though each may have its own colour or normal.
  const first = new Map<string, number>();
  const root = Array.from({ length: position.count }, (_, i) => {
    const key = [position.getX(i), position.getY(i), position.getZ(i)]
      .map((v) => Math.round(v * 1000))
      .join();
    const known = first.get(key);
    if (known === undefined) first.set(key, i);
    return known ?? i;
  });
  const top = (i: number): number => {
    while (root[i] !== i) i = root[i] = root[root[i]!]!;
    return i;
  };
  for (let i = 0; i < index.count; i += 3) {
    const a = top(index.getX(i));
    root[top(index.getX(i + 1))] = a;
    root[top(index.getX(i + 2))] = a;
  }
  const sheets = new Map<number, { low: number; high: number; way: Vector3; area: number }>();
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  for (let i = 0; i < index.count; i += 3) {
    a.fromBufferAttribute(position, index.getX(i));
    b.fromBufferAttribute(position, index.getX(i + 1));
    c.fromBufferAttribute(position, index.getX(i + 2));
    const key = top(index.getX(i));
    const sheet = sheets.get(key) ?? { low: a.y, high: a.y, way: new Vector3(), area: 0 };
    sheet.low = Math.min(sheet.low, a.y, b.y, c.y);
    sheet.high = Math.max(sheet.high, a.y, b.y, c.y);
    const across = b.sub(a).cross(c.sub(a));
    sheet.area += across.length();
    sheet.way.add(across);
    sheets.set(key, sheet);
  }
  return Float32Array.from({ length: position.count }, (_, i) => {
    const sheet = sheets.get(top(i));
    if (!sheet) return 0;
    const { low, high, way, area } = sheet;
    if (high - low < HANGS || way.length() < FLAT * area) return 0;
    return ((high - position.getY(i)) / (high - low)) ** 1.3 * Math.min(1, high - low);
  });
}

/** Lets the wind at a cloth: once for each model, however often it is built. */
export function hang(geometry: BufferGeometry): void {
  if (!geometry.hasAttribute("loose"))
    geometry.setAttribute("loose", new BufferAttribute(looseness(geometry), 1));
}

/** Units a cloth of one unit swings, and a crown's leaves. */
const SWING = 0.075;
const STIR = 0.05;

/**
 * Moves what is painted with this. Two slow waves cross the town, so that neighbours are never in step. Far
 * houses stand still. `along`: the way the wind goes, in the scene's directions. To be done last.
 */
export function blown(
  material: Material,
  kind: "cloth" | "leaf",
  time: IUniform<number>,
  along: Vector3,
  { uAir }: Pick<Daylight, "uAir">,
): void {
  const { onBeforeCompile } = material;
  const key = material.customProgramCacheKey;
  material.onBeforeCompile = (shader, renderer) => {
    onBeforeCompile.call(material, shader, renderer);
    Object.assign(shader.uniforms, { uWindTime: time, uWind: { value: along }, uAir });
    const from = "#include <begin_vertex>";
    if (!shader.vertexShader.includes(from))
      throw new Error("three.js changed its shaders: see breeze.ts");
    const swings =
      kind === "cloth"
        ? `loose * ${SWING} * (0.6 * sin(dsT * 1.15 + dsOwn - transformed.y * 1.1) + 0.3 * sin(dsT * 2.3 + dsOwn * 2.0 + dsAt.x * 2.4 + dsAt.z * 2.1) + 0.1)`
        : `${STIR} * smoothstep(0.2, 2.5, transformed.y) * (0.65 * sin(dsT * 0.8 + dsOwn) + 0.35 * sin(dsT * 1.9 + dsAt.x * 2.1 + dsAt.y * 1.7 + dsAt.z * 1.9))`;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>\nuniform float uWindTime;\nuniform vec3 uWind;\nuniform vec2 uAir;${kind === "cloth" ? "\nattribute float loose;" : ""}`,
      )
      .replace(
        from,
        `${from}
      {
        mat4 dsPlace = modelMatrix;
        #ifdef USE_INSTANCING
          dsPlace = modelMatrix * instanceMatrix;
        #endif
        #ifdef USE_BATCHING
          dsPlace = modelMatrix * batchingMatrix;
        #endif
        vec3 dsAt = (dsPlace * vec4(transformed, 1.0)).xyz;
        float dsOwn = dsAt.x * 0.43 + dsAt.z * 0.37 + sin(dsAt.x * 0.19 - dsAt.z * 0.23) * 2.0;
        float dsT = uWindTime;
        float dsBlow = 0.7 + 0.3 * sin(dsT * 0.31 + dsAt.x * 0.05 - dsAt.z * 0.04);
        dsBlow *= 1.0 - smoothstep(uAir.x, uAir.y, length(dsAt.xz));
        // Nothing is stretched where it stands, so the way back is the way there, turned round.
        transformed += (uWind * mat3(dsPlace)) * dsBlow * ${swings};
      }`,
      );
  };
  material.customProgramCacheKey = () => `${key.call(material)} blown ${kind}`;
}
