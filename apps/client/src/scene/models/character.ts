/**
 * A character made in VRoid Studio, standing in for the one built in code. The
 * file (`public/characters/<model>.glb`, packed by `tools/pack-character.py`)
 * brings the mesh, its textures and its swinging hair and cloth; the game
 * brings the movement and the light. The figure's poses turn a plain set of
 * bones, the same as for any person, whose joints sit where the model has
 * its own; `sync` hands their turns on to the model.
 */
import {
  BackSide,
  Box3,
  Bone,
  BufferAttribute,
  BufferGeometry,
  Color,
  CustomBlending,
  DoubleSide,
  EqualStencilFunc,
  FrontSide,
  Group,
  IncrementStencilOp,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshToonMaterial,
  Quaternion,
  ReplaceStencilOp,
  Skeleton,
  SkinnedMesh,
  SrcColorFactor,
  Texture,
  Vector2,
  Vector3,
  Vector4,
  ZeroFactor,
  ZeroStencilOp,
  type Material,
  type MeshStandardMaterial,
  Object3D,
} from "three";
import type { GLTF, GLTFLoaderPlugin, GLTFParser } from "three/addons/loaders/GLTFLoader.js";
import type { VRM, VRMHumanBoneName, VRMSpringBoneManager } from "@pixiv/three-vrm";
import { wear, type Share, type SharedJoin, type Wardrobe } from "./alike.ts";
import { CEL, hairShadow, laidOn, seenThrough, type CelKind } from "../cel.ts";
import { addEdge, edgePaint, type FigureInk, type FigureMaterials, type Rig } from "../rig.ts";
import {
  dye,
  HALF,
  KIT_FILE,
  creatureParts,
  clothesFile,
  clothesUrl,
  kitParts,
  MOODS,
  OPEN,
  moodParts,
  type Shape,
  partNames,
  pickParts,
  RELIEF,
  SHUT,
  type CreatureLook,
  type KitLook,
  type Mood,
} from "./kit.ts";
import {
  bonesApart,
  joinParts,
  shareSkeleton,
  stillness,
  thrift,
  thrifty,
  unculled,
  halve,
  putDown,
} from "./joined.ts";
import { fitsOn } from "./bodies.ts";
import { rebuild } from "./builds.ts";
import { assembled, hang, heroFiles, heroUrl, wearing, type Piece } from "./heroes.ts";
import { speech } from "./speech.ts";
import { seeing, wandering, type Eye, type Sight } from "./gaze.ts";
import { laps, sleeves, trains } from "./lap.ts";
import { wardrobeOf } from "./wardrobe.ts";
import { fetchFile, hurry } from "../../files.ts";
import { unsqueeze } from "./squeezed.ts";

/** As tall as the people built in code, in scene units. */
const TALL = 2;
/** The top of the head is about this much higher than its joint. */
const CROWN = 1.16;
/** Drawn a little larger than life: from the game's camera, faces are small. */
const HEAD = 1.2;
/** For characters drawn on their own, whose heads are nearly in life's proportion. */
const OWN_HEAD = 1.08;
/** From the wrist to the middle of the closed hand. */
const GRIP = 0.075;

/** The figure's bones and the model's: which is which. */
const BONES = [
  ["chest", "chest", "hips"],
  ["head", "head", "chest"],
  ["armR", "rightUpperArm", "chest"],
  ["foreR", "rightLowerArm", "armR"],
  ["handR", "rightHand", "foreR"],
  ["armL", "leftUpperArm", "chest"],
  ["foreL", "leftLowerArm", "armL"],
  ["handL", "leftHand", "foreL"],
  ["thighR", "rightUpperLeg", "hips"],
  ["shinR", "rightLowerLeg", "thighR"],
  ["footR", "rightFoot", "shinR"],
  ["thighL", "leftUpperLeg", "hips"],
  ["shinL", "leftLowerLeg", "thighL"],
  ["footL", "leftFoot", "shinL"],
] as const satisfies ReadonlyArray<readonly [string, VRMHumanBoneName, string]>;

/** The bones a model must have. */
export const MODEL_BONES: readonly string[] = ["hips", ...BONES.map(([, own]) => own)];

const FINGERS = ["Index", "Middle", "Ring", "Little"] as const;
const JOINTS = ["Proximal", "Intermediate", "Distal"] as const;

/** The model stands with its arms out; the figure's hang. This lowers them. */
const Z = new Vector3(0, 0, 1);
const LOWER = {
  R: new Quaternion().setFromAxisAngle(Z, Math.PI / 2),
  L: new Quaternion().setFromAxisAngle(Z, -Math.PI / 2),
};
const RAISE = { R: LOWER.R.clone().invert(), L: LOWER.L.clone().invert() };

export const characterUrl = (model: string): string => `./characters/${model}.glb`;

/** Where a character comes from: a file of its own, or parts of the shared one. */
export type CharacterSource = string | KitLook | CreatureLook;

const isCreature = (source: CharacterSource): source is CreatureLook =>
  typeof source !== "string" && "file" in source;

/** The heads for close-ups, a file each, of those who have one. */
export const closeupUrl = (who: string): string => `./closeups/${who}.glb`;

const files = new Map<string, Promise<ArrayBuffer>>();

/** The files of a character. */
export function filesOf(source: CharacterSource): string[] {
  const urls: string[] = [];
  if (typeof source === "string") urls.push(characterUrl(source));
  else if (isCreature(source)) urls.push(characterUrl(source.file));
  else {
    urls.push(characterUrl(source.who ?? KIT_FILE), ...(heroFiles(source) ?? []).map(heroUrl));
    const clothes = clothesFile(source);
    if (clothes) urls.push(clothesUrl(clothes));
    if (source.close && source.who) urls.push(closeupUrl(source.who));
  }
  return urls;
}

/** A character that was begun while nobody waited for it is needed now. */
export const hurryCharacter = (source: CharacterSource): void => filesOf(source).forEach(hurry);

function download(model: string, url = characterUrl(model)): Promise<ArrayBuffer> {
  let file = files.get(url);
  if (!file) {
    file = fetchFile(url).then(unsqueeze);
    files.set(url, file);
    // A failed download may be tried again by the next figure.
    file.catch(() => files.delete(url));
  } else hurry(url);
  return file;
}

