/**
 * The clothes of people who wear what others wear too: a file for each set of armour (`clothesFile`). When one can't be had, they
 * keep on what they wore before, and the game goes on.
 */
import { clothesFile, clothesParts, pickParts, type KitLook } from "./kit.ts";

export interface Wardrobe {
  /** What they wear in the end. */
  look: KitLook;
  /** Null where the clothes come with the body. */
  file: ArrayBuffer | null;
  /** They were to wear something else. */
  lacking: boolean;
}

/** What people had on when they were last seen: whoever they are, but for their clothes, and those. */
const lastWorn = new Map<string, Pick<KitLook, "armor" | "fine">>();
const wearer = ({ armor: _, fine: __, strap: ___, ...one }: KitLook): string => JSON.stringify(one);

/** The clothes for a look. `get` fetches a file by its name. */
export async function wardrobeOf(
  asked: KitLook,
  get: (name: string) => Promise<ArrayBuffer>,
): Promise<Wardrobe> {
  const who = wearer(asked);
  // At the worst what everybody has: it comes with the body.
  const plain = { ...asked, armor: "plain" as const, fine: false };
  for (const look of [asked, { ...plain, ...lastWorn.get(who) }]) {
    const name = clothesFile(look);
    try {
      const file = name ? pickParts(await get(name), clothesParts(look)) : null;
      if (look === asked && !look.who) lastWorn.set(who, { armor: look.armor, fine: look.fine });
      return { look, file, lacking: look !== asked };
    } catch (problem) {
      console.warn("Clothes not loaded: the old ones stay on.", problem);
    }
  }
  return { look: plain, file: null, lacking: true };
}
