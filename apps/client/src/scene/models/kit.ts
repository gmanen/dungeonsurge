/**
 * Swappable characters: one file (`public/characters/people.glb`, built by
 * `tools/kit/build.py`) holds one skeleton and many parts: a head, ears,
 * faces, hairstyles and outfits. A character shows a few of them, dyed in its
 * own colours. The file is a VRM like the characters made in VRoid Studio, so
 * `character.ts` moves both the same way.
 */
import type { StanceId } from "@dungeonsurge/content";
import { CanvasTexture, SRGBColorSpace, type MeshStandardMaterial } from "three";

export const KIT_FILE = "people";

export const KIT_HAIR = ["tousled", "spiky", "ponytail", "flowing", "bob"] as const;
export const KIT_FACES = ["calm", "bright", "stern"] as const;
export const KIT_EARS = ["round", "pointed"] as const;
export const KIT_ARMOR = ["plain", "cloth", "leather", "plate"] as const;
export type KitArmor = (typeof KIT_ARMOR)[number];
/** What the people of the town wear besides: "town:apron" is the shirt under an apron, "town:housework" the skirt under one. */
export const KIT_TOWN = ["town:shirt", "town:apron", "town:skirt", "town:housework"] as const;
export type KitWear = KitArmor | (typeof KIT_TOWN)[number];

/** The end of the name of a face with closed eyes. */
export const SHUT = ":shut";
/** The same for eyes on their way to being closed: not every file has it. */
export const HALF = ":half";
/** What is painted over mouth and nose for eyes that look from the side: "side:<who>" while the mouth is closed, and this for open ones. */
export const OPEN = ":open";
/** What a face may show besides its everyday look, where the file has it: the end of its name. */
export const MOODS = ["effort", "hurt", "pleased", "surprised", "worried"] as const;
/** The ones a fight brings out: every character drawn on their own has these. The others come with eyes drawn in depth. */
export const FIGHT_MOODS = ["effort", "hurt", "pleased"] as const satisfies readonly Mood[];
export type Mood = (typeof MOODS)[number];

export interface KitLook {
  /** A character drawn on their own: the parts come from the file of this name, whatever they wear. */
  who?: string | undefined;
  /** How they stand at rest (`stances.ts`). */
  stance?: StanceId | undefined;
  /**
   * With the head for close-ups, where the character has one: finer hair, larger faces, eyes that move. Its file is fetched only
   * for this. Whoever shows a dialogue or a portrait asks for it, never the distance.
   */
  close?: boolean | undefined;
  hair: string;
  face: string;
  ears: string;
  armor: KitWear;
  /** The fine version of the armour, worn from the rarities the data marks. */
  fine: boolean;
  /** What the dyes of the parts stand for. */
  colors: Readonly<
    Record<"skin" | "hair" | "eyes" | "main" | "trim", string> & {
      legs?: string | undefined;
      boots?: string | undefined;
    }
  >;
}

/** The names of the other faces a character on its own may have (`MOODS`): not every file has them. */
export const moodParts = (look: KitLook): string[] =>
  look.who
    ? [
        ...[HALF, ...MOODS.map((mood) => `:${mood}`)].map((end) => `face:${look.who}${end}`),
        ...["", OPEN, ":worried"].map((end) => `side:${look.who}${end}`),
      ]
    : [];

/** A monster from a file of its kind, which holds a body, a face and what each of them wears. */
export interface CreatureLook {
  file: string;
  wears: string;
  colors: KitLook["colors"];
}

/** The parts of a creature; `named`: all its file has. */
export const creatureParts = (look: CreatureLook, named: readonly string[]): string[] =>
  named.filter((n) => !n.startsWith("outfit:") || n === `outfit:${look.wears}`);

/** The names in the file of the parts a look shows. */
export function kitParts(look: KitLook): string[] {
  if (look.who)
    return [
      "body",
      `ears:${look.ears}`,
      `face:${look.who}`,
      `face:${look.who}${SHUT}`,
      `hair:${look.who}`,
      `outfit:${look.who}`,
    ];
  const outfit =
    look.armor === "plain" || look.armor.startsWith("town:")
      ? look.armor
      : `${look.armor}:${look.fine ? "rare" : "common"}`;
  return [
    "body",
    `ears:${look.ears}`,
    `face:${look.face}`,
    `face:${look.face}${SHUT}`,
    `hair:${look.hair}`,
    `outfit:${outfit}`,
  ];
}

interface KitJson {
  scenes: Array<{ nodes: number[] }>;
  nodes: Array<{ name: string; mesh?: number }>;
  extensions: { VRMC_springBone: { springs: Array<{ name: string }> } };
}

/** The parts' names in a kit file. */
export function partNames(file: ArrayBuffer): string[] {
  return readJson(file).json.nodes.flatMap((n) => (n.mesh === undefined ? [] : [n.name]));
}

function readJson(file: ArrayBuffer): { json: KitJson; end: number } {
  const length = new DataView(file).getUint32(12, true);
  const text = new TextDecoder().decode(new Uint8Array(file, 20, length));
  return { json: JSON.parse(text) as KitJson, end: 20 + length };
}

/**
 * The same file with only these parts in its scene: the loader then reads nothing of the others. `swinging`: the parts whose
 * chains swing, if not the same.
 */
