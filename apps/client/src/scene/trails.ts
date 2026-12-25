/**
 * The white streak behind a blade. It is laid along the way that the blade really
 * took, from frame to frame, so it begins at the blade, follows it, and wears away
 * from its tail. Three flat tones with hard edges, as in `cutouts.ts`.
 */
import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Mesh,
  ShaderMaterial,
  Vector3,
} from "three";
import type { Tones } from "./cutouts.ts";

/**
 * What leaves a streak: gives the near and the far end of its edge while it cuts, and how far that
 * is to the side of where it faces (radians); null when it does not cut.
 */
export interface Cutting {
  edge(near: Vector3, far: Vector3): number | null;
}

export interface Streak {
  tones: Tones;
  heavy: boolean;
  /** A companion's: fainter than the player's own. */
  quiet: boolean;
  /** A monster's: shorter. */
  rough?: boolean;
  /** How far to each side the blow lands (radians): only there is the streak at its full width. */
  half: number;
}

export interface Trails {
  readonly mesh: Mesh;
  /** The next cut of `by` leaves a streak. */
  follow(by: Cutting, streak: Streak): void;
  /** Once a frame, when everybody has moved. */
  draw(seconds: number): void;
}

interface Mark {
  near: Vector3;
  far: Vector3;
  /** 1 where the blow lands, less beside it. */
  full: number;
  age: number;
}
interface Trail {
  by: Cutting;
  streak: Streak;
  marks: Mark[];
  /** Seconds it has waited for the cut, or since the cut was over. */
  waited: number;
  over: boolean;
  seed: number;
}

const MOST = 10;
/** Pieces of a streak, whatever the number of frames it was seen in. */
const PIECES = 28;
/** A streak lasts this long behind the blade (seconds). */
const LASTS = 0.11;
const HEAVY_LASTS = 0.15;
/** A cut that has not begun by then does not come. */
const PATIENCE = 0.9;

/** Between `b` and `c`, on a curve that also passes through `a` and `d`. */
function curve(out: Vector3, a: Vector3, b: Vector3, c: Vector3, d: Vector3, t: number): Vector3 {
  const at = (p: number, q: number, r: number, s: number) =>
    q + 0.5 * t * (r - p + t * (2 * p - 5 * q + 4 * r - s + t * (3 * (q - r) + s - p)));
  return out.set(at(a.x, b.x, c.x, d.x), at(a.y, b.y, c.y, d.y), at(a.z, b.z, c.z, d.z));
}

