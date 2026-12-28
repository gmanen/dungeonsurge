/**
 * Figures made of simple shapes hung on bones. A builder collects coloured
 * parts, each on its bone, and joins them into one skinned mesh with cel
 * shading and a dark outline: two draw calls a figure. Held things (weapons,
 * a torch) are meshes of their own, so they can go from the belt to the hand.
 */
import {
  BackSide,
  Bone,
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshToonMaterial,
  Object3D,
  Skeleton,
  SkinnedMesh,
  Uint16BufferAttribute,
  Vector3,
  Vector4,
  type IUniform,
} from "three";
import { CEL, type CelKind } from "./cel.ts";
import { GRAIN_DEPTH, grainPicture, lay, type Grain } from "./grain.ts";
import type { Looks } from "./models/alike.ts";
import type { FogField } from "./shade.ts";
import { hullNormals, join, paint, put, type Placement } from "./shapes.ts";
import { thrift } from "./models/joined.ts";
import type { Mood } from "./models/kit.ts";

/** Colours as "#rrggbb" or a number. */
export type Paint = string | number;

/** How strongly each bone pulls a vertex (its place on the part's bone): for skirts and capes. */
export type Weights = (v: Vector3) => ReadonlyArray<readonly [string, number]>;

export interface PartOptions extends Placement {
  /** Shines by itself, 0 to 1 (eyes, crystals, embers). */
  glow?: number;
  /** Drawn as metal where the figure is cel shaded (cel.ts). */
  metal?: boolean;
  /** False: no dark outline (a mouth, an eye). */
  line?: boolean;
  weights?: Weights;
  /** Held things only: the relief of what it is made of (grain.ts). */
  grain?: Grain;
}

const ATTRIBUTES = [
  ["position", 3],
  ["normal", 3],
  ["color", 3],
  ["glow", 1],
  ["line", 1],
  ["metal", 1],
] as const;

/** Shared by every figure: the fog. */
export interface FigureInk {
  fog: FogField;
  /** Pictures painted for one figure go once the graphics chip has them. Only where a lost chip means a new stage. */
  brief?: boolean;
  /** Monsters that look the same share pictures and shapes. */
  looks?: Looks;
}

export interface FigureMaterials {
  body: MeshToonMaterial;
  /** The same, for held things: they have a grain. */
  held: MeshToonMaterial;
  line: MeshBasicMaterial;
  fade: IUniform<number>;
  /** The edge round it when it is struck: its colour, and how thick. */
  edge: IUniform<Vector4>;
  /** 1: all of it is in its light tone. */
  flat: IUniform<number>;
  /** 1 while its eyes shine, 0 when it is dead. */
  lit: IUniform<number>;
  rim: MeshBasicMaterial;
  /** What draws that edge, hidden until then. */
  edges: Mesh[];
}

/** The paint of that edge, for a mesh whose outline is painted with `line`. */
export function edgePaint(
  ink: FigureInk,
  line: MeshBasicMaterial,
  { fade, edge }: Pick<FigureMaterials, "fade" | "edge">,
  cel: CelKind,
  inked = false,
): MeshBasicMaterial {
  const { map, alphaTest } = line;
  return ink.fog.patch(
    new MeshBasicMaterial({ map, alphaTest, side: BackSide, toneMapped: false }),
    { fade, outline: true, edge, cel, inked },
  );
}

/** Hangs that edge, hidden, on the mesh that draws the outline. */
export function addEdge(line: Mesh, paint: MeshBasicMaterial, edges: Mesh[]): void {
  let mesh: Mesh;
  if (line instanceof SkinnedMesh) {
    const skinned = new SkinnedMesh(line.geometry, paint);
    skinned.bind(line.skeleton, line.bindMatrix);
    // Or three.js would measure it point by point when it first shows.
    skinned.boundingSphere = line.boundingSphere;
    mesh = skinned;
  } else mesh = new Mesh(line.geometry, paint);
  mesh.frustumCulled = line.frustumCulled;
  mesh.visible = false;
  line.add(mesh);
  edges.push(mesh);
}

export function figureMaterials(ink: FigureInk, cel: CelKind): FigureMaterials {
  const fade = { value: 1 };
  const edge = { value: new Vector4(1, 1, 1, 0) };
  const flat = { value: 0 };
  const lit = { value: 1 };
  const body = ink.fog.patch(new MeshToonMaterial({ vertexColors: true }), {
    fade,
    flat,
    lit,
    cel,
  });
  const carved = new MeshToonMaterial({
    vertexColors: true,
    bumpMap: grainPicture(),
    bumpScale: GRAIN_DEPTH,
  });
  carved.defines = { ...carved.defines, USE_GRAIN: "" };
  const held = ink.fog.patch(carved, { fade, flat, lit, cel });
  const line = ink.fog.patch(
    new MeshBasicMaterial({
      vertexColors: true,
      color: new Color(...CEL[cel].line),
      side: BackSide,
    }),
    {
      fade,
      outline: true,
      cel,
    },
  );
  const rim = edgePaint(ink, line, { fade, edge }, cel);
  return { body, held, line, fade, edge, flat, lit, rim, edges: [] };
}

