/**
 * The guild's desk as a visitor sees it: the room, the counter, and who
 * serves behind it. A small scene of its own, for one stands before it and does
 * not look down on it; the materials and the people are the game's. The mirror
 * on the form is drawn here too, by the same renderer.
 */
import type { Content, Receptionist } from "@dungeonsurge/content";
import {
  BoxGeometry,
  CanvasTexture,
  Color,
  DataTexture,
  DirectionalLight,
  DoubleSide,
  Group,
  HemisphereLight,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  NeutralToneMapping,
  PCFShadowMap,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderer,
  type Material,
} from "three";
import { ownBody, type FigureSpec } from "../scene/appearance.ts";
import { keyAhead } from "../scene/cel.ts";
import { daylight, sunlit } from "../scene/daylight.ts";
import { createFigure, type Figure } from "../scene/figure.ts";
import { WORLD_HEX } from "../scene/iso.ts";
import { createShaft } from "../scene/lamplight.ts";
import { thrift } from "../scene/models/joined.ts";
import type { Mood } from "../scene/models/kit.ts";
import type { FigureInk } from "../scene/rig.ts";
import { createFogField } from "../scene/shade.ts";
import { lay, loadSurfaces, TOWN_SURFACES, type SurfaceKind } from "../scene/surfaces.ts";
import type { TownModels } from "../scene/town.ts";

/** The file with the room (`tools/props/reception.py`). */
export const DESK_FILES = ["reception"] as const;

export interface Desk {
  readonly canvas: HTMLCanvasElement;
  /** What the clerk's face shows. */
  mood: Mood | null;
  /** The clerk is saying something. */
  speaks: boolean;
  /** The clerk holds out the card. */
  offers: boolean;
  /** The papers lie before the visitor. */
  papers: boolean;
  /** How much of the window lies under other things: of its height at the bottom, of its width at the right, 0 to 1. */
  covered: { bottom: number; right: number };
  /** Everything there is to see has come. */
  readonly ready: boolean;
  /** Who looks out of the mirror; null: nobody. */
  reflect(spec: FigureSpec | null): void;
  /** The mirror's picture, drawn anew with every frame while it is on the page. */
  readonly mirror: HTMLCanvasElement;
  /** A picture of whoever the mirror shows, for the card; null while they are not there yet. */
  portrait(width: number, height: number): HTMLCanvasElement | null;
  /** For scripts: moves on by so many frames of a sixtieth of a second and draws the last. */
  draw(frames: number): void;
  /** For scripts: false stops the clock. */
  running: boolean;
  /** The graphics chip has let go of the picture: this desk draws nothing any more. */
  onLost: (() => void) | null;
  close(): void;
}

/** Where the visitor's eyes are, and where the clerk stands. */
const EYE = new Vector3(0, 1.7, 2.3);
const CLERK_Z = -0.66;
/**
 * What has to be in the picture at the clerk's distance: so wide and so high, and the middle of that this high up, in scene
 * units. Where little of the window is free, her face is enough.
 */
const WHOLE = { wide: 1.2, high: 1.62, middle: 1.48 };
const FACE = { wide: 0.8, high: 0.86, middle: 1.68 };
/** Papers slide from her side of the counter to the visitor's. */
const PAPERS = { from: -0.34, to: 0.13, seconds: 0.7 };
const COUNTER = 1.06;
/** Faces one looks at for long are lit from the front. */
const SOFT = 0.8;

const smooth = (t: number): number => t * t * (3 - 2 * t);

/** The six sides of a small adventurer card: only the one that looks out of the palm has anything on it. */
function cardPaint(): MeshLambertMaterial[] {
  const face = document.createElement("canvas");
  [face.width, face.height] = [380, 260];
  const g = face.getContext("2d")!;
  const box = (colour: string, ...at: [number, number, number, number]): void => {
    g.fillStyle = colour;
    g.fillRect(...at);
  };
  box("#e6bf5a", 0, 0, 380, 260);
  box("#f3ead6", 10, 10, 360, 240);
  box("#35609e", 10, 10, 360, 54);
  box("#c9b797", 28, 84, 104, 146);
  for (const [i, wide] of [190, 150, 170, 110].entries()) box("#9a8a78", 154, 98 + i * 34, wide, 9);
  g.fillStyle = "#e6bf5a";
  g.beginPath();
  for (let i = 0; i < 16; i++) {
    const far = i % 4 === 0 ? 24 : i % 2 === 0 ? 15 : 7;
    g.lineTo(190 + Math.sin((i * Math.PI) / 8) * far, 37 - Math.cos((i * Math.PI) / 8) * far);
  }
  g.fill();
  // The long side of the card lies across the fingers, its head towards her.
  const map = new CanvasTexture(face);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 8;
  const plain = (): MeshLambertMaterial => new MeshLambertMaterial({ color: "#e6d9bd" });
  return [new MeshLambertMaterial({ map }), plain(), plain(), plain(), plain(), plain()];
}

