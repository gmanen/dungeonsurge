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
  DirectionalLight,
  Group,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  Mesh,
  NeutralToneMapping,
  OrthographicCamera,
  PCFShadowMap,
  PointLight,
  Scene,
  Sprite,
  SpriteMaterial,
  Vector3,
  WebGLRenderer,
  type Object3D,
  type Texture,
} from "three";
import type { Point } from "../layout.ts";
import type { FigureSpec } from "./appearance.ts";
import {
  buildPlace,
  placeMaterials,
  UNSHADED,
  type Place,
  type PlaceLook,
  type PlaceMaterials,
} from "./dungeon.ts";
import { createFigure, type Figure, type FigureState } from "./figure.ts";
import { coverPage } from "./cover.ts";
import { createFrameList } from "./frames.ts";
import { createHud, type Hud } from "./hud.ts";
import type { Matter } from "./models/scenery.ts";
import { AWAY, ELEVATION, WORLD_HEX, YAW, type IsoView } from "./iso.ts";
import { createParticles, type Particles } from "./particles.ts";
import { createPool, signatureOf } from "./pool.ts";
import type { FigureInk } from "./rig.ts";
import { createFogField, type FogField } from "./shade.ts";
import { toonSteps } from "./textures.ts";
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
  /** Held up by somebody: its light hangs higher, so as not to bleach who holds it. */
  hand?: boolean;
}

export interface Stage {
  readonly canvas: HTMLCanvasElement;
  readonly hud: Hud;
  readonly fog: FogField;
  readonly particles: Particles;
  readonly view: Readonly<IsoView>;
  resize(width: number, height: number): void;
  look(at: Point, zoom: number): void;
  add(object: Object3D): void;
  buildPlace(floor: ReadonlySet<HexKey>, rock: ReadonlySet<HexKey>, look: PlaceLook): Place;
  /** Shows a figure this frame. The same key is the same figure from frame to frame. */
  figure(key: string, spec: FigureSpec, state: FigureState): Figure;
  /** The figure with this key, if it was shown lately. */
  find(key: string): Figure | undefined;
  /** What a figure was doing when last shown. */
  last(key: string): FigureState | undefined;
  /** Lights a fire this frame. */
  fire(fire: Fire): void;
  /** Passing light, in the scene (a spell): it fades over `seconds`. */
  glow(at: readonly [number, number, number], color: number, size: number, seconds: number): void;
  /** How fast the figures and sparks move: 0 while the game is paused. */
  timeScale: number;
  /** Before the frame is put together. */
  onFrame(draw: (deltaMs: number) => void): () => void;
  /** The last to draw, after every `onFrame`. */
  lastly(draw: (deltaMs: number) => void): void;
  /**
   * Gets everything drawn from now on ready, behind a cover: the figures on
   * screen, those of `specs` (everybody who may still come), the shaders and
   * the textures. Time stands still for the screens until it is done. When
   * all of it is ready already, there is no cover and no wait.
   */
  prepare(specs: readonly FigureSpec[]): Promise<void>;
}

/** What the scene costs to draw. The stage starts at what the machine seems to be and steps down if it lags. */
interface Quality {
  /** Canvas pixels per CSS pixel, at most. */
  ratio: number;
  shadows: number;
  lights: number;
  /** Whether what is low in a relief hides behind what stands out. */
  deep: boolean;
}
const QUALITIES: readonly Quality[] = [
  { ratio: 2, shadows: 2048, lights: 6, deep: true },
  { ratio: 1.25, shadows: 1024, lights: 5, deep: true },
  { ratio: 1, shadows: 0, lights: 3, deep: false },
  { ratio: 0.55, shadows: 0, lights: 2, deep: false },
];
/** `?quality=0` (best) to `3` in the address fixes it, for screenshots and for comparing. */
const ASKED = /[?&]quality=([0-3])/.exec(globalThis.location?.search ?? "")?.[1];
/** Slower than this many milliseconds a frame, for a while: one step down. */
const LAG_MS = 36;
const LAG_FRAMES = 45;

/** Cool shadows, warm fires: night blue from above, violet bounced from the ground. */
const SKY = 0xb4b8e4;
const GROUND = 0x6a5468;
const MOON = 0xe0dcff;
const FIRE = 0xff9a4c;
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

