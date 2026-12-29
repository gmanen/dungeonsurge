/**
 * TRIAL (`pnpm dev`, then /bodies.html): one body with settings, in any of the player's clothes and in any movement. Not part of the game or
 * its build. `window.bodies` is for the script that takes the pictures (`shots.mjs`).
 */
import {
  Color,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshLambertMaterial,
  NeutralToneMapping,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  Scene,
  WebGLRenderer,
} from "three";
import { BODY_SETTINGS, loadContent, type Body, type StanceId } from "@dungeonsurge/content";
import { h, replace } from "../src/dom.ts";
import type { FigureSpec } from "../src/scene/appearance.ts";
import { createFigure, type Figure } from "../src/scene/figure.ts";
import { activityOf, type Activity } from "../src/scene/idles.ts";
import { createShaft } from "../src/scene/lamplight.ts";
import { bodyOf, headOf } from "../src/scene/models/bodies.ts";
import { thrift } from "../src/scene/models/joined.ts";
import type { KitWear } from "../src/scene/models/kit.ts";
import { createFogField } from "../src/scene/shade.ts";

export interface Person {
  body: Body;
  armor: KitWear;
  fine?: boolean;
  gear?: string[];
  stance?: StanceId;
  face?: string;
  eyes?: string;
  hair?: string;
  ears?: string;
  /** Somebody with a head of their own, in the shared clothes; `own`: in theirs. */
  who?: string;
  own?: boolean;
  /** Without settings, as they are in the game. */
  asMade?: boolean;
  /** With the shapes the game has now, not the measured ones. */
  old?: boolean;
  colors?: Partial<Record<"skin" | "hair" | "eyes", string>>;
}
type Act = "stand" | "walk" | "run" | "guard" | Activity;

const { bodies } = loadContent();
const FEMALE: Body = { base: "female" };
const MALE: Body = { base: "male" };

const HEADS = {
  female: { face: "tender", eyes: "she-dewy", hair: "she-bob" },
  male: { face: "candid", eyes: "he-frank", hair: "he-swept" },
};

function specOf(p: Person): FigureSpec {
  const body = bodyOf(bodies, p.body, !p.old)!;
  const head = HEADS[p.body.base as "female" | "male"];
  const colors = {
    skin: "#e8bb96",
    hair: "#5f4030",
    eyes: "#3f86d8",
    main: "#35568f",
    trim: "#c9a24a",
    ...p.colors,
  };
  return {
    body: "human",
    scale: p.asMade ? 1 : body.scale,
    skin: colors.skin,
    colors,
    gear: p.gear ?? [],
    parts: {
      ears: p.ears ?? "round",
      face: p.face ?? head.face,
      hair: p.hair ?? head.hair,
      ...(p.who ? { who: p.who, shared: !p.own } : { eyes: p.eyes ?? head.eyes }),
      stance: p.stance ?? "ready",
      armor: p.armor,
      fine: p.fine ?? false,
      ...(p.asMade ? {} : { shape: body.shape, head: headOf(body.shape, body.scale) }),
      colors,
    },
  };
}