export function openDesk(
  { registration: { light }, bodies }: Pick<Content, "registration" | "bodies">,
  clerk: Receptionist,
  models: TownModels,
  host: HTMLElement,
  /** The mirror of the desk before this one, which may be on the page. */
  mirror = document.createElement("canvas"),
): Desk {
  const renderer = new WebGLRenderer({ stencil: true, antialias: true });
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.autoClear = false;
  const pixels = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(pixels);
  const canvas = renderer.domElement;
  canvas.className = "desk-canvas";
  host.append(canvas);

  // --- the room ---------------------------------------------------------------
  const scene = new Scene();
  scene.background = new Color("#2c1f1a");
  const camera = new PerspectiveCamera(40, 1, 0.1, 30);
  const dark = new DataTexture(new Uint8Array(4), 1, 1);
  dark.needsUpdate = true;
  const day = daylight(light, { from: 1000, to: 2000 }, { map: dark, wide: 1000 }, false);
  /** The two lanterns beside the clerk: place and reach, then how bright. */
  const lamps = Array.from({ length: 12 }, () => new Vector4());
  [-1.42, 1.42].forEach((x, i) => {
    lamps[i * 2]!.set(x, 3.0, -1.75, 2.7);
    lamps[i * 2 + 1]!.set(0, 0, 0, 1);
  });
  const surfaces = loadSurfaces(renderer, false);
  surfaces.only(TOWN_SURFACES);
  const lit = (ink: number, more = {}, strokes = 0): MeshLambertMaterial =>
    sunlit(
      new MeshLambertMaterial({ vertexColors: true, ...more }),
      day,
      { value: lamps },
      ink,
      null,
      strokes,
    );
  const laid = (kind: SurfaceKind): MeshLambertMaterial =>
    lay(lit(1), surfaces.reliefs[kind], surfaces.deep);
  const paints: Record<string, Material> = {
    wood: laid("timber"),
    iron: laid("iron"),
    leather: laid("grain"),
    cloth: lit(0.6, { side: DoubleSide }, 1.5),
    plaster: lit(1, {}, 0.5),
    leaf: lit(0, { side: DoubleSide }),
    glow: new MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
    // Paper, for the most part: its thin edges would turn all of it into a drawn line.
    plain: lit(0.12),
  };
  for (const paint of Object.values(paints)) paint.shadowSide = DoubleSide;
  const built = (name: string, casts = true): Group => {
    const group = new Group();
    for (const [matter, geometry] of models.get(name) ?? []) {
      const mesh = new Mesh(geometry, paints[matter] ?? paints.plain);
      mesh.receiveShadow = matter !== "glow";
      mesh.castShadow = casts && mesh.receiveShadow;
      group.add(mesh);
    }
    return group;
  };
  const papers = built("reception-form");
  papers.visible = false;
  // The beams overhead would leave the whole room in the shade.
  scene.add(built("reception", false), built("reception-counter"), papers);

  const { figures } = light;
  const sun = new DirectionalLight(figures.sun, figures.sunLight);
  const turn = (light.sunFrom * Math.PI) / 180;
  const high = (light.sunHigh * Math.PI) / 180;
  const toSun = new Vector3(
    Math.sin(turn) * Math.cos(high),
    Math.sin(high),
    Math.cos(turn) * Math.cos(high),
  );
  const middle = new Vector3(0, 1.4, -1.4);
  sun.target.position.copy(middle);
  sun.position.copy(middle).addScaledVector(toSun, 9);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0022;
  sun.shadow.normalBias = 0.02;
  Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 3.4, bottom: -3, near: 1, far: 18 });
  scene.add(sun, sun.target, new HemisphereLight(figures.sky, figures.ground, figures.skyLight));

  // --- who serves there --------------------------------------------------------
  const ink: FigureInk = { fog: createFogField(createShaft()) };
  const { appearance: look } = clerk;
  const { main, trim } = clerk.colors;
  const own = ownBody({ bodies }, look.parts);
  const serving = createFigure(
    {
      body: "human",
      scale: own?.scale ?? 1,
      skin: look.skin,
      colors: clerk.colors,
      gear: [],
      face: { hair: look.hair, hairColor: look.hairColor, eyes: look.eyes },
      ...(look.parts
        ? {
            parts: {
              ...look.parts,
              ...own?.look,
              close: look.parts.who !== undefined,
              armor: clerk.wears,
              fine: true,
              colors: { skin: look.skin, hair: look.hairColor, eyes: look.eyes, main, trim },
            },
          }
        : {}),
    },
    ink,
  );
  scene.add(serving.root);
  /** The card in her hand: on the fingers, its face up. */
  const card = new Mesh(new BoxGeometry(0.004, 0.13, 0.19), cardPaint());
  card.position.set(0.05, -0.17, 0);
  card.castShadow = true;

  // --- the mirror ---------------------------------------------------------------
  const behind = new Scene();
  behind.background = new Color("#b9c6cc");
  const near = new PerspectiveCamera(16, 1, 0.1, 30);
  const window_ = new DirectionalLight("#fff0d8", 2.6);
  window_.position.set(-2.6, 4, 4.4);
  behind.add(window_, new HemisphereLight("#f4f1f4", "#b59a8c", 2.3));
  mirror.className = "desk-mirror";
  /** How far they stand turned in it: a little, so that a tail shows and a face has a shape. A finger turns them further. */
  let aslant = 0.55;
  /** Where the finger was: phones don't agree on what `movementX` counts in. */
  let held = 0;
  mirror.addEventListener("pointerdown", (e) => {
    if (!e.isPrimary) return;
    mirror.setPointerCapture(e.pointerId);
    held = e.clientX;
  });
  mirror.addEventListener("pointermove", (e) => {
    if (!mirror.hasPointerCapture(e.pointerId)) return;
    aslant += (e.clientX - held) * 0.012;
    held = e.clientX;
  });
  let shown: Figure | null = null;
  /** The next one, not shown before all its parts are there. */
  let next: Figure | null = null;

  let reflected = "null";

  let time = 0;
  let slid = 0;
  let offered = 0;
  /** The view follows what covers it, not at once. */
  const under = { bottom: 0, right: 0 };
  let moved = false;
  let closed = false;
  let lost = false;
  let before = performance.now();

  const at = (z: number, seconds: number, who: Figure, mood: Mood | null): void =>
    who.update(
      {
        x: 0,
        y: z * WORLD_HEX,
        angle: Math.PI / 2,
        guard: false,
        free: true,
        attentive: true,
        down: false,
        mood,
        speaks: who === serving && desk.speaks,
        offers: who === serving && desk.offers,
      },
      seconds,
    );

  function step(seconds: number): void {
    // Here they are near, whatever the game drew last.
    thrift.lists = thrift.figures = thrift.shadows = false;
    time += seconds;
    // On a slow device the wait can end before she is there: nobody sees the plain body she waits in.
    serving.root.visible = serving.loaded;
    at(CLERK_Z, seconds, serving, desk.mood);
    // It is there once her hand has turned up.
    offered = desk.offers ? offered + seconds : 0;
    if (offered > 0.15) serving.root.getObjectByName("handR")?.add(card);
    else card.removeFromParent();
    if (next?.loaded) {
      shown?.dispose();
      shown = next;
      next = null;
      behind.add(shown.root);
      // Long hair falls into place before anybody sees it.
      for (let i = 0; i < 20; i++) at(0, 1 / 30, shown, null);
    }
    if (shown) at(0, seconds, shown, null);
    const follow = moved ? 1 - Math.exp(-6 * seconds) : 1;
    moved = true;
    under.bottom += (desk.covered.bottom - under.bottom) * follow;
    under.right += (desk.covered.right - under.right) * follow;
    slid = Math.min(1, Math.max(0, slid + ((desk.papers ? 1 : -1) * seconds) / PAPERS.seconds));
    papers.visible = slid > 0;
    papers.position.set(0, COUNTER, PAPERS.from + (PAPERS.to - PAPERS.from) * smooth(slid));
    papers.rotation.y = 0.35 * (1 - smooth(slid));
  }

  const size = new Vector2();
  function fit(): void {
    const width = host.clientWidth || 600;
    const height = host.clientHeight || 600;
    renderer.getSize(size);
    if (size.x !== width || size.y !== height) renderer.setSize(width, height);
    camera.aspect = width / height;
    // What is needed fits into what is free, by its width or by its height.
    const away = EYE.z - CLERK_Z;
    const near_ = MathUtils.smoothstep(under.bottom, 0.4, 0.62);
    const need = (what: "wide" | "high" | "middle"): number =>
      MathUtils.lerp(WHOLE[what], FACE[what], near_);
    const seen = Math.max(
      need("high") / (1 - under.bottom),
      need("wide") / (1 - under.right) / camera.aspect,
    );
    camera.fov = (2 * Math.atan(seen / 2 / away) * 180) / Math.PI;
    camera.position.copy(EYE);
    camera.position.x += Math.sin(time * 0.31) * 0.012;
    camera.position.y += Math.sin(time * 0.9) * 0.006;
    // Looking straight ahead keeps the posts upright; the picture is moved instead.
    camera.lookAt(camera.position.x, camera.position.y, 0);
    const up = need("middle") - EYE.y - (under.bottom * seen) / 2;
    const aside = (under.right * width) / 2;
    camera.setViewOffset(width, height, aside, (-up / seen) * height, width, height);
    camera.updateProjectionMatrix();
  }

  /** Draws whoever is in the mirror into a corner of the canvas, and copies that. */
  function reflectOn(
    picture: HTMLCanvasElement,
    tall: number,
    middle_: number,
    slant: number,
  ): void {
    const { width, height } = picture;
    const [w, h] = [width / pixels, height / pixels];
    near.aspect = width / height;
    // The eye and the light go round them, so that their hair hangs still.
    const [ahead, aside] = [Math.cos(slant), Math.sin(slant)];
    near.position.set(0.1 * ahead - 6 * aside, middle_ + 0.06, 6 * ahead + 0.1 * aside);
    window_.position.set(-2.6 * ahead - 4.4 * aside, 4, 4.4 * ahead - 2.6 * aside);
    near.lookAt(0, middle_, 0);
    near.fov = (2 * Math.atan(tall / 2 / 6) * 180) / Math.PI;
    near.updateProjectionMatrix();
    renderer.setViewport(0, 0, w, h);
    renderer.setScissor(0, 0, w, h);
    renderer.setScissorTest(true);
    renderer.clear();
    renderer.render(behind, near);
    renderer.setScissorTest(false);
    renderer.getSize(size);
    renderer.setViewport(0, 0, size.x, size.y);
    picture
      .getContext("2d")!
      .drawImage(canvas, 0, canvas.height - height, width, height, 0, 0, width, height);
  }

  function render(): void {
    keyAhead.value = SOFT;
    fit();
    if (mirror.isConnected && shown) {
      const wide = Math.min(canvas.width, Math.round(mirror.clientWidth * pixels));
      const high_ = Math.min(canvas.height, Math.round(mirror.clientHeight * pixels));
      if (wide > 0 && high_ > 0) {
        if (mirror.width !== wide || mirror.height !== high_)
          [mirror.width, mirror.height] = [wide, high_];
        reflectOn(mirror, 0.86, 1.68, aslant);
      }
    }
    renderer.clear();
    renderer.render(scene, camera);
  }

  const desk: Desk = {
    canvas,
    mirror,
    mood: null,
    speaks: false,
    offers: false,
    papers: false,
    covered: { bottom: 0, right: 0 },
    running: true,
    onLost: null,
    get ready() {
      return serving.loaded && surfaces.loaded && (next === null || next.loaded);
    },
    reflect(spec) {
      const who = JSON.stringify(spec);
      if (who === reflected) return;
      reflected = who;
      next?.dispose();
      next = null;
      if (spec) next = createFigure(spec, ink);
      else {
        shown?.dispose();
        shown = null;
      }
    },
    portrait(width, height) {
      // Whoever has just changed something is shown as they are now, or not yet.
      if (lost) return null;
      if (next?.loaded) step(0);
      if (!shown || next) return null;
      const picture = document.createElement("canvas");
      // Drawn in a corner of the canvas: no larger than that, as on a phone held sideways.
      const fits = Math.min(1, canvas.width / width, canvas.height / height);
      picture.width = Math.round(width * fits);
      picture.height = Math.round(height * fits);
      reflectOn(picture, 0.78, 1.66, 0);
      render();
      return picture;
    },
    draw(frames) {
      for (let i = 0; i < frames; i++) step(1 / 60);
      render();
    },
    close() {
      closed = true;
      keyAhead.value = 0;
      next?.dispose();
      shown?.dispose();
      serving.dispose();
      for (const paint of Object.values(paints)) paint.dispose();
      card.geometry.dispose();
      for (const side of card.material) {
        side.map?.dispose();
        side.dispose();
      }
      dark.dispose();
      renderer.dispose();
      // A browser keeps only a few of these, and a phone has little room for one nobody sees.
      if (!lost) renderer.forceContextLoss();
      canvas.remove();
    },
  };

  canvas.addEventListener("webglcontextlost", () => {
    if (closed || lost) return;
    lost = true;
    desk.onLost?.();
  });

  function frame(now: number): void {
    if (closed || lost) return;
    requestAnimationFrame(frame);
    const seconds = Math.min(0.1, Math.max(0, now - before) / 1000);
    before = now;
    if (!desk.running || !canvas.isConnected) return;
    step(seconds);
    render();
  }
  requestAnimationFrame(frame);
  return desk;
}