/** Getting ready takes no longer than this (ms), whatever is still missing: the bodies built in code stand in. */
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
  const renderer = new WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  const software = drawnInSoftware(renderer);
  let level = ASKED !== undefined ? Number(ASKED) : software ? QUALITIES.length - 1 : 0;
  const quality = (): Quality => QUALITIES[level] as Quality;
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.type = PCFShadowMap;
  const canvas = renderer.domElement;
  canvas.classList.add("arena-canvas");

  const scene = new Scene();
  scene.background = new Color(NIGHT);
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 220);
  const view: IsoView = { x: 0, y: 0, zoom: 1, width: 800, height: 600 };

  const sky = new HemisphereLight(SKY, GROUND, 1.75);
  const moon = new DirectionalLight(MOON, 1.7);
  moon.shadow.bias = -0.0006;
  moon.shadow.normalBias = 0.03;
  scene.add(sky, moon, moon.target);
  let lamps: PointLight[] = [];

  const fog = createFogField();
  const ink: FigureInk = { steps: toonSteps(), fog };
  let surfaces: PlaceMaterials | null = null;
  const particles = createParticles();
  scene.add(particles.points);
  const hud = createHud();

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

  function applyQuality(): void {
    const q = quality();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.ratio));
    renderer.shadowMap.enabled = q.shadows > 0;
    moon.castShadow = q.shadows > 0;
    if (q.shadows > 0) {
      moon.shadow.mapSize.set(q.shadows, q.shadows);
      moon.shadow.map?.dispose();
      moon.shadow.map = null;
    }
    if (surfaces) surfaces.surfaces.deep.value = q.deep ? 1 : 0;
    // The shaders are made for a number of lights: it changes only here.
    for (const lamp of lamps) lamp.removeFromParent();
    lamps = Array.from({ length: q.lights }, () => {
      const lamp = new PointLight(FIRE, 0, 10, 1.4);
      scene.add(lamp);
      return lamp;
    });
  }
  applyQuality();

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
  }

  // --- figures ---------------------------------------------------------------------

  const figures = new Map<
    string,
    { figure: Figure; spec: FigureSpec; signature: string; seen: number; last?: FigureState }
  >();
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
  function putAway(key: string): void {
    const entry = figures.get(key);
    if (!entry) return;
    figures.delete(key);
    entry.figure.root.visible = false;
    entry.figure.reset();
    pool.put(entry.signature, entry.figure);
  }

  function figure(key: string, spec: FigureSpec, state: FigureState): Figure {
    let entry = figures.get(key);
    if (!entry || entry.spec !== spec) {
      const signature = signatureOf(spec);
      if (!entry || entry.signature !== signature) {
        putAway(key);
        entry = { figure: pool.take(signature) ?? make(spec), spec, signature, seen: clock };
        figures.set(key, entry);
      } else entry.spec = spec;
    }
    entry.seen = clock;
    entry.last = state;
    requests.set(key, state);
    return entry.figure;
  }

  function moveFigures(seconds: number): void {
    for (const [key, entry] of figures) {
      const state = requests.get(key);
      entry.figure.root.visible = state !== undefined;
      if (state) entry.figure.update(state, seconds);
      else if (clock - entry.seen > FORGET) putAway(key);
    }
    requests.clear();
  }

  // --- fires -------------------------------------------------------------------------

  let fires: Fire[] = [];
  const at = new Vector3();
  function burn(seconds: number): void {
    const cx = view.x / WORLD_HEX;
    const cz = view.y / WORLD_HEX;
    // Torches carried side by side light the place as one, or the party would bleach.
    const hands: Fire[] = [];
    const lighting = fires.filter((f) => {
      if (!f.hand && f.size > 0) return true;
      if (hands.some((h) => Math.hypot(h.at[0] - f.at[0], h.at[2] - f.at[2]) < 4.5)) return false;
      hands.push(f);
      return true;
    });
    const lit = lighting
      .map((f) => ({ f, d: Math.hypot(f.at[0] - cx, f.at[2] - cz) / f.weight }))
      .sort((a, b) => a.d - b.d);
    lamps.forEach((lamp, i) => {
      const f = lit[i]?.f;
      if (!f) {
        lamp.intensity = 0;
        return;
      }
      const [x, y, z] = f.at;
      const flicker =
        1 + Math.sin(clock * 11 + x * 3) * 0.05 + Math.sin(clock * 17.3 + z * 5) * 0.05;
      lamp.position.set(x, y + (f.hand ? 1.7 : 0.35), z);
      lamp.distance = f.radius * 2.4 + 2;
      lamp.intensity = (4.5 + f.radius * 2) * flicker;
    });
    fires.forEach((f, i) => {
      const [x, y, z] = f.at;
      const sprite = (halos[i] ??= halo(FIRE));
      sprite.visible = f.size > 0;
      if (f.size <= 0) return;
      sprite.position.set(x, y + 0.12 * f.size, z);
      sprite.scale.setScalar(f.size * (2.1 + Math.sin(clock * 13 + i * 2) * 0.12));
      sprite.material.opacity = f.hand ? 0.24 : 0.42;
      // Flames: a steady stream of short-lived sparks.
      const rate = (level >= 3 ? 9 : 26) * Math.min(1.3, 0.5 + f.size * 0.6);
      if (Math.random() < rate * seconds)
        particles.add({
          x: x + (Math.random() - 0.5) * 0.2 * f.size,
          y,
          z: z + (Math.random() - 0.5) * 0.2 * f.size,
          vx: (Math.random() - 0.5) * 0.1,
          vz: (Math.random() - 0.5) * 0.1,
          vy: (0.75 + Math.random() * 0.6) * Math.sqrt(f.size),
          life: 0.38 + Math.random() * 0.25,
          size: 0.46 * f.size,
          end: 0.15,
          color: 0xffc860,
          to: 0xff4a14,
          alpha: 0.85,
        });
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
  let slow = 0;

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

  async function prepare(specs: readonly FigureSpec[]): Promise<void> {
    endPreparing?.();
    for (const key of [...figures.keys()]) putAway(key);
    const wanted = new Map(specs.map((spec) => [signatureOf(spec), spec]));
    const signatures = specs.map(signatureOf);
    const missing = pool.missing(signatures);
    if (warm && missing.length === 0 && pool.all().every((f) => f.loaded)) return;

    const uncover = coverPage();
    const undo: Array<() => void> = [uncover];
    let over = false;
    const end = (): void => {
      if (over) return;
      over = true;
      endPreparing = null;
      phase = "play";
      slow = 0;
      for (const step of undo) step();
    };
    endPreparing = end;
    phase = "wait";
    const until = performance.now() + PATIENCE;
    /** Not when another one began, the screen closed, or it took too long. */
    const going = (): boolean => !over && canvas.isConnected && performance.now() < until;
    const waitFor = async (ready: () => boolean): Promise<boolean> => {
      while (going() && !ready()) await nextFrame();
      return going();
    };
    try {
      // The cover shows before the page gets busy.
      await nextFrame();
      await nextFrame();
      if (!going()) return;
      for (const f of pool.spare(signatures)) f.dispose();
      for (const signature of missing) pool.put(signature, make(wanted.get(signature)!));
      const ready = () => pool.all().every((f) => f.loaded) && surfaces?.surfaces.loaded !== false;
      if (!(await waitFor(ready))) return;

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

  const stage: Stage = {
    canvas,
    hud,
    fog,
    particles,
    view,
    timeScale: 1,
    resize(width, height) {
      view.width = width;
      view.height = height;
      renderer.setSize(width, height);
      hud.resize(width, height);
    },
    look(at_, zoom) {
      view.x = at_.x;
      view.y = at_.y;
      view.zoom = zoom;
    },
    add: (object) => void scene.add(object),
    buildPlace(floor, rock, look) {
      if (!surfaces) {
        surfaces = placeMaterials(fog, renderer, software);
        surfaces.surfaces.deep.value = quality().deep ? 1 : 0;
      }
      const place = buildPlace(floor, rock, look, surfaces);
      scene.add(place.group);
      return place;
    },
    figure,
    find: (key) => figures.get(key)?.figure,
    last: (key) => figures.get(key)?.last,
    fire: (f) => void fires.push(f),
    glow(p, color, size, seconds) {
      const sprite = halo(color);
      sprite.position.set(p[0], p[1], p[2]);
      glows.push({ sprite, left: seconds, seconds, size });
    },
    onFrame: (draw) => frames.add(draw),
    lastly(draw) {
      last = draw;
    },
    prepare,
  };

  function frame(now: number): void {
    requestAnimationFrame(frame);
    const passed = Math.max(0, now - before);
    before = now;
    if (phase === "wait" && canvas.isConnected) return;
    const delta = phase === "play" ? passed : 0;
    frames.run(delta);
    if (!canvas.isConnected) {
      requests.clear();
      fires = [];
      return;
    }
    last?.(delta);
    const real = Math.min(delta, 100) / 1000;
    const seconds = real * stage.timeScale;
    clock += real;
    fog.update(real);
    moveFigures(seconds);
    // The torches in hand, where the arms have just put them.
    for (const { figure: f } of figures.values()) {
      if (!f.root.visible || !f.torch(at)) continue;
      fires.push({ at: [at.x, at.y, at.z], size: 0.62, radius: 3, weight: 3, hand: true });
    }
    burn(seconds);
    particles.update(seconds, view.zoom * WORLD_HEX * renderer.getPixelRatio());
    aim();
    if (phase !== "place") renderer.render(scene, camera);
    hud.render();

    // A machine that cannot keep up gets a simpler picture (not one that just came back to the tab).
    slow = delta > LAG_MS && delta < 400 ? slow + 1 : Math.max(0, slow - 2);
    if (ASKED === undefined && slow > LAG_FRAMES && level < QUALITIES.length - 1) {
      level++;
      slow = 0;
      applyQuality();
      renderer.setSize(view.width, view.height);
    }
  }
  requestAnimationFrame(frame);
  return stage;
}