export function createTrails(): Trails {
  const points = MOST * (PIECES + 1) * 2;
  const geometry = new BufferGeometry();
  const buffer = (name: string, size: number) => {
    const b = new BufferAttribute(new Float32Array(points * size), size);
    b.setUsage(DynamicDrawUsage);
    geometry.setAttribute(name, b);
    return b;
  };
  const position = buffer("position", 3);
  const place = buffer("place", 4);
  const full = buffer("full", 1);
  const core = buffer("core", 3);
  const tone = buffer("tone", 3);
  const edge = buffer("edge", 3);
  const index: number[] = [];
  for (let n = 0; n < MOST; n++)
    for (let i = 0; i < PIECES; i++) {
      const a = (n * (PIECES + 1) + i) * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  geometry.setIndex(index);
  const material = new ShaderMaterial({
    vertexShader: /* glsl */ `
      attribute vec4 place; attribute float full; attribute vec3 core; attribute vec3 tone; attribute vec3 edge;
      varying vec4 vPlace; varying float vFull; varying vec3 vCore; varying vec3 vTone; varying vec3 vEdge;
      void main() {
        vPlace = place; vFull = full; vCore = core; vTone = tone; vEdge = edge;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      // Along it (0 the tail, 1 the blade), across it (0 inside, 1 the point), how strong, a seed.
      varying vec4 vPlace; varying float vFull; varying vec3 vCore; varying vec3 vTone; varying vec3 vEdge;
      float chance(float n) { return fract(sin(n * 91.7) * 4375.5); }
      void main() {
        float u = vPlace.x; float d = 1.0 - vPlace.y;
        // Thin at the tail, and torn there in uneven bites.
        float own = floor(u * 9.0);
        float thick = 0.62 * vFull * pow(u, 1.3) * (1.0 - (1.0 - u) * 0.6 * chance(own + vPlace.w * 17.0));
        float w = max(fwidth(d), 0.001);
        float shape = 1.0 - smoothstep(thick - w, thick + w, d);
        if (shape * vPlace.z < 0.01) discard;
        float mid = 1.0 - smoothstep(thick * 0.72 - w, thick * 0.72 + w, d);
        float pale = (1.0 - smoothstep(thick * 0.36 - w, thick * 0.36 + w, d)) * step(0.3, u);
        gl_FragColor = vec4(mix(mix(vEdge, vTone, mid), vCore, pale), shape * vPlace.z);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    forceSinglePass: true,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 21;
  mesh.visible = false;

  let trails: Trail[] = [];
  const near = new Vector3();
  const far = new Vector3();

  return {
    mesh,
    follow(by, streak) {
      trails = trails.filter((t) => t.by !== by || t.marks.length > 0);
      if (trails.length >= MOST) trails.shift();
      trails.push({ by, streak, marks: [], waited: 0, over: false, seed: Math.random() });
    },
    draw(seconds) {
      let shown = 0;
      trails = trails.filter((t) => {
        const lasts = t.streak.heavy ? HEAVY_LASTS : LASTS;
        for (const m of t.marks) m.age += seconds;
        const cuts = t.over ? null : t.by.edge(near, far);
        if (cuts !== null)
          t.marks.push({
            near: near.clone(),
            far: far.clone(),
            age: 0,
            full: 1 - 0.75 * Math.min(1, Math.max(0, (Math.abs(cuts) - t.streak.half) / 0.3)),
          });
        else if (t.marks.length > 0) t.over = true;
        else if ((t.waited += seconds) > PATIENCE) return false;
        // One mark older than it lasts stays, for the tail to end between two.
        while (t.marks.length > 1 && (t.marks[1] as Mark).age > lasts) t.marks.shift();
        const { marks } = t;
        if (marks.length < 2) return !t.over;
        const newest = (marks.at(-1) as Mark).age;
        if (newest >= lasts) return false;
        const oldest = Math.min(lasts, (marks[0] as Mark).age);
        const strong = t.streak.quiet ? 0.5 : t.streak.rough ? 0.65 : 0.8;
        let k = 1;
        for (let i = 0; i <= PIECES; i++) {
          const age = oldest + ((newest - oldest) * i) / PIECES;
          while (k < marks.length - 1 && (marks[k] as Mark).age > age) k++;
          const [b, c] = [marks[k - 1] as Mark, marks[k] as Mark];
          const [a, d] = [marks[k - 2] ?? b, marks[k + 1] ?? c];
          const s = Math.min(1, Math.max(0, (b.age - age) / Math.max(1e-5, b.age - c.age)));
          curve(near, a.near, b.near, c.near, d.near, s);
          curve(far, a.far, b.far, c.far, d.far, s);
          const at = (shown * (PIECES + 1) + i) * 2;
          // It wears away from its tail, however long the blade has been at rest.
          const u = 1 - age / lasts;
          const { tones } = t.streak;
          for (const [n, p] of [near, far].entries()) {
            full.setX(at + n, b.full + (c.full - b.full) * s);
            position.setXYZ(at + n, p.x, p.y, p.z);
            place.setXYZW(at + n, u, n, strong, t.seed);
            core.setXYZ(at + n, tones.core.r, tones.core.g, tones.core.b);
            tone.setXYZ(at + n, tones.color.r, tones.color.g, tones.color.b);
            edge.setXYZ(at + n, tones.edge.r, tones.edge.g, tones.edge.b);
          }
        }
        shown++;
        return true;
      });
      mesh.visible = shown > 0;
      if (shown === 0) return;
      geometry.setDrawRange(0, shown * PIECES * 6);
      for (const b of [position, place, full, core, tone, edge]) b.needsUpdate = true;
    },
  };
}