/** Decodes the textures from memory: no blob address, which a strict host page would refuse. */
const texturesFromMemory =
  (pictures: ImageBitmap[], blank = false) =>
  (parser: GLTFParser): GLTFLoaderPlugin => ({
    name: "textures-from-memory",
    async loadTexture(index) {
      if (blank) return new Texture();
      const { source } = parser.json.textures[index];
      const { bufferView, mimeType } = parser.json.images[source];
      const bytes = (await parser.getDependency("bufferView", bufferView)) as ArrayBuffer;
      const picture = await createImageBitmap(new Blob([bytes], { type: mimeType }), {
        premultiplyAlpha: "none",
        colorSpaceConversion: "none",
      });
      pictures.push(picture);
      const texture = new Texture(picture);
      texture.flipY = false;
      texture.anisotropy = 4;
      texture.needsUpdate = true;
      return texture;
    },
  });

/** What a file holds: a person's body, or a beast's, which has only its own bones. */
interface Loaded {
  scene: Object3D;
  vrm: VRM | null;
  springs: VRMSpringBoneManager | null;
  /** Every picture that was unpacked for it. They take megabytes each until they are closed. */
  pictures: ImageBitmap[];
  /** Its clothes could not be fetched: it has others on. */
  lacking: boolean;
}

/** The surfaces' short lists of triangles, which the loader leaves aside. */
async function shortLists({ scene, parser }: GLTF): Promise<void> {
  const short: Array<Promise<void>> = [];
  scene.traverse((o) => {
    if (!(o instanceof SkinnedMesh)) return;
    const { userData } = o.geometry as BufferGeometry;
    if (typeof userData.far !== "number") return;
    short.push(
      parser.getDependency("accessor", userData.far).then((far) => void (userData.far = far)),
    );
  });
  await Promise.all(short);
}

/** The head for close-ups, or null: then the everyday one stays. The lowest quality takes its faces only, not its hair. */
async function nearHead(who: string): Promise<{ file: ArrayBuffer; names: string[] } | null> {
  try {
    const file = await download(who, closeupUrl(who));
    const names = partNames(file).filter((n) => !(thrift.figures && n.startsWith("hair:")));
    return { file: pickParts(file, names, []), names };
  } catch {
    return null;
  }
}

/** Lets the page draw a frame, if one is due. */
const breath = (): Promise<void> => new Promise((go) => setTimeout(go));

/** `blank`: without its pictures, for somebody who gets them from another. */
async function load(source: CharacterSource, blank = false): Promise<Loaded> {
  const asked = typeof source !== "string" && !isCreature(source) ? source : null;
  // The body is on its way meanwhile.
  if (asked) for (const url of filesOf(asked)) download(url, url).catch(() => {});
  const clothes = asked && (await wardrobeOf(asked, (name) => download(name, clothesUrl(name))));
  const kit = clothes && clothes.look;
  const near = kit?.close && kit.who ? await nearHead(kit.who) : null;
  const hero = kit && heroFiles(kit);
  const [{ GLTFLoader }, { VRMLoaderPlugin }, file, ...pieces] = await Promise.all([
    import("three/addons/loaders/GLTFLoader.js"),
    import("@pixiv/three-vrm"),
    typeof source === "string"
      ? download(source)
      : isCreature(source)
        ? download(source.file).then((kit) => pickParts(kit, creatureParts(source, partNames(kit))))
        : download(source.who ?? KIT_FILE).then((body) => {
            const names = partNames(body);
            const moods = moodParts(source).filter((name) => names.includes(name));
            const all = [...kitParts(kit!), ...moods];
            // What the near head brings itself is left out, but not the bones and the chains of its hair.
            const other = all.filter((name) => !near?.names.includes(name));
            return pickParts(body, other, all);
          }),
    ...(hero ?? []).map((name) => download(name, heroUrl(name))),
  ]);
  const pictures: ImageBitmap[] = [];
  const loader = new GLTFLoader();
  loader.register(texturesFromMemory(pictures, blank));
  loader.register((parser) => new VRMLoaderPlugin(parser));
  // Each figure has a body of its own: the file is read anew, not downloaded anew.
  const gltf = await loader.parseAsync(file, "");
  await shortLists(gltf);
  if (near) {
    const plain = new GLTFLoader();
    plain.register(texturesFromMemory(pictures));
    const head = await plain.parseAsync(near.file, "");
    await shortLists(head);
    hang(head.scene, gltf.scene);
  }
  const springs = (gltf.userData.vrmSpringBoneManager as VRMSpringBoneManager | undefined) ?? null;
  if (hero || clothes?.file) {
    const piece = async (file: ArrayBuffer): Promise<Piece> => {
      const own = new GLTFLoader();
      own.register(texturesFromMemory(pictures));
      own.register((parser) => new VRMLoaderPlugin(parser));
      const part = await own.parseAsync(file, "");
      await shortLists(part);
      return { scene: part.scene, springs: part.userData.vrmSpringBoneManager ?? null };
    };
    const [head, eyes, hair] = await Promise.all(pieces.map(piece));
    if (hero) assembled([head!, eyes!, hair!], gltf.scene, springs);
    // Clothes come last: a cape moves long hair back, so that it lies on it.
    if (clothes?.file) wearing(await piece(clothes.file), gltf.scene, springs);
  }
  return {
    scene: gltf.scene,
    vrm: (gltf.userData.vrm as VRM | undefined) ?? null,
    springs,
    pictures,
    lacking: clothes?.lacking ?? false,
  };
}

/** How long eyes stay closed when they blink, and how long they are half closed before and after, in seconds. */
const BLINK = 0.12;
const HALFWAY = 0.045;
/** From the first drawing of a blink to its last. */
const WINK = BLINK + HALFWAY;

/** What the lids do `left` seconds before a blink is over. */
function lidAt(left: number, halves: boolean): "shut" | "half" | null {
  if (!halves) return left < BLINK ? "shut" : null;
  if (left >= BLINK + HALFWAY) return null;
  return left < HALFWAY || left >= BLINK ? "half" : "shut";
}

/** Painted parts of the face: no outline, laid over the skin. */
const isPaint = (m: MeshStandardMaterial): boolean => m.transparent;
/** Eyes and mouth are set into the face: an outline there would smudge them. */
const isFace = (m: MeshStandardMaterial): boolean =>
  /Face|Eye/.test(m.name) || m.userData.face === true;

