/**
 * The 3D scene behind every screen: the camera, the lights, the figures, the
 * sparks, and the frame loop. It knows points, figures and flames; it knows
 * no fights and no dungeons. The screens describe each frame anew (which
 * figures stand where, doing what); the stage keeps the models between frames.
 */
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  type ColorRepresentation,
  DirectionalLight,
  Group,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  MeshToonMaterial,
  NeutralToneMapping,
  OrthographicCamera,
  PCFShadowMap,
  PointLight,
  Scene,
  Sprite,
  SpriteMaterial,
  Texture,
  Vector3,
  WebGLRenderer,
  type Material,
  type Object3D,
} from "three";
import type { Point } from "../layout.ts";
import type { FigureSpec } from "./appearance.ts";
import {
  BY_FIRE,
  buildPlace,
  placeMaterials,
  UNSHADED,
  type Place,
  type PlaceMaterials,
} from "./dungeon.ts";
import type { PlaceLook } from "./stonework.ts";
import { createFigure, type Figure, type FigureState } from "./figure.ts";
import { lastArrival } from "../files.ts";
import { coverPage } from "./cover.ts";
import { createFlames } from "./flames.ts";
import { grainShown } from "./grain.ts";
import { fromAfar, thrift } from "./models/joined.ts";
import type { Hue } from "./models/scenery.ts";
import { buildTorch } from "./models/gear.ts";
import { figureMaterials } from "./rig.ts";
import { createFrameList } from "./frames.ts";
import { createHud, type Hud } from "./hud.ts";
import { boundByBones } from "./cull.ts";
import type { Matter } from "./models/scenery.ts";
import { hurryCharacter } from "./models/character.ts";
import { newPlace, wornLoaded } from "./models/worn.ts";
import { pickFigure, pickPlace, type Spot } from "./pick.ts";
import { AWAY, ELEVATION, WORLD_HEX, YAW, type IsoView } from "./iso.ts";
import { createPace } from "./pace.ts";
import { rememberQuality } from "./remembered.ts";
import { browserStorage } from "../setup/library.ts";
import { createParticles, type Particles } from "./particles.ts";
import { createPool, sameOne, signatureOf } from "./pool.ts";
import type { FigureInk } from "./rig.ts";
import { createDrips, createLife, driftDust } from "./life.ts";
import { createBeam, createShaft, leanWith, paintLamps, reachOf } from "./lamplight.ts";
import { createBackdrop, createMurk } from "./murk.ts";
import type { Standing } from "./standing.ts";
import { duskOf } from "./daylight.ts";
import { ALL_SURFACES, TOWN_SURFACES } from "./surfaces.ts";
import { buildTown, sunOf, type TownModels, type TownPlace } from "./town.ts";
import { createGlow, createPools } from "./cel.ts";
import { createFogField, type FogField } from "./shade.ts";
import { createTones, setTones } from "./tones.ts";
import { createSpells, type Spells } from "./spells.ts";
import { createTrails, type Trails } from "./trails.ts";
import { inTurn } from "./turns.ts";
import type { Town, TownLight } from "@dungeonsurge/content";
import type { HexKey } from "@dungeonsurge/core";

/** Something burning: it lights what is around it. */
export interface Fire {
  /** Scene units. */
  at: readonly [number, number, number];
  /** 0: light alone, no flame. */
  size: number;
  /** How far its light reaches, in hexes. */
  radius: number;
  /** Lights are few: the ones that matter most are lit first. */
  weight: number;
  /** No flame is drawn: what holds it shows it already. */
  covered?: boolean;
  /** Held up by somebody: its light hangs higher, so as not to bleach who holds it. */
  hand?: boolean;
  /** No plain flame: its light has another colour. */
  hue?: Hue;
  /** From 0 to 1: how much of its light is there. All of it when left out. */
  share?: number;
  /** Dropped: its light stays the same one while it falls. */
  lying?: boolean;
  /** A small lamp on a wall that faces this way: painted light, not one of the few real ones. */
  onWall?: readonly [number, number];
}

export interface Stage {
  readonly canvas: HTMLCanvasElement;
  /**
   * Called when the browser took the graphics chip away, as phones do with a page that was away for long. The stage
   * has ended by then: what it sent to the chip is gone from the page as well, so another has to be made.
   */
  onLost: (() => void) | null;
  readonly hud: Hud;
  readonly fog: FogField;
  readonly particles: Particles;
  readonly view: Readonly<IsoView>;
  resize(width: number, height: number): void;
  look(at: Point, zoom: number): void;
  add(object: Object3D): void;
  buildPlace(
    floor: ReadonlySet<HexKey>,
    rock: ReadonlySet<HexKey>,
    look: PlaceLook,
    /** Walls that something hangs on: they stand at full height. */
    whole?: ReadonlySet<HexKey>,
  ): Place;
  /** The town, under the open sky, in one of its lights. */
  buildTown(town: Town, light: TownLight, models: TownModels): TownPlace;
  /** Shows a figure this frame. The same key is the same figure from frame to frame. */
  figure(key: string, spec: FigureSpec, state: FigureState): Figure;
  /** The figure with this key, if it was shown lately. */
  find(key: string): Figure | undefined;
  /** What a figure was doing when last shown. */
  last(key: string): FigureState | undefined;
  /**
   * A small picture of a figure's face, as it stands there, in a light of its
   * own; null as long as the figure is not ready. To be asked for in `onFrame`:
   * the frame is drawn over it.
   */
  portrait(key: string, size: number, how?: Sitting): HTMLCanvasElement | null;
  /** What a point of the view (CSS pixels from its top left) is on. */
  pick(at: Point): Spot;
  /** The next frame as a picture, with what is written over it, at most `widest` pixels wide. */
  picture(widest: number): Promise<HTMLCanvasElement>;
  /** Lights a fire this frame. */
  fire(fire: Fire): void;
  /**
   * This frame a torch lies burning at this place of the floor (x, z), its
   * flame that way. When none lay there before, it falls out of a hand.
   * Out of sight it neither shows nor lights anything, but it stays there.
   */
  lay(at: readonly [number, number], angle: number, seen: boolean): void;
  /** This frame, daylight or moonlight falls through a hole in the roof onto a point of the floor. Only one does. */
  shaft(at: readonly [number, number], radius: number): void;
  /** This frame, still water is in sight here: drops fall into it. */
  pool(at: readonly [number, number]): void;
  /** Whether small things may move that nobody needs: not on the weakest machines. */
  readonly lively: boolean;
  /** Whether a place has been got ready before: then its materials are at hand, and mostly its people too. */
  readonly warm: boolean;
  /** Passing light, in the scene (a spell): it fades over `seconds`. */
  glow(at: readonly [number, number, number], color: number, size: number, seconds: number): void;
  /** Magic as it is drawn; it lights up what is around it. */
  readonly spells: Omit<Spells, "meshes" | "draw">;
  readonly trails: Pick<Trails, "follow">;
  /** How fast the figures and sparks move: 0 while the game is paused. */
  timeScale: number;
  /** Everything goes on, but only a `picture` asked for is drawn: drawing is what a weak machine has no time for. */
  unseen: boolean;
  /** A fight is on: the picture does not change its quality as it breaks out. */
  tense: boolean;
  /** Before the frame is put together. */
  onFrame(draw: (deltaMs: number) => void): () => void;
  /** The last to draw, after every `onFrame`. */
  lastly(draw: (deltaMs: number) => void): void;
  /**
   * Gets everything drawn from now on ready, behind a cover: the figures on
   * screen, those of `specs` (everybody who may still come), the shaders and
   * the textures. Time stands still for the screens until it is done. When
   * all of it is ready already, there is no cover and no wait. Without `cover`
   * the page stays in use meanwhile: the screen hides the canvas itself.
   */
  prepare(specs: readonly FigureSpec[], how?: { cover: boolean }): Promise<void>;
}