function dress(geometry: BufferGeometry, color: Paint, options: PartOptions): BufferGeometry {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  put(flat, options);
  paint(flat, new Color(color));
  const count = flat.getAttribute("position").count;
  flat.setAttribute(
    "glow",
    new BufferAttribute(new Float32Array(count).fill(options.glow ?? 0), 1),
  );
  flat.setAttribute(
    "line",
    new BufferAttribute(new Float32Array(count).fill(options.line === false ? 0 : 1), 1),
  );
  flat.setAttribute(
    "metal",
    new BufferAttribute(new Float32Array(count).fill(options.metal ? 1 : 0), 1),
  );
  return flat;
}

/**
 * Which way each point of the outline's hull goes; nowhere for the parts without one. Worked out when it is first
 * drawn: most bodies only stand in for a model behind a cover, and are never seen. `split`: see `hullNormals`.
 */
function outlined(geometry: BufferGeometry, split = 0): BufferAttribute {
  const line = geometry.getAttribute("line");
  geometry.deleteAttribute("line");
  return new Late(line.count, () =>
    hullNormals(geometry, split).map((n, i) => n * line.getX(Math.floor(i / 3))),
  );
}

/** Three numbers for each point, made when somebody asks for them. */
class Late extends BufferAttribute {
  constructor(count: number, make: () => Float32Array) {
    super(new Float32Array(0), 3);
    let made: Float32Array | undefined;
    Object.defineProperties(this, {
      count: { value: count },
      array: { get: () => (made ??= make()) },
    });
  }

  /** A copy is a plain list, made now. */
  override clone(): this {
    return new BufferAttribute(this.array.slice(), 3) as this;
  }
}

/** Collects the parts of one rigid thing (a sword, a shield). */
export class PropBuilder {
  private readonly parts: BufferGeometry[] = [];
  /** Where the parts of the short list begin. */
  private split = 0;
  /** The grain of what is painted so, unless a part says otherwise. */
  grains: ReadonlyMap<Paint, Grain> = new Map();

  /** `metals`: the colours that are metal wherever they are used. */
  constructor(private readonly metals: ReadonlySet<Paint> = new Set()) {}

  add(geometry: BufferGeometry, color: Paint, options: PartOptions = {}): this {
    const flat = dress(geometry, color, { metal: this.metals.has(color), ...options });
    lay(flat, options.grain ?? this.grains.get(color));
    this.parts.push(flat);
    return this;
  }

  /** Everything added from here on is the same thing once more in few triangles, for phones and for shadows. */
  short(): this {
    this.split = this.parts.length;
    return this;
  }

  build(materials: FigureMaterials): Group {
    const geometry = join(this.parts, [...ATTRIBUTES, ["uv", 2], ["grain", 3]]);
    const whole = this.parts
      .slice(0, this.split)
      .reduce((n, part) => n + part.getAttribute("position").count, 0);
    // Each list has a hull of its own, or the points they share would pull at each other's.
    geometry.setAttribute("hull", outlined(geometry, whole));
    const group = new Group();
    const mesh = new Mesh(geometry, materials.held);
    mesh.castShadow = true;
    const line = new Mesh(geometry, materials.line);
    addEdge(line, materials.rim, materials.edges);
    group.add(mesh, line);
    if (this.split) either(group, geometry, whole);
    return group;
  }
}

/** Draws only the first `whole` points of a held thing, or, where figures are drawn thriftily, only those after them. */
function either(group: Group, geometry: BufferGeometry, whole: number): void {
  const all = geometry.getAttribute("position").count;
  const show = (short: boolean): void =>
    short ? geometry.setDrawRange(whole, all - whole) : geometry.setDrawRange(0, whole);
  show(false);
  group.traverse((mesh) => {
    mesh.onBeforeRender = () => show(thrift.lists);
    mesh.onBeforeShadow = () => show(thrift.shadows);
  });
}

