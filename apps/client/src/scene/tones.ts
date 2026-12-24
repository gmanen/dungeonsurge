/** The colours of light and dark that a biome brings (its `look` in biomes.json), as every shader of a place reads them. */
import type { Biome, Light } from "@dungeonsurge/content";
import { Color, Vector3, type IUniform } from "three";

export type Tones = Readonly<
  Record<
    | "uHot"
    | "uLamp"
    | "uFaint"
    | "uEmbers"
    | "uCaps"
    | "uPale"
    | "uBounce"
    | "uDust"
    | "uNightUp"
    | "uNightSide"
    | "uHaze"
    | "uMemory"
    | "uBlocks",
    IUniform<Vector3>
  >
>;

/** All black until the first place is built. */
export function createTones(): Tones {
  const black = () => ({ value: new Vector3() });
  return {
    uHot: black(),
    uLamp: black(),
    uFaint: black(),
    uEmbers: black(),
    uCaps: black(),
    uPale: black(),
    uBounce: black(),
    uDust: black(),
    uNightUp: black(),
    uNightSide: black(),
    uHaze: black(),
    uMemory: black(),
    uBlocks: black(),
  };
}

const set = ({ value }: IUniform<Vector3>, { red, green, blue }: Light): void =>
  void value.set(red, green, blue);

/** The usual colour of a block in a wall, as `layWall` (masonry.ts) paints them. */
export function blockTone({ wallColor, look }: Pick<Biome, "wallColor" | "look">): Color {
  const { tints } = look.wall;
  const sum = tints.reduce((all, tint) => all.add(new Color(tint)), new Color(0, 0, 0));
  return sum.multiply(new Color(wallColor)).multiplyScalar(0.94 / tints.length);
}

export function setTones(tones: Tones, biome: Pick<Biome, "wallColor" | "look">): void {
  const { light, dark } = biome.look;
  set(tones.uHot, light.hot);
  set(tones.uLamp, light.lamp);
  set(tones.uFaint, light.faint);
  set(tones.uEmbers, light.embers);
  set(tones.uCaps, light.caps);
  set(tones.uPale, light.shaft);
  set(tones.uBounce, light.bounce);
  set(tones.uDust, light.dust);
  set(tones.uNightUp, dark.up);
  set(tones.uNightSide, dark.side);
  set(tones.uHaze, dark.haze);
  set(tones.uMemory, dark.memory);
  const { r, g, b } = blockTone(biome);
  tones.uBlocks.value.set(r, g, b);
}
