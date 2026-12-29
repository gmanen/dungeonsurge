/**
 * Swappable characters: one file (`public/characters/people.glb`, built by
 * `tools/kit/build.py`) holds one skeleton and many parts: a head, ears,
 * faces, hair and the clothes of the town and of a beginner. Each set of armour
 * is a file of its own (`public/clothes`), fetched for whoever wears it. A
 * character shows a few of the parts, dyed in its own colours. The file is a VRM like the characters made in VRoid Studio, so
 * `character.ts` moves both the same way.
 */
import type { Gait, StanceId } from "@dungeonsurge/content";
import { CanvasTexture, SRGBColorSpace, type MeshStandardMaterial } from "three";
import type { BodyShape } from "./bodies.ts";
import type { KitBuild } from "./builds.ts";
import { dyeOnChip } from "./dyer.ts";

export const KIT_FILE = "people";

export const KIT_ARMOR = ["plain", "cloth", "leather", "plate"] as const;
export type KitArmor = (typeof KIT_ARMOR)[number];
/** What the people of the town wear besides: "town:apron" is the shirt under an apron, "town:housework" the skirt under one, the last three have the colours of a guild. */
export const KIT_TOWN = [
  "town:shirt",
  "town:apron",
  "town:skirt",
  "town:housework",
  "town:tunic",
  "town:jerkin",
  "town:guard",
] as const;
export type KitWear = KitArmor | (typeof KIT_TOWN)[number] | (typeof KIT_ALONE)[number];

/** Clothes in a file of their own that come in one version only. The mannequin's are for trying bodies out. */
export const KIT_ALONE = ["mannequin", "uniform"] as const;
/** The clothes that bring the skin of the whole body along, up to the jaw: the neck that comes with a head stays hidden below it. */
export const WHOLE_SKIN = "outfit:mannequin";
const alone = (armor: KitWear): boolean => (KIT_ALONE as readonly string[]).includes(armor);

/** The heads in the file (`tools/kit/crowd.py`), of people met in the street: the name of the face brings ears and hair of its own. */
export const KIT_CROWD = ["elder", "granny", "heavy", "matron", "lad", "lass"] as const;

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
/** The mouths of somebody who speaks: "talk:<who>:<shape>", in the files for close-ups (`TALK` in tools/kit/faces.py). */
export const SHAPES = ["small", "wide", "round"] as const;
export type Shape = (typeof SHAPES)[number];