/** Which settings of the cel shader a material takes. */
function kindOf(m: MeshStandardMaterial): CelKind {
  if (m.userData.kind) return m.userData.kind as CelKind;
  if (m.name.startsWith("outfit:")) return "gear";
  if (m.name.startsWith("hair:")) return "locks";
  if (isFace(m)) return "face";
  if (/hair/i.test(m.name)) return "hair";
  return /skin|body/i.test(m.name) ? "skin" : "cloth";
}

/**
 * Lets paint show only from the side: from the front it is not there, and it comes in as the head turns. The skin it lays over the
 * far half of a closed mouth follows the turn from the corner inwards, for that corner would come out again behind the lips. The
 * shade beside the nose is on one side of it: seen from there it goes first, or it is a smudge.
 */
function besides(mesh: SkinnedMesh, paint: MeshToonMaterial): void {
  const [eye, head, ahead, axis] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  const bone = mesh.skeleton.bones.find((b) => b.name === "head");
  if (!bone) return;
  const { map } = paint;
  const uv = mesh.geometry.getAttribute("uv");
  const across = Array.from({ length: uv.count }, (_, i) => uv.getX(i));
  const middle = Math.min(...across) + Math.max(...across);
  const box = new Box3().setFromBufferAttribute(
    mesh.geometry.getAttribute("position") as BufferAttribute,
  );
  /** How much of the near marks shows, which side is near, how far out the far half still shows, and up to where the mouth is. */
  const uSide = { value: new Vector4(0, 1, 1, MathUtils.lerp(box.min.y, box.max.y, 0.31)) };
  /** How far the shade beside the nose is gone, and between which heights that begins. */
  const uNose = {
    value: new Vector3(
      0,
      MathUtils.lerp(box.min.y, box.max.y, 0.51),
      MathUtils.lerp(box.min.y, box.max.y, 0.55),
    ),
  };
  const patched = paint.onBeforeCompile.bind(paint);
  const key = paint.customProgramCacheKey();
  paint.customProgramCacheKey = () => `${key}-side`;
  paint.onBeforeCompile = (shader, renderer) => {
    patched(shader, renderer);
    shader.uniforms.uSide = uSide;
    shader.uniforms.uNose = uNose;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform vec4 uSide; varying vec2 vSide;")
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvSide = vec2(position.x * uSide.y, position.y);",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform vec4 uSide; uniform vec3 uNose; varying vec2 vSide;",
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
        diffuseColor.a *= vSide.x < -0.0005 && vSide.y < uSide.w
          ? smoothstep(uSide.z - 0.001, uSide.z + 0.001, -vSide.x)
          : max(uSide.x, uNose.x * smoothstep(uNose.y, uNose.z, vSide.y));`,
      );
  };
  mesh.onBeforeRender = (_renderer, _scene, camera) => {
    head.setFromMatrixPosition(bone.matrixWorld);
    ahead.setFromMatrixColumn(bone.matrixWorld, 2).normalize();
    // Its height does not count: from above the face is still a front.
    eye.setFromMatrixPosition(camera.matrixWorld).sub(head);
    axis.setFromMatrixColumn(bone.matrixWorld, 1).normalize();
    const turned = -eye.addScaledVector(axis, -eye.dot(axis)).normalize().dot(ahead);
    // It is painted for one side, and mirrored for the other.
    const other = eye.dot(axis.setFromMatrixColumn(bone.matrixWorld, 0)) < 0;
    map?.repeat.setX(other ? -1 : 1);
    map?.offset.setX(other ? middle : 0);
    const far = MathUtils.lerp(0.016, -0.002, MathUtils.smoothstep(turned, ...FAR_CORNER));
    uNose.value.x = other ? 0 : MathUtils.smoothstep(turned, ...NOSE_SHADE);
    uSide.value.set(MathUtils.smoothstep(turned, ...FROM_SIDE), other ? -1 : 1, far, uSide.value.w);
  };
}
/** The marks for the side begin to show when the head has turned this far (the cosine, negative), and are whole from the second on. */
const FROM_SIDE = [-0.8, -0.64] as const;
/** The same for the far corner of the mouth, which goes first. */
const FAR_CORNER = [-0.97, -0.74] as const;
/** And for the shade beside the nose. */
const NOSE_SHADE = [-0.96, -0.87] as const;

/** The game's light, fog and outline on the model's own textures. */
function dress(
  scene: Object3D,
  ink: FigureInk,
  shared: FigureMaterials,
  look: KitLook | CreatureLook | null,
  /** What another who looks the same left. */
  from: Wardrobe | null,
): { made: Material[]; wardrobe: Wardrobe } {
  const made: Material[] = [];
  const { fade, flat } = shared;
  const meshes: SkinnedMesh[] = [];
  scene.traverse((o) => {
    if (o instanceof SkinnedMesh) meshes.push(o);
  });
  shareSkeleton(scene);
  const all = [...meshes];
  const paints = all.map((mesh) => mesh.material as MeshStandardMaterial);
  from?.surfaces.forEach((own, i) => {
    all[i]!.geometry = own.geometry;
    Object.assign(paints[i]!, { map: own.map, aoMap: own.aoMap, emissiveMap: null });
  });
  let join: SharedJoin | null = null;
  /** Draws the outline of a surface, and the edge round it when it is struck. */
  function contour(
    mesh: SkinnedMesh,
    geometry: BufferGeometry,
    map: Texture | null,
    cel: CelKind,
  ): void {
    const inked = geometry.hasAttribute("ink");
    const line = ink.fog.patch(
      new MeshBasicMaterial({
        map,
        color: inked ? 0xffffff : new Color(...CEL[cel].line),
        side: BackSide,
        alphaTest: 0.5,
      }),
      { fade, outline: true, cel, inked },
    );
    made.push(line);
    const { _hull: own, normal } = geometry.attributes;
    geometry.setAttribute("hull", (own ?? normal) as BufferAttribute);
    const hull = new SkinnedMesh(geometry, line);
    unculled(hull);
    hull.bind(mesh.skeleton, mesh.bindMatrix);
    (mesh.parent as Object3D).add(hull);
    const rim = edgePaint(ink, line, shared, cel, inked);
    made.push(rim);
    addEdge(hull, rim, shared.edges);
  }

  // What is solid about somebody from the kit is drawn as one: a surface for each way of shading, one outline.
  const lined = new Set<SkinnedMesh>();
  // An iris on its own is not drawn: the faces lay it between their lids.
  const loose = meshes.findIndex((m) => (m.material as Material).name.startsWith("iris:"));
  let sight: Sight | null = null;
  if (look && loose >= 0) {
    const [mesh] = meshes.splice(loose, 1) as [SkinnedMesh];
    const paint = mesh.material as MeshStandardMaterial;
    dye(paint, look);
    sight = { iris: paint.map as Texture, at: { value: new Vector2() } };
    mesh.removeFromParent();
    mesh.geometry.dispose();
    paint.dispose();
  }
  let last: (() => void) | null = null;
  let relief: Texture | null = null;
  if (look) {
    const parts = meshes.flatMap((mesh) => {
      const from = mesh.material as MeshStandardMaterial;
      if (isPaint(from) || from.name.startsWith("face:")) return [];
      dye(from, look);
      return [{ mesh, kind: kindOf(from) }];
    });
    const joined = from
      ? from.joined && {
          ...from.joined,
          surfaces: from.joined.lenders.map((i) => ({
            lender: all[i]!,
            geometry: from.surfaces[i]!.geometry,
          })),
        }
      : joinParts(parts);
    if (joined) {
      relief = joined.relief;
      const { map, outline } = joined;
      join = { map, relief, outline, lenders: joined.surfaces.map((s) => all.indexOf(s.lender)) };
      for (const { lender: mesh, geometry } of joined.surfaces) {
        mesh.geometry = geometry;
        (mesh.material as MeshStandardMaterial).map = joined.map;
        lined.add(mesh);
      }
      for (const { mesh } of parts) {
        if (lined.has(mesh)) continue;
        mesh.removeFromParent();
        // The model's own lists still hold the part, but its shape is in the joined one now.
        mesh.geometry = new BufferGeometry();
        (mesh.material as Material).dispose();
        meshes.splice(meshes.indexOf(mesh), 1);
      }
      const { mesh, kind } = parts[0]!;
      last = () => contour(mesh, joined.outline, joined.map, kind);
    }
  }
  for (const mesh of meshes) {
    const from = mesh.material as MeshStandardMaterial;
    const paint = isPaint(from);
    const cut = paint ? 0.02 : 0.5;
    const cel = kindOf(from);
    if (look) dye(from, look);
    const body = ink.fog.patch(
      new MeshToonMaterial({
        map: from.map,
        side: from.side === DoubleSide ? DoubleSide : FrontSide,
        alphaTest: cut,
        transparent: paint,
        depthWrite: !paint,
        // Eyes and brows are flat: drawn twice, their shader would be looked up again each time.
        forceSinglePass: true,
      }),
      { fade, flat, cel },
    );
    if (relief && (cel === "gear" || cel === "monster")) {
      body.bumpScale = RELIEF;
      body.userData.relief = relief;
    }
    mesh.material = body;
    mesh.castShadow = !paint;
    unculled(mesh);
    made.push(body);
    from.dispose();
    // The stencil marks where the face shows; hair in front of it wipes the mark.
    const hair = cel === "hair" || cel === "locks";
    // So does cloth, or the hair would cast its shadow on a collar before the chin.
    body.stencilWrite = !paint || cel === "face";
    body.stencilRef = 1;
    body.stencilZPass = cel === "face" ? ReplaceStencilOp : ZeroStencilOp;
    if (hair) {
      const shade = new MeshBasicMaterial({
        map: body.map,
        color: new Color(...CEL.face.shade),
        alphaTest: cut,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        blending: CustomBlending,
        blendSrc: ZeroFactor,
        blendDst: SrcColorFactor,
        stencilWrite: true,
        stencilRef: 1,
        stencilFunc: EqualStencilFunc,
        // Once a pixel, however many locks lie over it.
        stencilZPass: IncrementStencilOp,
      });
      hairShadow(shade);
      made.push(shade);
      const cast = new SkinnedMesh(mesh.geometry, shade);
      unculled(cast);
      cast.renderOrder = 1;
      cast.bind(mesh.skeleton, mesh.bindMatrix);
      (mesh.parent as Object3D).add(cast);
    }
    if (from.name.startsWith("talk:")) {
      // Over the face, and under what is painted for the side.
      mesh.renderOrder = 0.4;
      laidOn(body);
      continue;
    }
    if (from.name.startsWith("side:")) {
      mesh.renderOrder = 0.5;
      besides(mesh, body);
      laidOn(body);
      continue;
    }
    if (paint && cel === "face" && look) laidOn(body);
    const eyes = from.userData.eyes as Eye[] | undefined;
    if (sight && eyes && from.aoMap) {
      seeing(body, eyes, from.aoMap, sight);
      body.userData.sight = sight;
      body.userData.lids = from.aoMap;
    }
    if (paint && cel === "face") {
      const faint = new MeshBasicMaterial({
        map: body.map,
        transparent: true,
        opacity: 0.6,
        depthWrite: false,
        stencilWrite: true,
        stencilRef: 0,
        stencilFunc: EqualStencilFunc,
      });
      seenThrough(faint);
      if (sight && eyes && from.aoMap) seeing(faint, eyes, from.aoMap, sight);
      made.push(faint);
      const over = new SkinnedMesh(mesh.geometry, faint);
      unculled(over);
      over.renderOrder = 2;
      over.bind(mesh.skeleton, mesh.bindMatrix);
      mesh.add(over);
    }
    // A head from the kit has its eyes on a skin of their own: its contour can be drawn.
    if (paint || (isFace(from) && !look)) continue;
    if (!lined.has(mesh)) contour(mesh, mesh.geometry, body.map, cel);
  }
  last?.();
  const surfaces = all.map(({ geometry }, i) => {
    const { map, aoMap } = paints[i]!;
    return { geometry, map, aoMap };
  });
  return { made, wardrobe: { surfaces, joined: join } };
}

/**
 * Loads a character. It takes over the materials of the figure it replaces,
 * which its weapons are painted with and which carry its colour and fading.
 */
export async function loadCharacter(
  source: CharacterSource,
  ink: FigureInk,
  materials: FigureMaterials,
): Promise<Rig> {
  const share = isCreature(source) && ink.looks ? wear(ink.looks, JSON.stringify(source)) : null;
  try {
    return await loadOne(source, ink, materials, share);
  } catch (error) {
    share?.settle(null);
    share?.leave();
    throw error;
  }
}

async function loadOne(
  source: CharacterSource,
  ink: FigureInk,
  materials: FigureMaterials,
  shared: Share | null,
): Promise<Rig> {
  const from = shared && (await shared.ready);
  // The first came to nothing: this one has all of its own.
  const share = shared?.first || from ? shared : null;
  const { scene, vrm, springs, pictures: unpacked, lacking } = await load(source, from !== null);
  const build = typeof source !== "string" && !isCreature(source) && (source.shape ?? source.build);
  if (build) {
    rebuild(scene, build, springs);
    springs?.setInitState();
  }
  const model = vrm?.meta.metaVersion === "1" ? vrm.meta.name : "";
  /** The painted faces: the everyday one, the one with closed eyes, and one for each mood it knows. */
  const sides: Array<{ mesh: Object3D; shows: string }> = [];
  /** The mouths it has for speaking, over whichever face it shows. */
  const mouths: Array<{ mesh: Object3D; shows: string; opens: number }> = [];
  const lids: Array<{
    mesh: Object3D;
    shows: Mood | "shut" | "half" | null;
    /** How far the skin goes back between its lips, in metres. */
    opens: number;
  }> = [];
  /** Only somebody whose mouth opens has this bone (`JAW` in tools/kit/body.py). */
  const mouth = scene.getObjectByName("mouth");
  const closed = mouth?.position.z ?? 0;
  if (typeof source !== "string")
    scene.traverse((o) => {
      if (!(o instanceof SkinnedMesh)) return;
      const { name, userData } = o.material as Material;
      const [kind, , mood = ""] = name.split(":");
      if (kind === "side") sides.push({ mesh: o, shows: mood && `:${mood}` });
      if (kind === "talk") {
        mouths.push({ mesh: o, shows: mood, opens: (userData.opens as number) ?? 0 });
        o.visible = false;
      }
      if (kind !== "face") return;
      const shows = name.endsWith(SHUT)
        ? "shut"
        : name.endsWith(HALF)
          ? "half"
          : MOODS.find((m) => name.endsWith(`:${m}`));
      lids.push({ mesh: o, shows: shows ?? null, opens: (userData.opens as number) ?? 0 });
    });
  if (typeof source !== "string" && !from) {
    // One picture at a time, so that whoever is already on stage goes on moving meanwhile. `dress` finds them done.
    const pictures = new Set<MeshStandardMaterial>();
    scene.traverse((o) => {
      if (o instanceof SkinnedMesh) pictures.add(o.material as MeshStandardMaterial);
    });
    for (const picture of pictures) {
      if (!picture.userData.dyes) continue;
      await breath();
      dye(picture, source);
    }
    await breath();
  }
  const look = typeof source === "string" ? null : source;
  const { made: skins, wardrobe } = dress(scene, ink, materials, look, from);
  if (typeof source !== "string" && "passing" in source && source.passing)
    for (const texture of new Set(picturesOf(skins))) halve(texture);
  // Most pictures were dyed and joined to others, and are of no more use. The browser would let them lie for minutes:
  // a town full of people filled the memory with them.
  const worn = new Set(picturesOf(skins).map((texture) => texture.image as unknown));
  for (const picture of unpacked) if (!worn.has(picture)) picture.close();
  if (ink.brief && !from) putDownOnceSent(picturesOf(skins));
  share?.settle(wardrobe);
  const dispose = (root: Object3D): void =>
    clear(root, skins, materials, share && !share.leave() ? wardrobe : null);
  const drawn: SkinnedMesh[] = [];
  scene.traverse((o) => {
    if (o instanceof SkinnedMesh) drawn.push(o);
  });
  const carved = skins.filter((m): m is MeshToonMaterial => !!m.userData.relief);
  const listed = thrifty(drawn);
  const fitted = (): void => {
    listed();
    // Fine relief is for the qualities that draw figures whole.
    for (const m of carved) {
      const wanted = thrift.figures ? null : (m.userData.relief as Texture);
      if (m.bumpMap === wanted) continue;
      m.bumpMap = wanted;
      m.needsUpdate = true;
    }
  };
  const still = stillness(drawn);
  const halves = lids.some((l) => l.shows === "half");
  /** One of its faces at a time: closed eyes, or what it feels where it can show that. `left`: seconds until a blink is over. */
  function show(shut: boolean, left: number, mood: Mood | null, says: Shape | null = null): void {
    const known = mood && lids.some((l) => l.shows === mood) ? mood : null;
    const shown = shut ? "shut" : (known ?? lidAt(left, halves));
    for (const lid of lids) lid.mesh.visible = lid.shows === shown;
    // Which mouth it has from the side: a face without one of its own has the everyday one, or an open one.
    const opens = lids.find((l) => l.shows === shown)?.opens ?? 0;
    const side = sides.find((s) => s.shows === `:${shown}`)?.shows ?? (opens ? OPEN : "");
    for (const s of sides) s.mesh.visible = s.shows === side;
    const said = mouths.find((m) => m.shows === says);
    for (const m of mouths) m.mesh.visible = m === said;
    if (mouth) mouth.position.z = closed - (said?.opens ?? opens);
  }
  /** Eyes without lids never blink. */
  const lidless = lids.some((l) => l.mesh.name.includes("lidless"));
  if (!vrm) return beast(scene, springs, dispose, materials, lidless, show, fitted, still);
  const { humanoid } = vrm;

  // --- the figure's bones, where the model's joints are -----------------------------
  vrm.scene.updateMatrixWorld(true);
  const joint = (name: VRMHumanBoneName): Vector3 => {
    const node = humanoid.getRawBoneNode(name);
    if (!node) throw new Error(`the character "${model}" has no ${name}`);
    return node.getWorldPosition(new Vector3());
  };
  // Creatures are made as large as they are; people all as tall as each other.
  const creature = isCreature(source);
  const scale = creature ? 1 : TALL / (joint("head").y * CROWN);
  const bones = new Map<string, Bone>();
  const add = (name: string, parent: string | null, x: number, y: number, z: number): Bone => {
    const bone = new Bone();
    bone.name = name;
    bone.position.set(x, y, z);
    bones.set(name, bone);
    if (parent) bones.get(parent)?.add(bone);
    return bone;
  };
  humanoid
    .getRawBoneNode("head")
    ?.scale.setScalar(
      (creature ? 1 : typeof source !== "string" && (source.who || source.eyes) ? OWN_HEAD : HEAD) *
        (typeof source !== "string" && "head" in source ? (source.head ?? 1) : 1),
    );
  const hipsAt = joint("hips");
  const rest = hipsAt.y * scale;
  const hips = add("hips", null, 0, rest, 0);
  const places = new Map<string, Vector3>([["hips", hipsAt]]);
  for (const [name, own, parent] of BONES) {
    const at = joint(own);
    places.set(name, at);
    const gap = at
      .clone()
      .sub(places.get(parent) as Vector3)
      .multiplyScalar(scale);
    // Down the arm, the way it hangs.
    if (/^(fore|hand)/.test(name)) gap.applyQuaternion(name.endsWith("R") ? LOWER.R : LOWER.L);
    add(name, parent, gap.x, gap.y, gap.z);
  }
  // Things stowed: on the back, at the belt, clear of a coat.
  // Somebody whose back is flat says with a bone how close they lie.
  const close = vrm.scene.getObjectByName("flatback")?.getWorldPosition(new Vector3()).z;
  const fits =
    typeof source !== "string" && !isCreature(source) && source.shape ? fitsOn(source.shape) : null;
  const further = fits ? 0.2 + fits([0, 0.35, -0.2])[2] : 0;
  add(
    "back",
    "chest",
    0,
    0.1,
    close ?? further + (vrm.scene.getObjectByName("cloaked") ? -0.25 : -0.2),
  );
  // A strap for a bow or a staff has loops for it: where its grip lies in them, and a place further down its line.
  const chestAt = places.get("chest");
  for (const name of ["bow", "bowfoot"]) {
    const loop = vrm.scene.getObjectByName(name)?.getWorldPosition(new Vector3());
    if (!loop || !chestAt) continue;
    loop.sub(chestAt).multiplyScalar(scale);
    add(name, "chest", loop.x, loop.y, loop.z);
  }
  // Somebody stout says where, with a bone of that name.
  const side = vrm.scene.getObjectByName("belt")?.getWorldPosition(new Vector3());
  if (side) side.sub(hipsAt).multiplyScalar(scale);
  const hangs = side ?? (fits ? new Vector3(...fits([0.26, -0.02, 0.02])) : null);
  add("belt", "hips", hangs?.x ?? 0.26, hangs?.y ?? -0.02, hangs?.z ?? 0.02);
  // A ring on the belt for a crystal orb, where somebody has one.
  const ring = vrm.scene.getObjectByName("orb")?.getWorldPosition(new Vector3());
  if (ring) {
    ring.sub(hipsAt).multiplyScalar(scale);
    add("orb", "hips", ring.x, ring.y, ring.z);
  }

  // The model hangs on the figure's hips, and so leans and falls with them.
  const holder = new Group();
  holder.scale.setScalar(scale);
  holder.position.copy(hipsAt).multiplyScalar(-scale);
  holder.add(vrm.scene);
  hips.add(holder);
  // Only the turns of these are read, never where they are.
  humanoid.normalizedHumanBonesRoot.updateMatrixWorld = () => {};
  const apart = bonesApart(holder);
  const root = new Group();
  root.add(hips);

  const fingers = (["right", "left"] as const).flatMap((side) =>
    FINGERS.flatMap((finger) =>
      JOINTS.flatMap((j) => {
        const node = humanoid.getNormalizedBoneNode(`${side}${finger}${j}`);
        const closed = (side === "right" ? 1 : -1) * (j === "Distal" ? 0.6 : 1.1);
        // No two fingers bend alike: the hand opens from the first to the last.
        const lag = 1 - FINGERS.indexOf(finger) * 0.09;
        return node ? [{ node, closed, side, lag }] : [];
      }),
    ),
  );
  // The library turns every bone of the hand each frame, whether it moved or not.
  const turned = new Set<VRMHumanBoneName>(BONES.map(([, own]) => own));
  const turns = Object.keys(humanoid.humanBones).flatMap((key) => {
    const name = key as VRMHumanBoneName;
    const from = humanoid.getNormalizedBoneNode(name);
    const to = humanoid.getRawBoneNode(name);
    if (!from || !to || name === "hips") return [];
    const over = to.parent!.getWorldQuaternion(new Quaternion());
    const before = over.clone().invert();
    return [{ from, to, before, after: over.multiply(to.quaternion), each: turned.has(name) }];
  });
  let handsMoved = true;
  const stretched = { right: -1, left: -1 };
  /** The hands are closed around what they hold, or stretched with a slight curl. */
  function open(right: number, left: number): void {
    const wanted = { right, left };
    for (const hand of ["right", "left"] as const) {
      const k = wanted[hand];
      if (Math.abs(k - stretched[hand]) < 0.01) continue;
      stretched[hand] = k;
      handsMoved = true;
      for (const { node, closed, side, lag } of fingers)
        if (side === hand) node.rotation.z = closed * (1 - 0.88 * k * lag);
    }
  }
  open(0, 0);

  // --- each frame ----------------------------------------------------------------------
  const links = BONES.map(([name, own]) => ({
    from: bones.get(name) as Bone,
    to: humanoid.getNormalizedBoneNode(own) as Object3D,
    arm: /^(arm|fore|hand)/.test(name) ? ((name.endsWith("R") ? "R" : "L") as "R" | "L") : null,
    upper: name.startsWith("arm"),
  }));
  // Plates over a shoulder go only part of the way with the arm, a stiff skirt with the thighs
  // (`follower`, `cloth_over` and `hinges` in tools/kit/outfits.py).
  /** `way`: which way about the x axis a thigh pushes that half of a skirt. */
  const plates: Array<{
    plate: Object3D;
    limb: Object3D;
    hangs: Quaternion;
    share: number;
    way: number;
    height: number;
    /** What brings the arm from its rest to hanging down, for cloth made as it lies over a hanging arm. */
    over: Quaternion | null;
    /** Cloth behind the arm: it gives way to an elbow that goes back, and to nothing else. */
    behind: boolean;
    /** How far a skirt stands off the legs (radians): so far it sinks when somebody lies down. */
    flares: number;
  }> = [];
  vrm.scene.traverse((plate) => {
    const [, side, skirt, share] =
      /^(left|right)(Front|Back|Over|Behind)?Follow(\d+)$/.exec(plate.name) ?? [];
    if (!side) return;
    const behind = skirt === "Behind";
    const over = skirt === "Over" || behind;
    const leg = skirt && !over;
    const limb = humanoid.getRawBoneNode(`${side}Upper${leg ? "Leg" : "Arm"}` as VRMHumanBoneName);
    if (!limb) return;
    const own = side === "left" ? "L" : "R";
    const hangs = leg ? limb.quaternion.clone() : over ? new Quaternion() : LOWER[own];
    plates.push({
      plate,
      limb,
      hangs,
      share: +share! / 100,
      way: skirt === "Front" ? -1 : leg ? 1 : 0,
      height: plate.position.y,
      over: over ? RAISE[own] : null,
      behind,
      flares: leg ? flareOf(drawn, plate, skirt === "Front" ? 1 : -1) : 0,
    });
  });
  // A bow on the back goes with its holder, which gives way to the elbow with the cape under it.
  const holds = vrm.scene.getObjectByName("bowrest")?.parent;
  const keeper = plates.find((p) => p.plate === holds);
  const bow = keeper && bones.get("bow");
  const slung =
    bow &&
    keeper.plate
      .getWorldPosition(new Vector3())
      .sub(places.get("chest") as Vector3)
      .multiplyScalar(scale);
  const hung = bow?.position.clone();
  const lap = laps(vrm.scene, hips, (name) => humanoid.getRawBoneNode(name as VRMHumanBoneName));
  const lifted = new Quaternion();
  const seen = new Vector3();
  const here = new Vector3();
  const train = trains(vrm.scene, hips);
  const poncho = sleeves(vrm.scene);
  /** Only a head for close-ups moves its eyes. */
  const sight = skins.find((m) => m.userData.sight)?.userData.sight as Sight | undefined;
  const wander = sight && wandering(sight.at.value);
  const says = speech();
  const probe = new Vector3();
  let settled = false;
  let blink = 2 + Math.random() * 3;
  const swing = swinging();
  const carry = carried(vrm.springBoneManager, root);
  loosen(
    vrm.springBoneManager,
    typeof source !== "string" && "gait" in source ? source.gait?.trail : 1,
  );

  return {
    root,
    bones,
    materials,
    rest,
    lacking,
    grip: GRIP,
    open,
    keep() {
      still.keep();
      fitted();
    },
    sync(seconds, shut, mood, company) {
      still.wake();
      for (const { from, to, arm, upper } of links) {
        to.quaternion.copy(from.quaternion);
        if (!arm) continue;
        to.quaternion.multiply(LOWER[arm]);
        if (!upper) to.quaternion.premultiply(RAISE[arm]);
      }
      blink -= seconds;
      if (blink < 0) blink = sight && Math.random() < 0.15 ? WINK + 0.1 : 2 + Math.random() * 4;
      // Eyes that go elsewhere mostly blink on the way.
      if (sight && wander?.(seconds, company?.attentive ? NEARLY : 1) && Math.random() < 0.5)
        blink = Math.min(blink, WINK);
      // Where no time passes, in a portrait or a pause, nobody is caught with their eyes shut.
      const awake = lidless || seconds === 0;
      vrm.expressionManager?.setValue("blink", shut || (!awake && blink < BLINK) ? 1 : 0);
      show(shut, awake ? Infinity : blink, mood, says(seconds, company?.speaks ?? false));
      for (const { from, to, before, after, each } of turns)
        if (each || handsMoved)
          to.quaternion.copy(from.quaternion).multiply(after).premultiply(before);
      handsMoved = false;
      // Of a coat or a robe, the half that is on top of somebody lying down sinks onto the legs.
      const up = probe.set(0, 1, 0).applyQuaternion(hips.quaternion).y;
      const face = probe.set(0, 0, 1).applyQuaternion(hips.quaternion).y;
      const lying = (1 - MathUtils.smoothstep(Math.abs(up), 0.2, 0.7)) * face;
      for (const { plate, limb, hangs, share, way, height, over, behind, flares } of plates) {
        const turned = over ? lifted.multiplyQuaternions(limb.quaternion, over) : limb.quaternion;
        if (behind) {
          // How far back the elbow is, on the way round the shoulder.
          const back = Math.max(0, -probe.set(0, -1, 0).applyQuaternion(turned).z);
          plate.quaternion.setFromAxisAngle(ACROSS, share * Math.asin(Math.min(1, back)));
          continue;
        }
        // The half of a skirt that a thigh moves away from hangs down. The other
        // lies on the thigh of somebody who sits, a little over the hip.
        const away = way * turned.x < 0;
        const sat = way && !away ? MathUtils.smoothstep(turned.angleTo(hangs), 0.9, 1.5) : 0;
        plate.quaternion.slerpQuaternions(
          hangs,
          turned,
          away ? share * 0.25 : share + (LAID - share) * sat,
        );
        if (way * lying < 0)
          plate.quaternion.multiply(
            sinks.setFromAxisAngle(ACROSS, -way * flares * Math.abs(lying)),
          );
        plate.position.y = height + 0.02 * sat;
      }
      if (keeper && bow && slung && hung) {
        bow.quaternion.copy(keeper.plate.quaternion);
        bow.position.copy(hung).sub(slung).applyQuaternion(bow.quaternion).add(slung);
      }
      let seated: Parameters<NonNullable<typeof lap>> | null = null;
      if (lap || train || poncho) {
        // Sitting or on a knee, and not lying down.
        root.updateWorldMatrix(true, false);
        const up = probe.set(0, 1, 0).applyQuaternion(hips.quaternion).y;
        const low =
          MathUtils.smoothstep(1 - hips.position.y / rest, 0.18, 0.38) *
          MathUtils.smoothstep(up, 0.6, 0.85);
        const floor = root.getWorldPosition(probe).y;
        seated = [low, floor, scale * root.getWorldScale(probe).y];
        lap?.(...seated);
        poncho?.(hips, floor, seated[2]);
      }
      vrm.expressionManager?.update();
      apart.placed();
      // Set down somewhere else at once: the hair does not fly after it.
      root.getWorldPosition(here);
      carry(here, seconds);
      if (!settled || here.distanceTo(seen) > 2) vrm.springBoneManager?.reset();
      settled = true;
      seen.copy(here);
      swing(vrm.springBoneManager, seconds);
      if (seated) train?.(...seated);
      fitted();
    },
    dispose: () => dispose(root),
  };
}

/** A hem that swings (`hem` in tools/kit/trailing.py) trails `much` further than it was made to. */
function loosen(springs: VRMSpringBoneManager | null | undefined, much = 1): void {
  if (much === 1) return;
  for (const { bone, settings } of springs?.joints ?? [])
    if (/sway-/.test(bone.name)) settings.stiffness /= much;
}

/** How fast a turn hair and cloth trail behind, in radians a second. */
const TRAILS = 5;

/**
 * Who turns round at once takes hair and cloth along: left behind, they would pass through the
 * body to get to its back again. They trail as in a turn of `TRAILS`, the rest carries them.
 */
function carried(
  springs: VRMSpringBoneManager | null | undefined,
  root: Object3D,
): (here: Vector3, seconds: number) => void {
  // What the springs count their places from. It stays put, except for that rest.
  const ground = new Object3D();
  for (const joint of springs?.joints ?? []) joint.center ??= ground;
  const step = new Matrix4();
  let was: number | null = null;
  return (here, seconds) => {
    const e = root.matrixWorld.elements;
    const faces = Math.atan2(e[8] as number, e[10] as number);
    const by = was === null ? 0 : Math.atan2(Math.sin(faces - was), Math.cos(faces - was));
    was = faces;
    const rest = Math.abs(by) - TRAILS * seconds;
    if (rest <= 0) return;
    ground.matrixWorld
      .premultiply(step.makeTranslation(-here.x, -here.y, -here.z))
      .premultiply(step.makeRotationY(Math.sign(by) * rest))
      .premultiply(step.makeTranslation(here.x, here.y, here.z));
  };
}

/** The eyes of somebody attentive go this share of the way they would otherwise wander. */
const NEARLY = 0.25;

const ACROSS = new Vector3(1, 0, 0);
const sinks = new Quaternion();

/** From the front of a thigh, or the back of it, to its bone. */
const THIGH = 0.14;
/** How far (radians) the hem that hangs on `plate` stands off the leg, `ahead` or behind (-1) it. */
function flareOf(meshes: readonly SkinnedMesh[], plate: Object3D, ahead: 1 | -1): number {
  const from = plate.getWorldPosition(new Vector3());
  const at = new Vector3();
  let flare = 0;
  for (const mesh of meshes) {
    const bone = mesh.skeleton.bones.indexOf(plate as Bone);
    const { skinIndex, skinWeight, position } = mesh.geometry.attributes;
    if (bone < 0 || !skinIndex || !skinWeight || !position) continue;
    const step = Math.max(1, Math.floor(position.count / 3000));
    for (let i = 0; i < position.count; i += step) {
      let held = false;
      for (let c = 0; c < 4; c++)
        held ||= skinIndex.getComponent(i, c) === bone && skinWeight.getComponent(i, c) > 0.4;
      if (!held) continue;
      mesh.getVertexPosition(i, at).applyMatrix4(mesh.matrixWorld).sub(from);
      if (at.y > -0.15) continue;
      flare = Math.max(flare, Math.atan2(at.z * ahead - THIGH, -at.y));
    }
  }
  return Math.min(0.45, flare * 0.75);
}

/** How far a stiff skirt turns with the thighs of somebody who sits: it starts higher than they do, and slants. */
const LAID = 0.78;

/** Moves hair and cloth on: each frame, or every other frame where figures are drawn thriftily. */
function swinging(): (springs: VRMSpringBoneManager | null | undefined, seconds: number) => void {
  let waited = 0;
  let turn = Math.random() < 0.5;
  return (springs, seconds) => {
    if (!springs || seconds <= 0) return;
    waited += seconds;
    turn = !turn;
    if (thrift.figures && turn && waited < 0.04) return;
    springs.update(Math.min(waited, 0.05));
    waited = 0;
  };
}

/** The pictures somebody is drawn with, once they are dressed. */
const picturesOf = (skins: readonly Material[]): Texture[] =>
  skins.flatMap((skin) => {
    const { relief, sight, lids } = skin.userData;
    const all = [(skin as MeshToonMaterial).map, relief, (sight as Sight | undefined)?.iris, lids];
    return all.filter((texture): texture is Texture => texture instanceof Texture);
  });

/** Each picture goes as soon as the graphics chip has its own copy. One that two textures share stays. */
function putDownOnceSent(textures: readonly Texture[]): void {
  const all = [...new Set(textures)];
  for (const texture of all)
    if (all.every((other) => other === texture || other.source !== texture.source))
      texture.onUpdate = () => putDown(texture.image);
}

/** `worn`: what others who look the same still wear stays. */
function clear(
  root: Object3D,
  skins: readonly Material[],
  materials: FigureMaterials,
  worn: Wardrobe | null,
): void {
  if (!worn)
    for (const texture of picturesOf(skins)) {
      texture.dispose();
      putDown(texture.image);
    }
  const kept = new Set(worn?.surfaces.map(({ geometry }) => geometry));
  if (worn?.joined) kept.add(worn.joined.outline);
  for (const skin of skins) skin.dispose();
  materials.body.dispose();
  materials.held.dispose();
  materials.line.dispose();
  materials.rim.dispose();
  root.traverse((o) => {
    if (o instanceof SkinnedMesh) o.skeleton.dispose();
    if (o instanceof Mesh && !kept.has(o.geometry as BufferGeometry))
      (o.geometry as BufferGeometry).dispose();
  });
}

/** A beast's bones have the names that its poses turn: they are the figure's own. */
function beast(
  scene: Object3D,
  springs: VRMSpringBoneManager | null,
  dispose: (root: Object3D) => void,
  materials: FigureMaterials,
  lidless: boolean,
  show: (shut: boolean, left: number, mood: Mood | null) => void,
  fitted: () => void,
  still: ReturnType<typeof stillness>,
): Rig {
  const bones = new Map<string, Bone>();
  scene.traverse((o) => {
    if (o instanceof Bone) bones.set(o.name, o);
  });
  const first = [...bones.values()].find((b) => !(b.parent instanceof Bone));
  if (!first) throw new Error("the beast has no bones");
  const root = new Group();
  // The figure looks for the bone that carries the rest in the first place.
  root.add(first, scene);
  let blink = 2 + Math.random() * 3;
  let settled = false;
  const swing = swinging();
  return {
    root,
    bones,
    materials,
    rest: first.position.y,
    keep() {
      still.keep();
      fitted();
    },
    sync(seconds, shut, mood) {
      still.wake();
      blink -= seconds;
      if (blink < 0) blink = 3 + Math.random() * 5;
      show(shut, lidless ? Infinity : blink, mood);
      root.updateWorldMatrix(true, true);
      if (!settled) springs?.reset();
      settled = true;
      swing(springs, seconds);
      fitted();
    },
    dispose: () => dispose(root),
  };
}
