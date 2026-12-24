/** What a browser too old for the game's files leaves out. The game goes on without it, and says so. */

/** One grey pixel. */
const AVIF =
  "AAAAHGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZgAAAOltZXRhAAAAAAAAACFoZGxyAAAAAAAAAABwaWN0AAAAAAAAAAAAAAAAAAAAAA5waXRtAAAAAAABAAAAHmlsb2MAAAAARAAAAQABAAAAAQAAAQ0AAAAYAAAAKGlpbmYAAAAAAAEAAAAaaW5mZQIAAAAAAQAAYXYwMUNvbG9yAAAAAGhpcHJwAAAASWlwY28AAAAUaXNwZQAAAAAAAAABAAAAAQAAAA5waXhpAAAAAAEIAAAADGF2MUOBABwAAAAAE2NvbHJuY2x4AAEADQAGgAAAABdpcG1hAAAAAAAAAAEAAQQBAoMEAAAAIG1kYXQSAAoHGAAGmAhoNTILGUYhh55oAJBA2aA=";

async function readsAvif(): Promise<boolean> {
  try {
    const bytes = Uint8Array.from(atob(AVIF), (c) => c.charCodeAt(0));
    (await createImageBitmap(new Blob([bytes], { type: "image/avif" }))).close();
    return true;
  } catch {
    return false;
  }
}

/** A sentence for the start screen, or none. */
export async function oldBrowser(): Promise<string[]> {
  const missing = [
    ...(typeof DecompressionStream === "undefined"
      ? [
          "the new characters and monsters are replaced by simpler ones",
          "some furniture is missing, and plain boxes stand where it blocks the way",
        ]
      : []),
    ...((await readsAvif()) ? [] : ["stone and wood have no detail"]),
  ];
  if (missing.length === 0) return [];
  return [
    `This browser is too old to show everything: ${missing.join("; ")}. Update it to see the whole dungeon (on an iPhone, iOS 16.4 or later).`,
  ];
}