const renderer = new WebGLRenderer({ antialias: true, stencil: true, preserveDrawingBuffer: true });
renderer.toneMapping = NeutralToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFShadowMap;
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
const scene = new Scene();
scene.background = new Color(0x3a3747);
const camera = new PerspectiveCamera(14, 1, 0.1, 90);
const moon = new DirectionalLight(0xf0e8ff, 1.9);
moon.position.set(-3.4, 6, 5.2);
moon.castShadow = true;
moon.shadow.mapSize.set(2048, 2048);
moon.shadow.bias = -0.0022;
moon.shadow.normalBias = 0.03;
Object.assign(moon.shadow.camera, { left: -5, right: 5, top: 4, bottom: -3, near: 0.5, far: 20 });
const fire = new PointLight(0xffa860, 7, 12, 1.4);
fire.position.set(4, 2.6, 2.6);
scene.add(new HemisphereLight(0xc4c6ea, 0x7a6478, 2.0), moon, fire);
const ground = new Mesh(new PlaneGeometry(40, 40), new MeshLambertMaterial({ color: 0x5b5666 }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);
const ink = { fog: createFogField(createShaft()) };

let figures: Figure[] = [];
let coming: Figure[] | null = null;
const view = {
  act: "stand" as Act,
  turn: 0.3,
  gap: 1.15,
  /** The camera: how high it looks, how far off it is, how steeply. */
  lens: { at: 0.98, far: 11.5, pitch: 0.06 },
  walked: 0,
};

/** Asked for while others were still getting dressed: only the last of these is worth the work. */
let waiting: FigureSpec[] | null = null;
function show(people: readonly Person[]): void {
  const specs = people.map(specOf);
  if (coming) waiting = specs;
  else coming = specs.map((spec) => createFigure(spec, ink));
}
function step(seconds: number): void {
  thrift.lists = false;
  if (coming?.every((f) => f.loaded)) {
    for (const f of figures) f.dispose();
    figures = coming;
    coming = waiting?.map((spec) => createFigure(spec, ink)) ?? null;
    waiting = null;
    scene.add(...figures.map((f) => f.root));
  }
  if (view.act === "walk") view.walked += seconds * 82;
  if (view.act === "run") view.walked += seconds * 82 * 1.7;
  figures.forEach((f, i) => {
    f.update(
      {
        x: view.walked,
        y: 0,
        angle: Math.PI / 2 - view.turn,
        guard: view.act === "guard",
        free: !activityOf(view.act),
        doing: activityOf(view.act),
        mood: null,
        down: false,
      },
      seconds,
    );
    f.root.position.setX((i - (figures.length - 1) / 2) * view.gap);
  });
}
const stage = h("div", { class: "stage" }, renderer.domElement);
let fitted = [0, 0];
function aim(): void {
  const [w, t] = [stage.clientWidth || 600, stage.clientHeight || 600];
  if (fitted[0] !== w || fitted[1] !== t) {
    fitted = [w, t];
    renderer.setSize(w, t);
  }
  camera.aspect = w / t;
  const { at, far, pitch } = view.lens;
  const back =
    far * Math.max(1, (0.5 * Math.max(1, figures.length * view.gap * 0.95)) / camera.aspect);
  camera.position.set(0, at + Math.sin(pitch) * back, Math.cos(pitch) * back);
  camera.lookAt(0, at, 0);
  camera.updateProjectionMatrix();
}

let byHand = false;
const wait = h("div", { class: "wait", attrs: { role: "status" } });
stage.append(wait);
let before = performance.now();
function frame(now: number): void {
  requestAnimationFrame(frame);
  if (byHand) return;
  const seconds = Math.min(0.1, Math.max(0, now - before) / 1000);
  before = now;
  step(seconds);
  wait.textContent = coming ? "Getting dressed…" : "";
  aim();
  renderer.render(scene, camera);
}
requestAnimationFrame(frame);

// --- the panel ------------------------------------------------------------------------

const person: Person = { body: { ...FEMALE }, armor: "mannequin" };
/** The same outfit on six bodies. */
export const SIX: Body[] = [
  { ...FEMALE, height: 165, weight: -0.3 },
  FEMALE,
  { ...FEMALE, height: 172, weight: 0.75, hips: 0.4, bust: 0.3 },
  { ...MALE, height: 174, weight: -0.35 },
  { ...MALE, height: 188, muscle: 0.9, shoulders: 0.8 },
  { ...MALE, height: 176, weight: 0.95 },
];
/** One setting or several at an end of what the data allows. */
const atEnds = (base: string, ends: Partial<Record<keyof Body, "min" | "max">>): Body => {
  const { height, limits } = bodies.find((b) => b.id === base)!;
  const body: Body = { base };
  for (const [key, end] of Object.entries(ends) as Array<
    [keyof typeof limits | "height", "min" | "max"]
  >)
    body[key] = key === "height" ? height[end] : limits[key][end];
  return body;
};
const least = {
  height: "min",
  weight: "min",
  muscle: "min",
  shoulders: "min",
  waist: "min",
  hips: "min",
  bust: "min",
} as const;
const most = {
  height: "max",
  weight: "max",
  muscle: "max",
  shoulders: "max",
  waist: "max",
  hips: "max",
  bust: "max",
} as const;
const ENDS: Body[] = [
  atEnds("female", least),
  atEnds("female", { waist: "min", hips: "max", bust: "max" }),
  atEnds("female", most),
  atEnds("male", least),
  atEnds("male", { height: "max", muscle: "max", shoulders: "max", waist: "min" }),
  atEnds("male", { weight: "max", muscle: "max", shoulders: "max", waist: "max", hips: "max" }),
];
let lineUp: Body[] | null = null;
/** Which shapes: the measured ones, those the game has, or both beside each other. */
let shapes: "new" | "old" | "both" = "both";
const inShapes = (people: Person[]): Person[] =>
  people.flatMap((p) =>
    (shapes === "both" ? [true, false] : [shapes === "old"]).map((old) => ({ ...p, old })),
  );
const refresh = (): void =>
  show(
    inShapes(
      lineUp
        ? lineUp.map((body) => {
            const { armor, fine, gear, stance } = person;
            return {
              armor,
              fine: fine ?? false,
              gear: gear ?? [],
              stance: stance ?? "ready",
              body,
            };
          })
        : [person],
    ),
  );

const WEARS: Array<[string, KitWear, boolean, string[]]> = [
  ["None", "mannequin", false, []],
  ["Smock", "plain", false, []],
  ["Leather", "leather", false, ["short-sword"]],
  ["Fine leather", "leather", true, ["short-sword"]],
  ["Robe", "cloth", false, []],
  ["Fine robe", "cloth", true, []],
  ["Plate", "plate", false, ["short-sword"]],
  ["Fine plate", "plate", true, ["short-sword"]],
  ["Guild uniform", "uniform", false, []],
];
const MOVES: Array<[string, Act]> = [
  ["Stand", "stand"],
  ["Walk", "walk"],
  ["Run", "run"],
  ["Weapon out", "guard"],
  ["Fold arms", "fold-arms"],
  ["Sit", "sit"],
  ["Read", "sit-read"],
  ["Stretch", "stretch"],
];
const STANCES: StanceId[] = ["ready", "relaxed", "proud", "sly", "eager", "shy", "stern"];
const panel = h("aside", { class: "panel" });
const row = <T>(
  title: string,
  list: ReadonlyArray<[string, T]>,
  on: (v: T) => boolean,
  pick: (v: T) => void,
) => [
  h("h2", null, title),
  h(
    "div",
    { class: "choices", attrs: { role: "group", "aria-label": title } },
    list.map(([name, v]) =>
      h(
        "button",
        {
          attrs: { type: "button", "aria-pressed": String(on(v)) },
          on: {
            click: () => {
              pick(v);
              draw();
            },
          },
        },
        name,
      ),
    ),
  ),
];
const capital = (s: string): string => s[0]!.toUpperCase() + s.slice(1);

/** Face, hair and eyes, as a player chooses them at the guild's desk. */
function headRows(): HTMLElement[] {
  const base = person.body.base as "female" | "male";
  const sex = loadContent().registration.sexes.find((x) => x.id === base)!;
  const pick = (
    title: string,
    key: "face" | "hair" | "eyes",
    list: Array<{ name: string; part: string }>,
  ) =>
    row(
      title,
      list.map((x): [string, string] => [x.name, x.part]),
      (v) => (person[key] ?? HEADS[base][key]) === v,
      (v) => {
        person[key] = v;
        refresh();
      },
    );
  return [
    ...pick("Face", "face", sex.faces),
    ...pick("Hair", "hair", sex.hair),
    ...pick("Eyes", "eyes", sex.gazes),
  ];
}
const copied = h("p", { class: "note", attrs: { role: "status" } });
function settings(): string {
  const { base, ...own } = person.body;
  return [base, ...Object.entries(own).map(([k, v]) => `${k} ${v}`)].join(", ");
}

function draw(): void {
  const { body } = person;
  replace(
    panel,
    h("h1", null, "Adjustable bodies"),
    h(
      "p",
      { class: "note" },
      "A trial of body shapes measured from bones, muscles and fat. Left is the body as the game has it, right the new one, with the same settings. Drag to turn them. Nothing here changes the game.",
    ),
    ...row(
      "Shape",
      [
        ["Before and new", "both"],
        ["New", "new"],
        ["Before", "old"],
      ] as Array<[string, typeof shapes]>,
      (v) => shapes === v,
      (v) => {
        shapes = v;
        refresh();
      },
    ),
    ...row(
      "Show",
      [
        ["One", null],
        ["Six bodies", SIX],
        ["Six at the limits", ENDS],
      ] as Array<[string, Body[] | null]>,
      (v) => lineUp === v,
      (v) => {
        lineUp = v;
        refresh();
      },
    ),
    ...(lineUp
      ? []
      : [
          ...row(
            "Base",
            [
              ["Female", FEMALE],
              ["Male", MALE],
            ] as Array<[string, Body]>,
            (v) => v.base === body.base,
            (v) => {
              person.body = { ...v };
              delete person.face;
              delete person.eyes;
              delete person.hair;
              refresh();
            },
          ),
          h("h2", null, "Body"),
          ...(["height", ...BODY_SETTINGS] as const).map((key) => {
            const base = bodies.find((b) => b.id === body.base)!;
            const { min, max } = key === "height" ? base.height : base.limits[key];
            const now = () => body[key] ?? (key === "height" ? base.height.usual : 0);
            const said = () => (key === "height" ? `${now()} cm` : now().toFixed(2));
            const out = h("output", null, said());
            const input = h("input", {
              attrs: { type: "range", min, max, step: key === "height" ? 1 : 0.05, value: now() },
              on: {
                input: () => {
                  body[key] = Number(input.value);
                  out.textContent = said();
                  refresh();
                },
              },
            });
            return h("label", null, capital(key), input, out);
          }),
          h(
            "button",
            {
              attrs: { type: "button" },
              on: {
                click: () => {
                  copied.textContent = settings();
                  navigator.clipboard?.writeText(settings()).catch(() => {});
                },
              },
            },
            "Copy these settings",
          ),
          copied,
        ]),
    ...(lineUp ? [] : headRows()),
    ...row(
      "Clothes",
      WEARS.map((w) => [w[0], w] as [string, (typeof WEARS)[number]]),
      (w) => person.armor === w[1] && (person.fine ?? false) === w[2],
      ([, armor, fine, gear]) => {
        Object.assign(person, { armor, fine, gear });
        refresh();
      },
    ),
    ...row(
      "Movement",
      MOVES,
      (v) => view.act === v,
      (v) => (view.act = v),
    ),
    ...row(
      "Stance",
      STANCES.map((s) => [capital(s), s] as [string, StanceId]),
      (v) => (person.stance ?? "ready") === v,
      (v) => {
        person.stance = v;
        view.act = "stand";
        refresh();
      },
    ),
  );
}
let held: number | null = null;
stage.addEventListener("pointerdown", (e) => {
  held = e.clientX;
  stage.setPointerCapture(e.pointerId);
});
stage.addEventListener("pointermove", (e) => {
  if (held === null) return;
  view.turn += (e.clientX - held) * 0.01;
  held = e.clientX;
});
for (const end of ["pointerup", "pointercancel"] as const)
  stage.addEventListener(end, () => (held = null));
replace(document.getElementById("app")!, stage, panel);
draw();
refresh();

const hook = {
  view,
  SIX,
  FEMALE,
  MALE,
  show,
  scene,
  renderer,
  get figures() {
    return figures;
  },
  /** Waits for whoever was asked for, lets `seconds` pass and draws once. */
  async shoot(
    people: Person[],
    act: Act,
    seconds: number,
    turn: number,
    lens = view.lens,
    gap = 1.15,
  ) {
    byHand = true;
    Object.assign(view, { act, turn, gap, lens });
    let seed = 9;
    Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    show(people);
    do {
      step(1 / 60);
      await new Promise((r) => setTimeout(r, 30));
    } while (coming);
    if (figures.some((f) => !f.root.getObjectByName("neck")))
      throw new Error("somebody's files are missing");
    for (let i = 0; i < seconds * 60; i++) step(1 / 60);
    aim();
    renderer.render(scene, camera);
  },
};
export type BodiesHook = typeof hook;
Object.assign(window, { bodies: hook });