export interface KitLook {
  /** A character drawn on their own: the parts come from the file of this name, whatever they wear. */
  who?: string | undefined;
  /** The kind of eyes of somebody the player made: their head is put together from files of its own (`heroes.ts`). */
  eyes?: string | undefined;
  /** How they stand at rest (`stances.ts`). */
  stance?: StanceId | undefined;
  /** How they run, and how far their hem trails. */
  gait?: Gait | undefined;
  /**
   * With the head for close-ups, where the character has one: finer hair, larger faces, eyes that move. Its file is fetched only
   * for this. Whoever shows a dialogue or a portrait asks for it, never the distance.
   */
  close?: boolean | undefined;
  /** Painted at half the size, a quarter of the memory: for the many who are only ever seen in passing. */
  passing?: boolean | undefined;
  /** Another build than the usual one: `builds.ts`. */
  build?: KitBuild | undefined;
  /** A body with settings of its own, in place of a build (`bodies.ts`). */
  shape?: BodyShape | undefined;
  /** How large the head of that body is, beside the usual. */
  head?: number | undefined;
  /** Somebody drawn on their own who wears clothes that others wear too, not those of their own file. */
  shared?: boolean | undefined;
  hair: string;
  face: string;
  ears: string;
  armor: KitWear;
  /** The fine version of the armour, worn from the rarities the data marks. */
  fine: boolean;
  /** Something hangs on their back: they wear the strap that carries it. */
  strap?: boolean | undefined;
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
        ...SHAPES.map((shape) => `talk:${look.who}:${shape}`),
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

/** The file with the set of armour a look wears. Null where the clothes are in the file of the body. */
export const clothesFile = ({ who, shared, armor, fine }: KitLook): string | null =>
  (who && !shared) || armor === "plain" || armor.startsWith("town:")
    ? null
    : alone(armor)
      ? armor
      : `${armor}-${fine ? "rare" : "common"}`;

export const clothesUrl = (file: string): string => `./clothes/${file}.glb`;

/** The names of the clothes a look wears, in whichever file they are. */
export const clothesParts = (look: KitLook): string[] => [worn(look), ...strap(look)];

/** The names in the file of the body of the parts a look shows. */
export function kitParts(look: KitLook): string[] {
  const clothes = clothesFile(look) ? [] : clothesParts(look);
  if (look.eyes && !look.who) return clothes;
  if (look.who)
    return [
      "body",
      `ears:${look.ears}`,
      `face:${look.who}`,
      `face:${look.who}${SHUT}`,
      `hair:${look.who}`,
      ...(look.shared ? clothes : [`outfit:${look.who}`]),
    ];
  return [
    ...["body", "ears", "face", "hair"].map((part) => `${part}:${look.face}`),
    `face:${look.face}${SHUT}`,
    ...clothes,
  ];
}

/** The part with the clothes of whoever wears the shared ones. */
function worn({ armor, fine }: KitLook): string {
  const shared = armor === "plain" || alone(armor) || armor.startsWith("town:");
  return `outfit:${shared ? armor : `${armor}:${fine ? "rare" : "common"}`}`;
}

/** The clothes that have a strap made for them (`STRAPS` in tools/kit/outfits.py). */
const STRAPPED: readonly string[] = [
  "outfit:plain",
  "outfit:cloth:common",
  "outfit:cloth:rare",
  "outfit:leather:common",
  "outfit:leather:rare",
  "outfit:plate:common",
  "outfit:plate:rare",
];
function strap(look: KitLook): string[] {
  const over = worn(look);
  return look.strap && STRAPPED.includes(over) ? [over.replace("outfit:", "outfit:strap:")] : [];
}

interface KitJson {
  scenes: Array<{ nodes: number[] }>;
  nodes: Array<{ name: string; mesh?: number; skin?: number }>;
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
  // The library for figures reads every node of the file, in the scene or not.
  for (const node of json.nodes)
    if (node.mesh !== undefined && !wanted.includes(node.name)) {
      delete node.mesh;
      delete node.skin;
    }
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
/** On dark skin a red line hardly shows: the darker the skin, the more its lines go towards black. */
const skinLean = ([r, g, b]: Rgb): Rgb => {
  const light = (0.3 * r + 0.59 * g + 0.11 * b) / 255;
  const dark = Math.min(1, Math.max(0, (0.56 - light) / 0.2));
  return [SKIN_LEAN[0] + 0.9 * dark, SKIN_LEAN[1] + 0.5 * dark, SKIN_LEAN[2] + 0.3 * dark];
};

/** Fine black knitting, seen from nearby. */
const KNITTING: Rgb = [27, 24, 30];
/**
 * What black tights look like on this skin, for each shade of their paint: the lighter it is, the more skin shows.
 * Unlike the shadows on bare skin it does not turn red.
 */
function sheerOf(skin: Rgb): Uint8ClampedArray {
  const ramp = new Uint8ClampedArray(256 * 3);
  for (let v = 0; v < 256; v++) {
    const share = Math.min(1, v / FULL);
    for (let c = 0; c < 3; c++)
      ramp[v * 3 + c] = (KNITTING[c] as number) * (1 - share) + (skin[c] as number) * share;
  }
  return ramp;
}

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
  // Every shade of every dye, worked out once.
  const rampOf = (name: keyof KitLook["colors"]): Uint8ClampedArray => {
    const color = rgb(look.colors[name] ?? (name === "legs" ? LEGS : BOOTS));
    const lean = name === "skin" && !("file" in look) ? skinLean(color) : LEAN;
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
  const legs = material.userData.sheer
    ? sheerOf(rgb(look.colors.skin))
    : dyes.includes("main")
      ? rampOf("legs")
      : null;
  const boots = dyes.includes("main") ? rampOf("boots") : null;
  const how = { ramps, legs, boots, pair: PAIR, metal: METAL };
  const canvas = dyeOnChip({ picture, mask: mask.image as ImageBitmap, ...how }) ?? dyeByHand();
  const texture = new CanvasTexture(canvas);
  texture.flipY = false;
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  map.dispose();
  mask.dispose();
  material.map = texture;
  material.emissiveMap = null;

  /** The same where the graphics chip cannot. */
  function dyeByHand(): HTMLCanvasElement {
    const canvas = document.createElement("canvas");
    const { width, height } = picture;
    canvas.width = width;
    canvas.height = height;
    const pen = canvas.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
    pen.drawImage(mask!.image as ImageBitmap, 0, 0, width, height);
    const share = new Uint32Array(pen.getImageData(0, 0, width, height).data.buffer);
    pen.clearRect(0, 0, width, height);
    pen.drawImage(picture, 0, 0);
    const image = pen.getImageData(0, 0, width, height);
    const { data } = image;
    const painted = new Uint32Array(data.buffer);

    // A mask has three colours. One that dyes nothing counts for nothing.
    const none = new Uint8ClampedArray(256 * 3);
    const [first = none, second = none, third = none] = ramps;
    const [a, b, c] = [0, 1, 2].map((d) => (d < ramps.length ? 1 : 0)) as [number, number, number];
    // Millions of points for everybody who comes on stage, while the page waits. So the mask is read a point at a time,
    // and what follows from it is worked out only where it changes: it is the same over wide areas.
    let last = -1;
    let metal = 0;
    let only: Uint8ClampedArray | null = null;
    let dyed = false;
    let [kept, ofFirst, ofSecond, ofThird] = [0, 0, 0, 0];
    for (let p = 0, i = 0; p < share.length; p++, i += 4) {
      // Nothing is painted here: a good third of every picture.
      if (painted[p] === 0) continue;
      const point = share[p] as number;
      if (point !== last) {
        last = point;
        const [red, green, blue] = [point & 255, (point >> 8) & 255, (point >> 16) & 255];
        // Where the mask is see-through the paint is metal: the shader (cel.ts) reads it from the picture's alpha.
        metal = 1 - (point >>> 24) / 255;
        only = green > PAIR ? (red > PAIR ? legs : blue > PAIR ? boots : null) : null;
        // Where two dyes meet, each colours its share: grey left between them would show as a pale line.
        const sum = red * a + green * b + blue * c;
        const whole = Math.max(255, sum);
        kept = 1 - sum / whole;
        ofFirst = (red * a) / whole;
        ofSecond = (green * b) / whole;
        ofThird = (blue * c) / whole;
        dyed = sum >= 5;
        if (!only)
          only = ofFirst === 1 ? first : ofSecond === 1 ? second : ofThird === 1 ? third : null;
      }
      if (metal > 0) data[i + 3] = (data[i + 3] as number) * (1 - metal * METAL);
      if (!only && !dyed) continue;
      const v = (data[i + 1] as number) * 3;
      if (only) {
        data[i] = only[v] as number;
        data[i + 1] = only[v + 1] as number;
        data[i + 2] = only[v + 2] as number;
        continue;
      }
      for (let k = 0; k < 3; k++) {
        const mixed = (data[i + k] as number) * kept + (first[v + k] as number) * ofFirst;
        data[i + k] =
          mixed + (second[v + k] as number) * ofSecond + (third[v + k] as number) * ofThird;
      }
    }
    pen.putImageData(image, 0, 0);
    return canvas;
  }
}
