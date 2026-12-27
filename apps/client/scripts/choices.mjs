/**
 * Photographs the little pictures of the registration form: every hairstyle, face and pair of eyes of `registration.json`,
 * as `public/heroes/pictures/<part>.webp`. Run it again when one of them has changed (`tools/kit/build.py heroes`).
 *
 *   node scripts/choices.mjs [part ...]
 *
 * All are taken of the same skin, hair and eyes, so that only what is chosen differs.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { createServer } from "vite";

const { sexes } = JSON.parse(
  readFileSync(new URL("../../../packages/content/data/registration.json", import.meta.url)),
);
const only = process.argv.slice(2);
const folder = new URL("../public/heroes/pictures/", import.meta.url);
mkdirSync(folder, { recursive: true });
/** Hair from a little to the side, faces near, of the eyes only the two of them. `cut`: how much more is drawn than kept, for a camera that stands further off. */
const LENS = {
  hair: { size: [144, 144], turn: 0.2, cut: 1, lens: { at: 1.84, far: 1.95, pitch: 0.05 } },
  face: { size: [144, 144], turn: -0.32, cut: 1.6, lens: { at: 1.815, far: 1.75, pitch: 0.02 } },
  eyes: { size: [176, 80], turn: -0.5, cut: 3.6, lens: { at: 1.868, far: 1.25, pitch: 0.02 } },
};
const shots = sexes.flatMap(({ hair, faces, gazes }) => {
  // Faces with the shortest hair, which hides least.
  const short = hair.find((h) => /cropped|pixie/.test(h.part)).part;
  const eyesOf = (face) => gazes.find((g) => g.id === face.gaze).part;
  const [plain] = faces;
  const own = { hair: short, face: plain.part, eyes: eyesOf(plain) };
  return [
    ...hair.map(({ part }) => ({ name: part, kind: "hair", parts: { ...own, hair: part } })),
    ...faces.map((f) => ({
      name: f.part,
      kind: "face",
      parts: { ...own, face: f.part, eyes: eyesOf(f) },
    })),
    ...gazes.map(({ part }) => ({ name: part, kind: "eyes", parts: { ...own, eyes: part } })),
  ];
});

const server = await createServer({
  root: fileURLToPath(new URL("..", import.meta.url)),
  logLevel: "error",
  server: { host: "127.0.0.1", port: 5191, hmr: false, watch: null },
});
await server.listen();
const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: ["--no-sandbox", "--ignore-gpu-blocklist", "--enable-unsafe-swiftshader"],
});

/** Runs in the page. */
async function shoot([parts, { size, turn, cut, lens }]) {
  const { view, look } = window.__ds.wardrobe;
  let seed = 9;
  Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const skin = "#f0c4a2";
  const colors = { ...look.colors, skin, hair: "#7a4e34", eyes: "#3f86d8", main: "#b8ad94" };
  view.backdrop = "#c3cfd4";
  view.show({
    body: "human",
    scale: 1,
    skin,
    colors: { main: colors.main, trim: colors.trim },
    gear: [],
    parts: { ...look, armor: "plain", ears: "round", ...parts, colors, close: false },
  });
  view.draw(1);
  while (!view.ready) await new Promise((r) => setTimeout(r, 30));
  const [w, h] = size.map((n) => n * cut);
  Object.assign(view.canvas.parentElement.style, {
    width: `${w}px`,
    height: `${h}px`,
    flex: "none",
  });
  Object.assign(view, { turn, lens, act: "stand", mood: null });
  // The clock of the page draws too, and only that fits the canvas to its box.
  await new Promise((r) => setTimeout(r, 120));
  view.draw(120);
  const small = document.createElement("canvas");
  [small.width, small.height] = size;
  const pen = small.getContext("2d");
  pen.imageSmoothingQuality = "high";
  pen.drawImage(view.canvas, (small.width - w) / 2, (small.height - h) / 2, w, h);
  return small.toDataURL("image/webp", 0.86);
}

try {
  const page = await browser.newPage({
    viewport: { width: 1000, height: 800 },
    deviceScaleFactor: 2,
  });
  page.on("pageerror", (e) => console.error(String(e)));
  await page.goto(server.resolvedUrls.local[0]);
  await page.locator("#workshop").click();
  await page.locator("#wardrobe").click();
  await page.waitForFunction(() => window.__ds?.wardrobe?.view);
  for (const { name, kind, parts } of shots) {
    if (only.length > 0 && !only.includes(name)) continue;
    const url = await page.evaluate(shoot, [parts, LENS[kind]]);
    const bytes = Buffer.from(url.slice(url.indexOf(",") + 1), "base64");
    writeFileSync(new URL(`${name}.webp`, folder), bytes);
    console.log(`${name}: ${bytes.length} bytes`);
  }
} finally {
  await browser.close();
  await server.close();
}