export interface Rig {
  root: Group;
  bones: ReadonlyMap<string, Bone>;
  materials: FigureMaterials;
  /** Height of the first bone at rest, where it is not the usual one of its body. */
  rest?: number;
  /** Its clothes could not be fetched, and it has others on: not one to keep for later. */
  lacking?: boolean;
  /** How far down the hand held things sit. */
  grip?: number;
  /** Stretches the fingers of each hand (1) or closes them (0), where it has any. */
  open?(right: number, left: number): void;
  /** Follows the bones once they are posed (a model from a file). `shut`: eyes closed; `mood`: what its face shows, if it can. */
  sync?(seconds: number, shut: boolean, mood: Mood | null, company?: Company): void;
  /** Instead of `sync`, each frame, for one that will not move again until the next `sync`. */
  keep?(): void;
  dispose(): void;
}

/** What somebody does who stands before another. Only heads for close-ups show it. */
export interface Company {
  /** Words come out of its mouth. */
  speaks: boolean;
  /** Its eyes stay on whoever it is with. */
  attentive: boolean;
}

export class RigBuilder {
  private readonly bones = new Map<string, Bone>();
  private readonly order: string[] = [];
  private readonly rest = new Map<string, Vector3>();
  private readonly parts: BufferGeometry[] = [];
  private readonly sizes = new Map<string, number>();

  /** `metals`: the colours that are metal wherever they are used. */
  constructor(private readonly metals: ReadonlySet<Paint> = new Set()) {}

  /** Everything added on this bone from now on is drawn at `scale` (a head's size). */
  size(bone: string, scale: number): this {
    this.sizes.set(bone, scale);
    return this;
  }

  /** A bone at `at` from its parent. All bones rest unturned. */
  bone(name: string, parent: string | null, x: number, y: number, z: number): this {
    const bone = new Bone();
    bone.name = name;
    bone.position.set(x, y, z);
    const from = parent ? (this.rest.get(parent) as Vector3) : new Vector3();
    if (parent) (this.bones.get(parent) as Bone).add(bone);
    this.rest.set(name, from.clone().add(bone.position));
    this.bones.set(name, bone);
    this.order.push(name);
    return this;
  }

  /** A part on a bone, placed in the bone's own space. */
  add(bone: string, geometry: BufferGeometry, color: Paint, options: PartOptions = {}): this {
    const flat = dress(geometry, color, { metal: this.metals.has(color), ...options });
    const scale = this.sizes.get(bone);
    if (scale !== undefined) flat.scale(scale, scale, scale);
    const position = flat.getAttribute("position");
    const index = new Uint16Array(position.count * 4);
    const weight = new Float32Array(position.count * 4);
    const v = new Vector3();
    const own = this.order.indexOf(bone);
    if (own < 0) throw new Error(`no bone "${bone}"`);
    for (let i = 0; i < position.count; i++) {
      if (!options.weights) {
        index[i * 4] = own;
        weight[i * 4] = 1;
        continue;
      }
      options.weights(v.fromBufferAttribute(position, i)).forEach(([name, w], k) => {
        index[i * 4 + k] = this.order.indexOf(name);
        weight[i * 4 + k] = w;
      });
    }
    flat.setAttribute("skinIndex", new Uint16BufferAttribute(index, 4));
    flat.setAttribute("skinWeight", new BufferAttribute(weight, 4));
    const at = this.rest.get(bone) as Vector3;
    flat.translate(at.x, at.y, at.z);
    this.parts.push(flat);
    return this;
  }

  build(ink: FigureInk, cel: CelKind): Rig {
    const joined = join(this.parts, [...ATTRIBUTES, ["skinIndex", 4], ["skinWeight", 4]]);
    const index = joined.getAttribute("skinIndex");
    joined.setAttribute("skinIndex", new Uint16BufferAttribute(Uint16Array.from(index.array), 4));
    joined.setAttribute("hull", outlined(joined));
    const materials = figureMaterials(ink, cel);
    const bones = this.order.map((name) => this.bones.get(name) as Bone);
    const root = new Group();
    root.add(bones[0] as Bone);
    root.updateMatrixWorld(true);
    const skeleton = new Skeleton(bones);
    const body = new SkinnedMesh(joined, materials.body);
    const line = new SkinnedMesh(joined, materials.line);
    body.castShadow = true;
    for (const mesh of [body, line]) {
      mesh.bind(skeleton, root.matrixWorld);
      mesh.frustumCulled = false;
      root.add(mesh);
    }
    addEdge(line, materials.rim, materials.edges);
    return {
      root,
      bones: this.bones,
      materials,
      dispose() {
        skeleton.dispose();
        materials.body.dispose();
        materials.held.dispose();
        materials.line.dispose();
        materials.rim.dispose();
        root.traverse((o: Object3D) => {
          if (o instanceof Mesh) (o.geometry as BufferGeometry).dispose();
        });
      },
    };
  }
}