/** How a portrait is taken. */
export interface Sitting {
  /** What is behind the face, instead of the dark of the party's portraits. */
  ground?: Color;
  /** How much more than the head is seen: 1, or more for the shoulders too. */
  wide?: number;
}

/** What the scene costs to draw. The stage starts at what the machine seems to be and steps down if it lags. */
interface Quality {
  /** Canvas pixels per CSS pixel, at most. */
  ratio: number;
  shadows: number;
  lights: number;
  /** How many of the fires throw shadows. */
  casting: number;
  /** How many small lamps on walls are lit. */
  lamps: number;
  /**
   * A small screen with fine pixels is drawn finer than that, up to this many pixels in all: a
   * phone's few points, each a good deal larger than one pixel, would be a blur.
   */
  least: number;
  /** Whether what is low in a relief hides behind what stands out. */
  deep: boolean;
  /**
   * Whether figures, and whether their shadows, are drawn with a quarter of their triangles however near they are. From
   * afar all are (`fromAfar`).
   */
  figures: "whole" | "short shadows" | "short";
}

/** A shader as three.js keeps it: whether the graphics driver has finished it can be asked without waiting. */
interface Shader {
  /** Gone when nothing uses it any more: then it never gets ready. */
  readonly program: unknown;
  isReady(): boolean;
  getUniforms(): unknown;
}
const needsLights = (material: Material): boolean =>
  material instanceof MeshLambertMaterial ||
  material instanceof MeshToonMaterial ||
  (material as { lights?: boolean }).lights === true;
/** For so many milliseconds a frame asks for shaders that are not needed yet, or for this share of a long one. */
const ASKING_MS = 4;
const ASKING_SHARE = 0.1;

const QUALITIES: readonly Quality[] = [
  {
    ratio: 2,
    least: 0,
    shadows: 2048,
    lights: 8,
    casting: 4,
    lamps: 6,
    deep: true,
    figures: "whole",
  },
  {
    ratio: 1.25,
    least: 1.05e6,
    shadows: 1024,
    lights: 6,
    casting: 2,
    lamps: 6,
    deep: true,
    figures: "short shadows",
  },
  {
    ratio: 1,
    least: 0.75e6,
    shadows: 0,
    lights: 3,
    casting: 0,
    lamps: 3,
    deep: false,
    figures: "short",
  },
  {
    ratio: 0.52,
    least: 0.4e6,
    shadows: 0,
    lights: 2,
    casting: 0,
    lamps: 2,
    deep: false,
    figures: "short",
  },
];
/** `?quality=0` (best) to `3` in the address fixes it, for screenshots and for comparing. */
const ASKED = /[?&]quality=([0-3])/.exec(globalThis.location?.search ?? "")?.[1];
/** How tall people are, in the units of the view. */
const PERSON = 2 * WORLD_HEX;

/**
 * Fires make the picture: what they do not reach is left to a faint night
 * blue, just enough to tell shapes apart. The moon is the one light with a
 * direction everywhere: it models what stands in the dark, and the figures'
 * two tones follow it.
 */
const SKY = 0x929ed0;
const GROUND = 0x3a2c44;
const SKY_LIGHT = 0.9;
const MOON = 0xc6cdf6;
const MOON_LIGHT = 1.35;
const FIRE = 0xffa35c;
/** Other lights. `lamplight.ts` tells them by how much green and blue they have for their red. */
const HUES: Readonly<Record<Hue, number>> = { embers: 0xff6430, pale: 0xa8d8d0 };
/** Half of what a portrait shows, in scene units: a head with its hair and collar. */
const FACE = 0.25;
/** Seconds a dropped torch takes to the floor. */
const FALL = 0.45;
/** A lamp that goes from one fire to another dims and lights up again at this rate per second. */
const KINDLE = 5;
/** How far the light of a spell reaches, and how strong it is at its brightest. */
const SPARK_REACH = 15;
const SPARK_LIGHT = 26;
/** How far from a fire things throw shadows, in scene units. */
const SHADOW_REACH = 8;
const NIGHT = 0x000000;

/** One small triangle with all that the surfaces' shaders read. */
function scrapGeometry(): BufferGeometry {
  const geometry = new BufferGeometry();
  const three = (...values: number[]) => new BufferAttribute(new Float32Array(values), 3);
  geometry.setAttribute("position", three(0, 0, 0, 0, 0, 0.1, 0.1, 0, 0));
  geometry.setAttribute("normal", three(0, 1, 0, 0, 1, 0, 0, 1, 0));
  geometry.setAttribute("color", three(1, 1, 1, 1, 1, 1, 1, 1, 1));
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(6), 2));
  return geometry;
}

/** A figure not shown for this long (seconds) is taken apart. */
const FORGET = 6;

/**
 * Getting ready takes no longer than this (ms) after the last bit of a file came, whatever is still missing: the bodies
 * built in code stand in. A slow line is waited for, a broken one is not.
 */
const PATIENCE = 20_000;
/** Ready means this many frames in a row under `CALM_MS`; a slow machine is not waited for beyond `CALM_WAIT`. */
const CALM_FRAMES = 4;
const CALM_MS = 34;
const CALM_WAIT = 1200;

/** Whether the browser draws 3D without a graphics card: everything must be cheap then. */
function drawnInSoftware(renderer: WebGLRenderer): boolean {
  const gl = renderer.getContext();
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  return /swiftshader|llvmpipe|software|basic render/i.test(name);
}

function softDisc(): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.35, "rgba(255,255,255,0.35)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new CanvasTexture(canvas);
}