export function pickParts(
  file: ArrayBuffer,
  wanted: readonly string[],
  swinging = wanted,
): ArrayBuffer {
  const { json, end } = readJson(file);
  const missing = wanted.filter((name) => !json.nodes.some((n) => n.name === name));
  if (missing.length > 0) throw new Error(`no such character parts: ${missing.join(", ")}`);
  for (const scene of json.scenes)
    scene.nodes = scene.nodes.filter((i) => {
      const node = json.nodes[i];
      return node?.mesh === undefined || wanted.includes(node.name);
    });
  const swing = json.extensions.VRMC_springBone;
  swing.springs = swing.springs.filter((s) => swinging.includes(s.name));
  const text = new TextEncoder().encode(JSON.stringify(json));
  const length = Math.ceil(text.length / 4) * 4;
  const out = new Uint8Array(20 + length + file.byteLength - end);
  out.set(new Uint8Array(file, 0, 12));
  out.fill(0x20, 20, 20 + length);
  out.set(text, 20);
  out.set(new Uint8Array(file, end), 20 + length);
  const view = new DataView(out.buffer);
  view.setUint32(8, out.length, true);
  view.setUint32(12, length, true);
  view.setUint32(16, 0x4e4f534a, true); // "JSON"
  return out.buffer;
}

type Rgb = readonly [number, number, number];
const rgb = (color: string): Rgb =>
  [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)) as unknown as Rgb;

/** This shade of grey in a part's picture is the dye itself; darker is shadow, lighter goes to white. */
const FULL = 200;
/** How much of the alpha says "metal": more would cut holes. */
export const METAL = 0.4;
/** From the deepest to the highest that a part's relief shows, in metres (`HIGHEST` in tools/kit/mesh.py). */
export const RELIEF = 0.006;
/** Trousers and boots, for looks that name no colour for theirs. */
const LEGS = "#5a5049";
const BOOTS = "#46332a";
/** Outfits have two dyes more than a mask has colours: they are where two of its colours meet, both at least this much. */
const PAIR = 160;
/** Shadows lean to violet, as the scene's do. */
const LEAN: Rgb = [1.05, 1.22, 0.92];
/** Those on skin stay red, as the shader's do (cel.ts). */
const SKIN_LEAN: Rgb = [0.3, 1.05, 1];

/**
 * Fills in a part's dyes: its mask (in the place of the emissive picture)
 * says how much of which dye each point takes, `userData.dyes` which colour
 * of the character each dye is.
 */
export function dye(material: MeshStandardMaterial, look: KitLook | CreatureLook): void {
  const { map, emissiveMap: mask } = material;
  const dyes = material.userData.dyes as Array<keyof KitLook["colors"]> | undefined;
  if (!map || !mask || !dyes) return;
  const picture = map.image as ImageBitmap;
  const canvas = document.createElement("canvas");
  const { width, height } = picture;
  canvas.width = width;
  canvas.height = height;
  const pen = canvas.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
  pen.drawImage(mask.image as ImageBitmap, 0, 0, width, height);
  const share = pen.getImageData(0, 0, width, height).data;
  pen.clearRect(0, 0, width, height);
  pen.drawImage(picture, 0, 0);
  const image = pen.getImageData(0, 0, width, height);
  const { data } = image;

  // Every shade of every dye, worked out once.
  const rampOf = (name: keyof KitLook["colors"]): Uint8ClampedArray => {
    const color = rgb(look.colors[name] ?? (name === "legs" ? LEGS : BOOTS));
    const lean = name === "skin" && !("file" in look) ? SKIN_LEAN : LEAN;
    const ramp = new Uint8ClampedArray(256 * 3);
    for (let v = 0; v < 256; v++)
      for (let c = 0; c < 3; c++) {
        const full = color[c] as number;
        ramp[v * 3 + c] =
          v <= FULL
            ? full * (v / FULL) ** (lean[c] as number)
            : full + (255 - full) * ((v - FULL) / (255 - FULL)) * 0.8;
      }
    return ramp;
  };
  const ramps = dyes.map(rampOf);
  const legs = dyes.includes("main") ? rampOf("legs") : null;
  const boots = dyes.includes("main") ? rampOf("boots") : null;
  for (let i = 0; i < data.length; i += 4) {
    // Where the mask is see-through the paint is metal: the shader (cel.ts) reads it from the picture's alpha.
    const metal = 1 - (share[i + 3] as number) / 255;
    if (metal > 0) data[i + 3] = (data[i + 3] as number) * (1 - metal * METAL);
    const [r, g, b] = [share[i] as number, share[i + 1] as number, share[i + 2] as number];
    const pair = g > PAIR ? (r > PAIR ? legs : b > PAIR ? boots : null) : null;
    if (pair) {
      const v = (data[i + 1] as number) * 3;
      for (let c = 0; c < 3; c++) data[i + c] = pair[v + c] as number;
      continue;
    }
    // Where two dyes meet, each colours its share: grey left between them would show as a pale line.
    let sum = 0;
    for (let d = 0; d < ramps.length; d++) sum += share[i + d] as number;
    if (sum < 5) continue;
    const whole = Math.max(255, sum);
    const v = (data[i + 1] as number) * 3;
    for (let c = 0; c < 3; c++) {
      let mixed = (data[i + c] as number) * (1 - sum / whole);
      for (let d = 0; d < ramps.length; d++)
        mixed += (ramps[d]?.[v + c] as number) * ((share[i + d] as number) / whole);
      data[i + c] = mixed;
    }
  }
  pen.putImageData(image, 0, 0);
  const texture = new CanvasTexture(canvas);
  texture.flipY = false;
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  map.dispose();
  mask.dispose();
  material.map = texture;
  material.emissiveMap = null;
}
