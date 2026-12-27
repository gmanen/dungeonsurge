/**
 * The character test's own small scene: one figure on a stone, turned with
 * the mouse, near enough to judge faces or as far as the game shows it. Same
 * figure, light and shading as in the dungeon.
 */
import {
  CylinderGeometry,
  Color,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshLambertMaterial,
  NeutralToneMapping,
  PCFShadowMap,
  PerspectiveCamera,
  PointLight,
  Scene,
  WebGLRenderer,
} from "three";
import type { FigureSpec } from "../scene/appearance.ts";
import { createFigure, type Figure } from "../scene/figure.ts";
import { ACTIVITIES, activityOf, type Activity } from "../scene/idles.ts";
import { ELEVATION } from "../scene/iso.ts";
import { thrift } from "../scene/models/joined.ts";
import type { Mood } from "../scene/models/kit.ts";
import type { FigureInk } from "../scene/rig.ts";
import { createShaft } from "../scene/lamplight.ts";
import { createFogField } from "../scene/shade.ts";

export type Shot = "face" | "body" | "game";
export type Act = "stand" | "guard" | "walk" | "run" | Activity;

export interface WardrobeView {
  readonly canvas: HTMLCanvasElement;
  show(spec: FigureSpec): void;
  shot: Shot;
  /** For scripts: a camera of their own in place of the shot's. */
  lens: Lens | null;
  act: Act;
  /** What the face shows, where the character has a face for it. */
  mood: Mood | null;
  /** Radians, 0 facing the camera. */
  turn: number;
  /** For scripts: the colour behind them. */
  backdrop: string;
  /** Turns by itself. */
  spin: boolean;
  strike(): void;
  /** Whether what was last asked for is on show. */
  readonly ready: boolean;
  /** For scripts: draws `frames` frames of a sixtieth of a second at once. */
  draw(frames: number): void;
  close(): void;
}

/** Walking speed, world pixels per second. */
const WALK = 82;

export const ACTS: readonly Act[] = [
  "stand",
  "walk",
  "run",
  "guard",
  ...(Object.keys(ACTIVITIES) as Activity[]),
];

/** Where the camera looks, from how far, and how steeply. */
interface Lens {
  at: number;
  far: number;
  pitch: number;
}
const SHOTS: Record<Shot, Lens> = {
  face: { at: 1.72, far: 3.1, pitch: 0.06 },
  body: { at: 1.0, far: 9.2, pitch: 0.12 },
  game: { at: 0.8, far: 26, pitch: ELEVATION },
};

export function createWardrobeView(): WardrobeView {
  const renderer = new WebGLRenderer({
    stencil: true,
    antialias: true,
    preserveDrawingBuffer: true,
  });
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const canvas = renderer.domElement;
  const scene = new Scene();
  scene.background = new Color(0x2a2735);
  const camera = new PerspectiveCamera(16, 1, 0.1, 60);

  // The dungeon's light: night blue from above, the moon over a shoulder, a fire at the side.
  const moon = new DirectionalLight(0xe0dcff, 1.7);
  moon.position.set(-3.4, 6, 4.2);
  moon.castShadow = true;
  moon.shadow.mapSize.set(2048, 2048);
  moon.shadow.bias = -0.0006;
  moon.shadow.normalBias = 0.03;
  Object.assign(moon.shadow.camera, { left: -2, right: 2, top: 3, bottom: -1.5, near: 1, far: 16 });
  const fire = new PointLight(0xff9a4c, 9, 10, 1.4);
  fire.position.set(2.6, 2.4, 1.6);
  scene.add(new HemisphereLight(0xb4b8e4, 0x6a5468, 1.75), moon, fire);
  const stone = new Mesh(
    new CylinderGeometry(1.05, 1.12, 0.16, 48),
    new MeshLambertMaterial({ color: 0x6f6878 }),
  );
  stone.position.y = -0.08;
  stone.receiveShadow = true;
  scene.add(stone);

  const ink: FigureInk = { fog: createFogField(createShaft()) };
  let figure: Figure | null = null;
  /** The next one, not shown before all its parts are there. */
  let next: Figure | null = null;
  let walked = 0;
  let closed = false;
  let before = performance.now();

  const view: WardrobeView = {
    canvas,
    get backdrop() {
      return `#${(scene.background as Color).getHexString()}`;
    },
    set backdrop(color) {
      (scene.background as Color).set(color);
    },
    shot: "body",
    lens: null,
    act: "stand",
    mood: null,
    turn: 0.35,
    spin: false,
    show(spec) {
      next?.dispose();
      next = createFigure(spec, ink);
    },
    get ready() {
      return figure !== null && (next === null || next.loaded);
    },
    strike: () => figure?.play("strike"),
    draw(frames) {
      for (let i = 0; i < frames; i++) step(1 / 60);
      renderer.render(scene, camera);
    },
    close() {
      closed = true;
      next?.dispose();
      figure?.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };

  function step(seconds: number): void {
    // Here they are near, whatever the game drew last.
    thrift.lists = false;
    if (next?.loaded) {
      figure?.dispose();
      figure = next;
      next = null;
      scene.add(figure.root);
    }
    if (view.spin) view.turn += seconds * 0.7;
    if (view.act === "walk") walked += seconds * WALK;
    if (view.act === "run") walked += seconds * WALK * 1.7;
    figure?.update(
      {
        x: walked,
        y: 0,
        angle: Math.PI / 2 - view.turn,
        guard: view.act === "guard",
        // The torch is there when something is done with it, or beside it.
        free: !activityOf(view.act),
        doing: activityOf(view.act),
        mood: view.mood,
        down: false,
      },
      seconds,
    );
    // It walks on the spot.
    figure?.root.position.setX(0);
  }

  function aim(): void {
    const box = canvas.parentElement;
    const width = box?.clientWidth || 600;
    const height = box?.clientHeight || 600;
    if (canvas.clientWidth !== width || canvas.clientHeight !== height)
      renderer.setSize(width, height);
    const { at, far, pitch } = view.lens ?? SHOTS[view.shot];
    camera.aspect = width / height;
    // A narrow window steps back, so that nobody is cut off at the sides.
    const back = far * Math.max(1, 0.62 / camera.aspect);
    camera.position.set(0, at + Math.sin(pitch) * back, Math.cos(pitch) * back);
    camera.lookAt(0, at, 0);
    camera.updateProjectionMatrix();
  }

  function frame(now: number): void {
    if (closed) return;
    requestAnimationFrame(frame);
    const seconds = Math.min(0.1, Math.max(0, now - before) / 1000);
    before = now;
    if (!canvas.isConnected) return;
    aim();
    step(seconds);
    renderer.render(scene, camera);
  }
  requestAnimationFrame(frame);
  return view;
}