export function createStage(): Stage {
  const renderer = new WebGLRenderer({
    antialias: true,
    // The hair's shadow falls on the face only (models/character.ts).
    stencil: true,
    powerPreference: "high-performance",
  });
  const software = drawnInSoftware(renderer);
  // What was asked for in the address, or was drawn without a graphics card, says nothing about the next visit.
  const known =
    ASKED === undefined && !software
      ? rememberQuality(browserStorage(), QUALITIES.length - 1)
      : undefined;
  let level = ASKED !== undefined ? Number(ASKED) : (known?.level ?? QUALITIES.length - 1);
  const quality = (): Quality => QUALITIES[level] as Quality;
  const pace = createPace(
    level,
    QUALITIES.findIndex((q) => q.shadows === 0),
    QUALITIES.length - 1,
    known && { floors: known.floors, learned: known.learn },
  );
  renderer.toneMapping = NeutralToneMapping;
  renderer.setOpaqueSort(inTurn);
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.type = PCFShadowMap;
  const canvas = renderer.domElement;
  canvas.classList.add("arena-canvas");

  const scene = new Scene();
  scene.background = new Color(NIGHT);
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 220);
  const view: IsoView = { x: 0, y: 0, zoom: 1, width: 800, height: 600 };

  const sky = new HemisphereLight(SKY, GROUND, SKY_LIGHT);
  const moon = new DirectionalLight(MOON, MOON_LIGHT);
  moon.shadow.bias = -0.0006;
  moon.shadow.normalBias = 0.03;
  scene.add(sky, moon, moon.target);
  interface Lamp {
    light: PointLight;
    /** The fire it stands at, by its place; torches in hand by their order, the leader's first. */
    fire: string | null;
    /** 0 to 1: how far it has lit up. */
    lit: number;
    /** Its shadows are those of another place. */
    stale: boolean;
  }
  let lamps: Lamp[] = [];
  /** Whose shadows are drawn anew in this frame: one fire at a time. */
  let casting = 0;

  const shaft = createShaft();
  const tones = createTones();
  const time = { value: 0 };
  const life = createLife(time);
  const beam = createBeam(shaft, time, tones);
  beam.visible = false;
  const flames = createFlames(time);
  const spells = createSpells(time);
  const trails = createTrails();
  /** The light of magic: one for all of it, none on the slowest machines. */
  const spark = new PointLight(FIRE, 0, SPARK_REACH, 1.1);
  scene.add(beam, flames.mesh, ...spells.meshes, trails.mesh);
  const murk = createMurk();
  scene.add(createBackdrop(murk, tones));
  const glow = createGlow();
  const pools = createPools();
  const fog = createFogField(shaft, murk, glow, tones, pools);
  const ink: FigureInk = { fog, brief: true, looks: new Map() };
  let surfaces: PlaceMaterials | null = null;
  const particles = createParticles();
  const drips = createDrips(life, particles);
  /** The water in sight nearest to the middle of the view. */
  let water: readonly [number, number] | null = null;
  scene.add(particles.points);
  const hud = createHud();

  /** The torch on the floor: made when one first falls. */
  let torch: Group | null = null;
  let lying: { at: readonly [number, number]; angle: number; seen: boolean } | null = null;
  /** 0 as it leaves the hand, 1 on the floor. */
  let fallen = 0;

  function layTorch(seconds: number): void {
    if (torch) torch.visible = lying?.seen ?? false;
    if (!lying) {
      fallen = 0;
      return;
    }
    if (!torch) {
      torch = buildTorch(figureMaterials(ink, "gear"));
      // It would stand in its own light.
      torch.traverse((o) => (o.castShadow = false));
      scene.add(torch);
    }
    const { at, angle, seen } = lying;
    lying = null;
    fallen = Math.min(1, fallen + seconds / FALL);
    if (!seen) return;
    // It drops as things drop, and turns over once on the way.
    const high = 1 - fallen * fallen;
    torch.position.set(at[0], 0.07 + high * 1.1, at[1]);
    torch.rotation.set(-high * 5, Math.PI / 2 - angle, 0, "YXZ");
    torch.updateMatrixWorld(true);
    const flame = new Vector3(0, 0, 0.46).applyMatrix4(torch.matrixWorld);
    fires.push({
      at: [flame.x, Math.max(0.12, flame.y), flame.z],
      size: 0.62,
      radius: 4.6,
      weight: 4,
      lying: true,
    });
  }

  const disc = softDisc();
  const halos: Sprite[] = [];
  const glows: Array<{ sprite: Sprite; left: number; seconds: number; size: number }> = [];
  const halo = (color: number): Sprite => {
    const s = new Sprite(
      new SpriteMaterial({
        map: disc,
        color,
        blending: AdditiveBlending,
        depthWrite: false,
        transparent: true,
      }),
    );
    s.renderOrder = 19;
    scene.add(s);
    return s;
  };

  function setRatio(): void {
    const { ratio, least } = quality();
    const most = window.devicePixelRatio || 1;
    const fine = most > 1 ? Math.sqrt(least / Math.max(1, view.width * view.height)) : 0;
    renderer.setPixelRatio(Math.min(most, Math.max(ratio, fine)));
  }

  function applyQuality(): void {
    const q = quality();
    setRatio();
    renderer.shadowMap.enabled = q.shadows > 0;
    moon.castShadow = q.shadows > 0;
    if (q.shadows > 0) {
      moon.shadow.mapSize.set(q.shadows, q.shadows);
      moon.shadow.map?.dispose();
      moon.shadow.map = null;
    }
    thrift.figures = q.figures === "short";
    thrift.shadows = q.figures !== "whole";
    grainShown.value = thrift.figures ? 0 : 1;
    if (surfaces) surfaces.surfaces.deep.value = q.deep ? 1 : 0;
    shaft.fine.value = q.deep ? 1 : 0;
    life.stir.value = level < QUALITIES.length - 1 ? 1 : 0;
    // The shaders are made for a number of lights: it changes only here, and `shadersFor` has them made before.
    if (level < QUALITIES.length - 1) scene.add(spark);
    else spark.removeFromParent();
    // Those near the middle of the view go on burning as they are.
    const off = ({ light: { position } }: Lamp): number =>
      Math.hypot(position.x - view.x / WORLD_HEX, position.z - view.y / WORLD_HEX);
    const burning = lamps.filter((lamp) => lamp.lit > 0).sort((a, b) => off(a) - off(b));
    for (const { light } of lamps) {
      light.removeFromParent();
      light.dispose();
    }
    lamps = Array.from({ length: q.lights }, (_, i) => {
      const light = new PointLight(FIRE, 0, 10, 1.25);
      const { light: old, fire = null, lit = 0 } = burning[i] ?? {};
      if (old) {
        light.color.copy(old.color);
        light.position.copy(old.position);
        [light.intensity, light.distance] = [old.intensity, old.distance];
      }
      if (i < q.casting) {
        light.castShadow = true;
        light.shadow.mapSize.set(512, 512);
        light.shadow.camera.near = 0.6;
        light.shadow.bias = -0.004;
        light.shadow.normalBias = 0.04;
        light.shadow.radius = 3;
        light.shadow.autoUpdate = false;
        // Shadows end before the light does: far out it is faint, and there is much to draw.
        const { shadow } = light;
        const frustum = shadow.getFrustum.bind(shadow);
        shadow.getFrustum = () => {
          const near = frustum();
          const far = near.planes[5]!;
          far.constant -= Math.max(0, light.distance - SHADOW_REACH);
          return near;
        };
        shadow.camera.layers.set(BY_FIRE);
      }
      scene.add(light);
      return { light, fire, lit, stale: true };
    });
  }
  applyQuality();

  /**
   * Has the shaders of another quality made while the picture goes on in this one. Returns what to ask once a frame
   * until it says they are all there: the page would stand still for seconds if it drew with them before.
   */
  function shadersFor(to: number): (took: number) => boolean {
    const q = QUALITIES[to] as Quality;
    const stand = Array.from({ length: q.lights }, (_, i) => {
      const light = new PointLight();
      light.castShadow = i < q.casting;
      return light;
    });
    const asked = new Map<Material, Set<string>>();
    const waiting: Shader[] = [];

    /** What needs other shaders with other lights, and has not been asked for. */
    function missing(): Mesh[] {
      const found: Mesh[] = [];
      scene.traverse((o) => {
        if (!(o instanceof Mesh)) return;
        for (const material of [o.material as Material | Material[]].flat()) {
          if (!needsLights(material)) continue;
          const kind = `${o.type} ${o.receiveShadow}`;
          const kinds = asked.get(material) ?? new Set();
          if (kinds.has(kind)) continue;
          asked.set(material, kinds.add(kind));
          found.push(o);
        }
      });
      return found;
    }

    /** Asks for their shaders, in the lights of that quality; what is on the screen stays as it is. */
    function ask(meshes: readonly Mesh[]): void {
      const programs = (): Shader[] => renderer.info.programs as unknown as Shader[];
      const known = new Set(programs());
      const now = [spark, ...lamps.map(({ light }) => light)];
      const seen = now.map((light) => light.visible);
      for (const light of now) light.visible = false;
      spark.visible = to < QUALITIES.length - 1;
      for (const light of stand) scene.add(light);
      const { enabled } = renderer.shadowMap;
      renderer.shadowMap.enabled = moon.castShadow = q.shadows > 0;
      const reliefs = meshes.flatMap(({ material }) => {
        const m = material as MeshToonMaterial;
        return m.userData?.relief ? [{ m, bump: m.bumpMap }] : [];
      });
      for (const { m } of reliefs) m.bumpMap = q.figures === "short" ? null : m.userData.relief;
      const some = {
        traverse: (visit: (o: Object3D) => void) => meshes.forEach(visit),
        traverseVisible: () => {},
      };
      renderer.compile(some as unknown as Object3D, camera, scene);
      for (const { m, bump } of reliefs) m.bumpMap = bump;
      renderer.shadowMap.enabled = moon.castShadow = enabled;
      for (const light of stand) light.removeFromParent();
      now.forEach((light, i) => (light.visible = seen[i]!));
      waiting.push(...programs().filter((program) => !known.has(program)));
    }

    let left = missing();
    return (took) => {
      const until = performance.now() + Math.max(ASKING_MS, took * ASKING_SHARE);
      while (left.length > 0 && performance.now() < until) ask(left.splice(0, 4));
      if (left.length > 0) return false;
      // The first use of one has its cost as well.
      while (waiting[0] && performance.now() < until) {
        if (waiting[0].program && !waiting[0].isReady()) break;
        const ready = waiting.shift()!;
        if (ready.program) ready.getUniforms();
      }
      if (waiting.length > 0) return false;
      // Somebody may have come in meanwhile.
      left = missing();
      if (left.length > 0) return false;
      for (const light of stand) light.dispose();
      return true;
    };
  }

  // --- the camera ------------------------------------------------------------------

  const cos = Math.cos(ELEVATION);
  const sin = Math.sin(ELEVATION);
  function aim(): void {
    const k = view.zoom * WORLD_HEX;
    camera.left = -view.width / 2 / k;
    camera.right = view.width / 2 / k;
    camera.top = view.height / 2 / k;
    camera.bottom = -view.height / 2 / k;
    camera.updateProjectionMatrix();
    const x = view.x / WORLD_HEX;
    const z = view.y / WORLD_HEX;
    const far = 90;
    camera.position.set(x - AWAY.x * cos * far, sin * far, z - AWAY.y * cos * far);
    camera.lookAt(x, 0, z);
    camera.updateMatrixWorld();
    // Where the view is on the picture plane: across, and up.
    const e = camera.matrixWorld.elements;
    const ratio = renderer.getPixelRatio();
    murk.view.value.set(e[0]! * x + e[2]! * z, e[4]! * x + e[6]! * z, 1 / (k * ratio), 0);
    murk.middle.value.set((view.width * ratio) / 2, (view.height * ratio) / 2, 0, 0);

    // The moon shines over the player's left shoulder; its shadows cover the view.
    const reach = Math.min(34, Math.hypot(view.width, view.height / sin) / 2 / k + 3);
    const s = moon.shadow.camera;
    s.left = s.bottom = -reach;
    s.right = s.top = reach;
    s.near = 1;
    s.far = 90;
    s.updateProjectionMatrix();
    const a = YAW + Math.PI * 0.72;
    // Moved in whole texels, or the shadows' edges would swim as the camera glides.
    const texel = (reach * 2) / Math.max(1, quality().shadows);
    const sx = Math.round(x / texel) * texel;
    const sz = Math.round(z / texel) * texel;
    moon.target.position.set(sx, 0, sz);
    moon.position.set(sx + Math.cos(a) * 22, 34, sz + Math.sin(a) * 22);
    if (sun) {
      // The town's own sun, as low as it likes: shadows come from further off.
      moon.position.set(sx + sun.x * 60, sun.y * 60, sz + sun.z * 60);
      s.far = 150;
      s.updateProjectionMatrix();
    }
    leanWith(shaft, moon.position, moon.target.position);
  }

  /** Leaves out what is not near the view. While all is got ready, everything is drawn once. */
  function sift(): void {
    if (!ground?.parent) return;
    if (phase !== "play") return ground.showAll();
    const shadows = quality().shadows > 0;
    const rounds = lamps.flatMap(({ light }) =>
      light.castShadow && light.intensity > 0
        ? [{ x: light.position.x, z: light.position.z, radius: light.distance }]
        : [],
    );
    // The moon throws the shadow of what is just out of the picture into it.
    ground.showNear(camera, shadows ? (outside ? 12 : 5) : 0.5, rounds);
  }

  // --- figures ---------------------------------------------------------------------

  interface OnStage {
    figure: Figure;
    /** What was asked for last. */
    spec: FigureSpec;
    /** Of the figure that is shown, which is the old one while another is made ready. */
    signature: string;
    seen: number;
    last?: FigureState;
    next?: Next | undefined;
  }
  /** The same person with something else on, not seen before all of it is there. */
  interface Next {
    /** Null until its turn comes, a frame after it is asked for: that one has enough to do. */
    figure: Figure | null;
    /** The frame it was asked for in. */
    since: number;
    signature: string;
    /** What the graphics card has not got yet. Null until the figure is loaded, and its shaders are made. */
    textures: Texture[] | null;
    compiling: boolean;
  }
  const figures = new Map<string, OnStage>();
  const pool = createPool<Figure>();
  const requests = new Map<string, FigureState>();
  let clock = 0;

  function make(spec: FigureSpec): Figure {
    const made = createFigure(spec, ink);
    made.root.visible = false;
    scene.add(made.root);
    return made;
  }

  /** Off the screen, but kept for the next one who looks the same. */
  function keep(signature: string, figure: Figure): void {
    figure.root.visible = false;
    // The next one may get the clothes that this one could not.
    if (figure.lacking) return figure.dispose();
    figure.reset();
    pool.put(signature, figure);
  }

  function putAway(key: string): void {
    const entry = figures.get(key);
    if (!entry) return;
    figures.delete(key);
    dropNext(entry);
    keep(entry.signature, entry.figure);
  }

  function dropNext(entry: OnStage): void {
    if (entry.next?.figure) keep(entry.next.signature, entry.next.figure);
    entry.next = undefined;
  }

  /** One small step a frame towards the next figure, so that the game never stops for it; then it takes the old one's place. */
  function makeReady(entry: OnStage): void {
    const { next } = entry;
    if (!next) return;
    if (!next.figure) {
      next.figure = pool.take(next.signature) ?? make(entry.spec);
      next.figure.root.visible = false;
      return;
    }
    if (!next.figure.loaded) return;
    if (!next.textures) {
      if (next.compiling) return;
      next.compiling = true;
      const { root } = next.figure;
      const found = new Set<Texture>();
      root.traverse((o) => {
        if (!(o instanceof Mesh)) return;
        for (const material of [o.material].flat())
          for (const value of Object.values(material))
            if (value instanceof Texture) found.add(value);
      });
      const done = (): void => void (next.textures = [...found]);
      // Shaders are looked for in what is seen.
      root.visible = true;
      const compiled = renderer.compileAsync(root, camera, scene);
      root.visible = false;
      compiled.then(done, done);
      return;
    }
    const texture = next.textures.pop();
    if (texture) return renderer.initTexture(texture);
    keep(entry.signature, entry.figure);
    entry.figure = next.figure;
    entry.signature = next.signature;
    entry.next = undefined;
  }

  function figure(key: string, spec: FigureSpec, state: FigureState): Figure {
    let entry = figures.get(key);
    if (!entry || entry.spec !== spec) {
      const signature = signatureOf(spec);
      if (entry?.signature === signature) dropNext(entry);
      else if (entry && phase === "play" && entry.figure.loaded && sameOne(entry.spec, spec)) {
        // Whoever changes clothes keeps the old ones on until the new ones are ready.
        if (entry.next?.signature !== signature) {
          dropNext(entry);
          entry.next = { figure: null, since: drawn, signature, textures: null, compiling: false };
        }
      } else {
        putAway(key);
        entry = { figure: pool.take(signature) ?? make(spec), spec, signature, seen: clock };
        figures.set(key, entry);
      }
      entry.spec = spec;
    }
    entry.seen = clock;
    entry.last = state;
    requests.set(key, state);
    return entry.figure;
  }

  /** Figures that throw shadows by firelight already. */
  const shadowed = new WeakSet<Figure>();
  /** Which frame this is. */
  let drawn = 0;

  function moveFigures(seconds: number): void {
    drawn++;
    for (const { figure: f, spec } of figures.values()) {
      if (shadowed.has(f) || !f.loaded) continue;
      shadowed.add(f);
      f.root.traverse((o) => {
        if (o.castShadow) o.layers.enable(BY_FIRE);
      });
      boundByBones(f.root, spec.scale, () => drawn);
    }
    // Two never change at once: each costs a little.
    const changing = [...figures.values()].find(
      ({ next }) => next && (next.figure ? next.figure.loaded : drawn > next.since + 1),
    );
    if (changing && phase === "play") makeReady(changing);
    for (const [key, entry] of figures) {
      const state = requests.get(key);
      entry.figure.root.visible = state !== undefined && (!state.whole || entry.figure.loaded);
      if (state) entry.figure.update(state, seconds);
      else if (clock - entry.seen > FORGET) putAway(key);
    }
    requests.clear();
  }

  // --- fires -------------------------------------------------------------------------

  let fires: Fire[] = [];
  let shafts: Array<{ x: number; z: number; radius: number }> = [];
  /** The one nearest to the middle of the view comes in; another only once that has gone dark. */
  function shine(seconds: number): void {
    const spot = shaft.spot.value;
    const far = (s: { x: number; z: number }) =>
      Math.hypot(s.x - view.x / WORLD_HEX, s.z - view.y / WORLD_HEX);
    const best = shafts.sort((a, b) => far(a) - far(b))[0];
    shafts = [];
    const same = best && Math.hypot(best.x - spot.x, best.z - spot.y) < 0.01;
    if (best && !same && spot.w === 0) spot.set(best.x, best.z, best.radius, 0);
    const step = seconds > 0 ? KINDLE * 0.4 * seconds : 1;
    spot.w = Math.min(1, Math.max(0, spot.w + (same || spot.w === 0 ? (best ? step : 0) : -step)));
    beam.visible = spot.w > 0;
    if (beam.visible && life.stir.value > 0) driftDust(particles, seconds, spot, shaft.lean.value);
  }
  const at = new Vector3();
  function burn(seconds: number): void {
    const cx = view.x / WORLD_HEX;
    const cz = view.y / WORLD_HEX;
    // Torches carried side by side light the place as one, or the party would bleach.
    const hands: Fire[] = [];
    paintLamps(shaft.lamps.value, fires, cx, cz, clock, quality().lamps);
    const lighting = fires.filter((f) => {
      if (f.onWall) return false;
      if (!f.hand && f.size > 0) return true;
      if (hands.some((h) => Math.hypot(h.at[0] - f.at[0], h.at[2] - f.at[2]) < 4.5)) return false;
      hands.push(f);
      return true;
    });
    const lit = lighting
      .map((f) => ({ f, d: Math.hypot(f.at[0] - cx, f.at[2] - cz) / f.weight }))
      .sort((a, b) => a.d - b.d);
    // A lamp stays with its fire as long as that is among the nearest, so that light and
    // shadows do not jump as the camera glides.
    const nameOf = (f: Fire) =>
      f.hand
        ? `hand ${hands.indexOf(f)}`
        : f.lying
          ? "lying"
          : f.at.map((v) => v.toFixed(1)).join();
    const wanted = new Map(lit.slice(0, lamps.length).map(({ f }) => [nameOf(f), f]));
    const free = [...wanted.keys()].filter((name) => !lamps.some((l) => l.fire === name));
    casting = (casting + 1) % Math.max(1, quality().casting);
    lamps.forEach((lamp, i) => {
      const { light } = lamp;
      const kept = lamp.fire !== null && wanted.has(lamp.fire);
      if (!kept) {
        lamp.lit = Math.max(0, lamp.lit - KINDLE * seconds);
        if (lamp.lit > 0 && seconds > 0) {
          light.intensity *= Math.exp(-KINDLE * seconds * 2);
          return;
        }
        lamp.fire = free.shift() ?? null;
        lamp.stale = true;
      }
      const f = lamp.fire === null ? undefined : wanted.get(lamp.fire);
      if (!f) {
        light.intensity = 0;
        return;
      }
      lamp.lit = seconds > 0 ? Math.min(1, lamp.lit + KINDLE * seconds) : 1;
      const [x, y, z] = f.at;
      if (light.castShadow) {
        // Shadows stand still unless the fire or somebody near it moves.
        const watched =
          f.hand ||
          (f.lying && fallen < 1) ||
          [...figures.values()].some(
            ({ last: s }) =>
              s && Math.hypot(s.x / WORLD_HEX - x, s.y / WORLD_HEX - z) < f.radius * 2 + 2,
          );
        // While all is got ready, everything is drawn whether it is near or not: one fire will do.
        const due = phase === "play" ? lamp.stale : lamp.stale && i === 0;
        if (due || (i === casting && phase === "play" && (watched || Math.random() < 0.03))) {
          light.shadow.needsUpdate = true;
          // What is drawn while getting ready is not all there yet.
          lamp.stale = phase !== "play";
        }
      }
      const flicker =
        1 + Math.sin(clock * 11 + x * 3) * 0.05 + Math.sin(clock * 17.3 + z * 5) * 0.05;
      // One in hand hangs a little nearer to the camera, to light the sides of the figures it sees.
      const lead = f.hand ? 1.1 : 0;
      light.color.setHex(f.hue ? HUES[f.hue] : FIRE);
      // Right on the floor it would graze the slabs and light hardly any: a little above.
      light.position.set(
        x - AWAY.x * lead,
        y + (f.hand ? 1.7 : f.lying ? 1.1 : 0.35),
        z - AWAY.y * lead,
      );
      // One held up has the floor further below it.
      light.distance = reachOf(f.hand ? 5 : f.radius);
      light.intensity =
        (9 + f.radius * 3) * (f.hand ? 1.35 : 1) * (f.share ?? 1) * flicker * lamp.lit;
    });
    fires.forEach((f, i) => {
      const [x, y, z] = f.at;
      const sprite = (halos[i] ??= halo(FIRE));
      sprite.visible = f.size > 0;
      if (f.size <= 0) return;
      sprite.material.color.setHex(f.hue ? HUES[f.hue] : FIRE);
      sprite.position.set(x, y + 0.12 * f.size, z);
      sprite.scale.setScalar(f.size * (2.1 + Math.sin(clock * 13 + i * 2) * 0.12));
      sprite.material.opacity = f.hand ? 0.2 : 0.3;
      // A spark now and then.
      if (Math.random() < 1.1 * f.size * seconds)
        particles.add({
          x,
          y: y + 0.2,
          z,
          vx: (Math.random() - 0.5) * 0.5,
          vz: (Math.random() - 0.5) * 0.5,
          vy: 1 + Math.random(),
          life: 1.2,
          size: 0.07,
          end: 0.6,
          color: 0xffb050,
          to: 0xff5020,
        });
    });
    flames.show(fires.filter((f) => !f.covered));
    for (let i = fires.length; i < halos.length; i++) (halos[i] as Sprite).visible = false;
    fires = [];
    for (let i = glows.length - 1; i >= 0; i--) {
      const g = glows[i]!;
      g.left -= seconds;
      const t = Math.max(0, g.left / g.seconds);
      g.sprite.material.opacity = t * 0.8;
      g.sprite.scale.setScalar(g.size * (1.4 - t * 0.5));
      if (g.left > 0) continue;
      g.sprite.removeFromParent();
      g.sprite.material.dispose();
      glows.splice(i, 1);
    }
  }

  // --- the loop ------------------------------------------------------------------------

  const frames = createFrameList();
  let last: ((deltaMs: number) => void) | null = null;
  let before = performance.now();
  /** The next frame is the first in the wanted quality. */
  let due = false;
  /** The shaders of the quality to come, while they are made. */
  let coming: ((took: number) => boolean) | null = null;

  // --- getting ready ---------------------------------------------------------------

  /**
   * "play" but for a `prepare`, when time stands still: "wait", nothing at
   * all happens in the scene; "place", the screens put everything in its
   * place but nothing is drawn, since a first drawing freezes the page until
   * every shader is made; "draw", it is drawn, under the cover.
   */
  let phase: "play" | "wait" | "place" | "draw" = "play";
  /** The shaders and the textures of the place have been on the graphics card once. */
  let warm = false;
  let endPreparing: (() => void) | null = null;

  const nextFrame = (): Promise<void> => new Promise((done) => requestAnimationFrame(() => done()));

  /** A scrap of each surface a place may be made of, whether or not this one shows it. */
  function scraps(materials: PlaceMaterials): Group {
    const group = new Group();
    for (const [matter, material] of Object.entries(materials.matter)) {
      const mesh = new InstancedMesh(scrapGeometry(), material, 1);
      mesh.setMatrixAt(0, new Matrix4());
      mesh.castShadow = !UNSHADED.has(matter as Matter);
      group.add(mesh);
    }
    group.position.set(view.x / WORLD_HEX, 0, view.y / WORLD_HEX);
    return group;
  }

  async function prepare(specs: readonly FigureSpec[], { cover } = { cover: true }): Promise<void> {
    endPreparing?.();
    for (const key of [...figures.keys()]) putAway(key);
    const wanted = new Map(specs.map((spec) => [signatureOf(spec), spec]));
    const signatures = specs.map(signatureOf);
    // Some may still be on their way from the start screen, where nobody waited for them.
    for (const { parts, model } of specs) {
      const source = parts ?? model;
      if (source) hurryCharacter(source);
    }
    const missing = pool.missing(signatures);
    // Those of the last place that are not in this one.
    for (const f of pool.spare(signatures)) f.dispose();
    const laid = !surfaces || surfaces.surfaces.loaded;
    if (warm && laid && missing.length === 0 && pool.all().every((f) => f.loaded)) return;

    const undo: Array<() => void> = cover ? [coverPage()] : [];
    let over = false;
    const end = (): void => {
      if (over) return;
      over = true;
      endPreparing = null;
      phase = "play";
      for (const step of undo) step();
    };
    endPreparing = end;
    phase = "wait";
    const began = performance.now();
    /** Not when another one began, the screen closed, or it took too long. */
    const going = (): boolean =>
      !over && canvas.isConnected && performance.now() < Math.max(began, lastArrival()) + PATIENCE;
    const waitFor = async (ready: () => boolean): Promise<boolean> => {
      while (going() && !ready()) await nextFrame();
      return going();
    };
    try {
      // The cover shows before the page gets busy.
      await nextFrame();
      await nextFrame();
      if (!going()) return;
      for (const signature of missing) pool.put(signature, make(wanted.get(signature)!));
      const ready = () =>
        pool.all().every((f) => f.loaded) &&
        (!surfaces || (surfaces.surfaces.loaded && wornLoaded()));
      if (!(await waitFor(ready))) return;
      // The page would freeze for long on a weak machine: the next one with a cover does the rest.
      if (!cover && !stage.lively) return;

      phase = "place";
      await nextFrame();
      await nextFrame();
      if (!going()) return;
      const waiting = pool.all();
      const x = view.x;
      const y = view.y;
      for (const f of waiting) {
        f.root.visible = true;
        f.update({ x, y, angle: 0, guard: true, down: false }, 0);
      }
      undo.push(() => {
        for (const f of waiting) {
          // One may have been called on stage meanwhile.
          if ([...figures.values()].some((e) => e.figure === f)) continue;
          f.root.visible = false;
          f.reset();
        }
      });
      if (surfaces) {
        const group = scraps(surfaces);
        scene.add(group);
        undo.push(() => {
          group.removeFromParent();
          for (const mesh of group.children as InstancedMesh[]) {
            mesh.geometry.dispose();
            mesh.dispose();
          }
        });
      }
      // What is out of the camera's sight now will be in it later.
      const culled: Object3D[] = [];
      scene.traverse((o) => {
        if (o.frustumCulled) culled.push(o);
      });
      for (const o of culled) o.frustumCulled = false;
      undo.push(() => {
        for (const o of culled) o.frustumCulled = true;
      });
      const middle = { x: x / WORLD_HEX, y: 1, z: y / WORLD_HEX };
      particles.add({ ...middle, life: 0.1, size: 0.1, color: FIRE });
      stage.glow([middle.x, middle.y, middle.z], NIGHT, 0.1, 0.1);

      // Every shader at once, made beside the page's own work where the browser can.
      let compiled = false;
      void renderer.compileAsync(scene, camera).then(() => (compiled = true));
      if (!(await waitFor(() => compiled))) return;

      // Also what is hidden at this moment: the face with its eyes closed, until the first blink.
      scene.traverse((o) => {
        const map = o instanceof Mesh ? (o.material as { map?: Texture | null }).map : null;
        if (map) renderer.initTexture(map);
      });

      // Drawn for real: textures and shapes go to the graphics card, shadows get their shaders.
      phase = "draw";
      await nextFrame();
      await nextFrame();
      if (!going()) return;
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const drawn = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      if (drawn) {
        await waitFor(() => gl.getSyncParameter(drawn, gl.SYNC_STATUS) === gl.SIGNALED);
        gl.deleteSync(drawn);
      }
      const settled = performance.now() + CALM_WAIT;
      let calm = 0;
      let then = performance.now();
      await waitFor(() => {
        const now = performance.now();
        calm = now - then < CALM_MS ? calm + 1 : 0;
        then = now;
        return calm > CALM_FRAMES || now > settled;
      });
      warm = going();
    } finally {
      end();
    }
  }

  // --- faces -----------------------------------------------------------------------

  const faceCamera = new OrthographicCamera(-FACE, FACE, FACE, -FACE, 0.1, 6);
  const faceGround = new Color("#33261f");

  /**
   * Drawn by the same renderer in a corner of the canvas, with every light still
   * there but dark: another number of lights would mean new shaders.
   */
  function portrait(
    key: string,
    asked: number,
    { ground = faceGround, wide = 1 }: Sitting = {},
  ): HTMLCanvasElement | null {
    // It is drawn in a corner of the canvas, which can be small on a weak machine.
    const size = Math.min(asked, canvas.width, canvas.height);
    const entry = figures.get(key);
    if (phase !== "play" || !entry?.last || !entry.figure.loaded || !entry.figure.root.visible)
      return null;
    // Whoever is changing clothes is drawn once they have them on.
    if (entry.next) return null;
    const { figure: f } = entry;
    const head = f.head();
    if (!head) return null;
    const middle = head.at;
    middle.y += FACE * (0.3 - (wide - 1) * 0.5);
    faceCamera.zoom = 1 / wide;
    faceCamera.updateProjectionMatrix();

    // From the front, a little to the side and from above.
    const turn = head.turn + 0.45;
    const ahead = new Vector3(Math.sin(turn), 0.12, Math.cos(turn));
    faceCamera.position.copy(middle).addScaledVector(ahead, 3);
    faceCamera.lookAt(middle);

    const hidden = scene.children.filter((o) => {
      const light = o === sky || o === moon || o === moon.target || o instanceof PointLight;
      return o.visible && !light && o !== f.root;
    });
    const dark = lamps.map(({ light }) => light.intensity);
    const before = {
      background: scene.background,
      sky: sky.intensity,
      moon: moon.intensity,
      from: moon.position.clone(),
      to: moon.target.position.clone(),
      shade: moon.shadow.intensity,
      ratio: renderer.getPixelRatio(),
    };
    // Whoever reads or sits by the fire just now still shows their face.
    const unpose = f.poseForPortrait();
    for (const o of hidden) o.visible = false;
    for (const { light } of lamps) light.intensity = 0;
    scene.background = ground;
    sky.intensity = 2;
    moon.intensity = 3;
    moon.shadow.intensity = 0;
    moon.target.position.copy(middle);
    moon.position
      .copy(middle)
      .add(new Vector3(Math.sin(turn - 0.8) * 3, 2.2, Math.cos(turn - 0.8) * 3));
    renderer.shadowMap.autoUpdate = false;
    const side = size / before.ratio;
    renderer.setViewport(0, 0, side, side);
    renderer.setScissor(0, 0, side, side);
    renderer.setScissorTest(true);
    // The first is drawn before the fog has lifted from where the party stands.
    fog.without(() => renderer.render(scene, faceCamera));
    unpose();

    const picture = document.createElement("canvas");
    picture.width = picture.height = size;
    picture
      .getContext("2d")
      ?.drawImage(canvas, 0, canvas.height - size, size, size, 0, 0, size, size);

    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, view.width, view.height);
    renderer.shadowMap.autoUpdate = true;
    scene.background = before.background;
    sky.intensity = before.sky;
    moon.intensity = before.moon;
    moon.shadow.intensity = before.shade;
    moon.position.copy(before.from);
    moon.target.position.copy(before.to);
    lamps.forEach(({ light }, i) => (light.intensity = dark[i] as number));
    for (const o of hidden) o.visible = true;
    return picture;
  }

  /** The place built last: what a click may be on. */
  let ground: Standing | null = null;
  /** Under the open sky: houses out of the picture throw long shadows into it. */
  let outside = false;
  /** Where the town's sun stands; null in the dungeon. */
  let sun: Vector3 | null = null;
  const pictures: Array<() => void> = [];

  function picture(widest: number): Promise<HTMLCanvasElement> {
    return new Promise((done) =>
      pictures.push(() => {
        const share = Math.min(1, widest / canvas.width);
        const out = document.createElement("canvas");
        out.width = Math.round(canvas.width * share);
        out.height = Math.round(canvas.height * share);
        const ctx = out.getContext("2d");
        for (const layer of [canvas, hud.canvas])
          ctx?.drawImage(layer, 0, 0, out.width, out.height);
        done(out);
      }),
    );
  }

  const stage: Stage = {
    canvas,
    hud,
    fog,
    particles,
    view,
    spells,
    trails,
    timeScale: 1,
    unseen: false,
    tense: false,
    onLost: null,
    resize(width, height) {
      view.width = width;
      view.height = height;
      setRatio();
      renderer.setSize(width, height);
      hud.resize(width, height);
    },
    look(at_, zoom) {
      view.x = at_.x;
      view.y = at_.y;
      view.zoom = zoom;
    },
    add: (object) => void scene.add(object),
    buildPlace(floor, rock, look, whole) {
      if (!surfaces) {
        surfaces = placeMaterials(fog, renderer, software, life);
        surfaces.surfaces.deep.value = quality().deep ? 1 : 0;
      }
      surfaces.surfaces.only(ALL_SURFACES);
      newPlace();
      arrive("dungeon");
      setTones(tones, look.biome);
      const place = buildPlace(floor, rock, look, surfaces, whole);
      scene.add(place.group);
      ground = place.group;
      return place;
    },
    buildTown(town, light, models) {
      surfaces ??= placeMaterials(fog, renderer, software, life);
      surfaces.surfaces.only(TOWN_SURFACES);
      newPlace();
      arrive("town");
      const { figures: lit } = light;
      const night = [sky.color.getHex(), sky.groundColor.getHex(), sky.intensity] as const;
      const before = [moon.color.getHex(), moon.intensity] as const;
      const set = (
        up: ColorRepresentation,
        down: ColorRepresentation,
        strong: number,
        sun: ColorRepresentation,
        bright: number,
      ) => {
        sky.color.set(up);
        sky.groundColor.set(down);
        sky.intensity = strong;
        moon.color.set(sun);
        moon.intensity = bright;
      };
      set(lit.sky, lit.ground, lit.skyLight, lit.sun, lit.sunLight);
      const place = buildTown(town, light, models, surfaces.surfaces, shaft.lamps);
      scene.add(place.group);
      ground = place.group;
      outside = true;
      sun = sunOf(light);
      pools.uPools.value = place.glow.map;
      pools.uPoolsWide.value = place.glow.wide;
      pools.uPoolsLight.value.set(light.lamp);
      pools.uPoolsStrong.value = duskOf(light);
      pools.uDusk.value.set(lit.dusk);
      return {
        ...place,
        dispose() {
          place.dispose();
          pools.uPools.value = null;
          pools.uPoolsStrong.value = 0;
          outside = false;
          sun = null;
          set(...night, ...before);
        },
      };
    },
    figure,
    find: (key) => figures.get(key)?.figure,
    last: (key) => figures.get(key)?.last,
    portrait,
    pick: (p) => ({
      figure: pickFigure(view, p, figures),
      ...(ground?.parent ? pickPlace(ground, camera, view, p) : null),
    }),
    picture,
    fire: (f) => void fires.push(f),
    lay(at, angle, seen) {
      lying = { at, angle, seen };
    },
    shaft: (at_, radius) => void shafts.push({ x: at_[0], z: at_[1], radius }),
    pool(at_) {
      const far = (p: readonly [number, number]) =>
        Math.hypot(p[0] - view.x / WORLD_HEX, p[1] - view.y / WORLD_HEX);
      if (!water || far(at_) < far(water)) water = at_;
    },
    get warm() {
      return warm;
    },
    get lively() {
      return life.stir.value > 0;
    },
    glow(p, color, size, seconds) {
      const sprite = halo(color);
      // Light in the air: the floor must not cut it off along a line.
      sprite.material.depthTest = false;
      sprite.position.set(p[0], p[1], p[2]);
      glows.push({ sprite, left: seconds, seconds, size });
    },
    onFrame: (draw) => frames.add(draw),
    lastly(draw) {
      last = draw;
    },
    prepare,
  };

  let lost = false;
  canvas.addEventListener("webglcontextlost", () => {
    if (lost) return;
    lost = true;
    endPreparing?.();
    renderer.dispose();
    stage.onLost?.();
  });

  function arrive(kind: string): void {
    pace.arrive(kind);
    due = false;
    coming = null;
  }

  /** A machine that cannot keep up gets a simpler picture, once it can be drawn without a halt. */
  function keepUp(took: number, worked: number): void {
    if (pace.wanted === null) return pace.frame(took, worked, stage.tense);
    coming ??= shadersFor(pace.wanted);
    if (!coming(took)) return pace.pass(took, stage.tense);
    // Only what is drawn as ever shows how long a frame takes.
    pace.frame(took, worked, stage.tense);
    due = pace.fits;
  }

  /** Before a frame is drawn, never after it: the canvas is empty when its size has changed. */
  function change(): void {
    due = false;
    if (pace.wanted === null) return;
    level = pace.wanted;
    coming = null;
    applyQuality();
    renderer.setSize(view.width, view.height);
    pace.changed();
  }

  function frame(now: number): void {
    if (lost) return;
    const began = performance.now();
    requestAnimationFrame(frame);
    const passed = Math.max(0, now - before);
    before = now;
    if (phase === "wait" && canvas.isConnected) return;
    const delta = phase === "play" ? passed : 0;
    if (due && phase === "play") change();
    frames.run(delta);
    if (!canvas.isConnected) {
      requests.clear();
      fires = [];
      shafts = [];
      return;
    }
    last?.(delta);
    const real = Math.min(delta, 100) / 1000;
    const seconds = real * stage.timeScale;
    clock += real;
    fog.update(real);
    const high = PERSON * cos * view.zoom * renderer.getPixelRatio();
    thrift.lists = quality().figures === "short" || fromAfar(high, thrift.lists);
    moveFigures(seconds);
    // The torches in hand, where the arms have just put them.
    for (const { figure: f } of figures.values()) {
      if (!f.root.visible || !f.torch(at)) continue;
      fires.push({ at: [at.x, at.y, at.z], size: 0.62, radius: 3, weight: 3, hand: true });
    }
    layTorch(seconds);
    burn(seconds);
    shine(seconds);
    drips.update(seconds, water);
    water = null;
    trails.draw(seconds);
    const lit = spells.draw(seconds);
    spark.intensity = (lit?.power ?? 0) * SPARK_LIGHT;
    if (lit) {
      // A little nearer to the camera, to light the sides it sees.
      spark.position.set(lit.at[0] - AWAY.x * 0.6, lit.at[1] + 0.3, lit.at[2] - AWAY.y * 0.6);
      spark.color.copy(lit.color);
      const { x, y, z } = at.set(...lit.at).applyMatrix4(camera.matrixWorldInverse);
      glow.uGlowAt.value.set(x, y, z, lit.reach);
    }
    // Like the light: none on the slowest machines.
    if (lit && spark.parent)
      glow.uGlow.value.copy(lit.color).lerp(lit.core, 0.3).multiplyScalar(lit.glow);
    else glow.uGlow.value.setRGB(0, 0, 0);
    time.value = clock;
    particles.update(seconds, view.zoom * WORLD_HEX * renderer.getPixelRatio());
    aim();
    sift();
    if (phase !== "place" && !(stage.unseen && phase === "play" && pictures.length === 0))
      renderer.render(scene, camera);
    hud.render();
    // While the canvas still has this frame.
    if (phase === "play") for (const take of pictures.splice(0)) take();

    if (ASKED === undefined && phase === "play") keepUp(delta, performance.now() - began);
  }
  requestAnimationFrame(frame);
  return stage;
}
