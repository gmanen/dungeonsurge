/**
 * Photographs companions in the character test, for the picture sheets of `tools/kit/sheets.py`.
 *
 *   node scripts/photograph.mjs <folder> < plan.json
 *
 * The plan is a list of
 *   { who, name, turns, act, mood, close, lens, size, frames }    one picture a turn: `<name>-<turn's number>.png`
 *   { who, name, turn, acts: [[act, frames], ...], lens, size }   a film at 30 a second: `<name>-<000>.jpg`
 *   { page, name, size, scale }                                   a view of the look page (`/look/?...`): `<name>.png`
 * `turns` are radians, 0 facing the camera. It starts the development server and the Chrome of this machine itself.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { createServer } from "vite";

const folder = resolve(process.argv[2] ?? ".");
const plan = JSON.parse(readFileSync(0, "utf8"));
const people = JSON.parse(
  readFileSync(new URL("../../../packages/content/data/companions.json", import.meta.url), "utf8"),
);
const save = (name, url) =>
  writeFileSync(join(folder, name), Buffer.from(url.slice(url.indexOf(",") + 1), "base64"));

const server = await createServer({
  root: fileURLToPath(new URL("..", import.meta.url)),
  logLevel: "error",
  // Nobody edits while it runs.
  server: { host: "127.0.0.1", port: 5190, hmr: false, watch: null },
});
await server.listen();
const origin = server.resolvedUrls.local[0];
const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: [
    "--no-sandbox",
    "--ignore-gpu-blocklist",
    "--enable-unsafe-swiftshader",
    ...(process.platform === "win32" ? ["--use-angle=d3d11"] : []),
  ],
});
const problems = [];

/** Runs in the page: puts somebody on the stone and takes the pictures. */
async function shoot([appearance, shot]) {
  const { view, look } = window.__ds.wardrobe;
  // Glances, blinks and swings start alike in every picture, so that two sheets can be compared.
  let seed = 9;
  Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const colors = {
    ...look.colors,
    skin: appearance.skin,
    hair: appearance.hairColor,
    eyes: appearance.eyes,
  };
  const parts = { ...look, armor: "cloth", fine: true, ...appearance.parts, colors };
  parts.close = !!shot.close;
  view.show({
    body: "human",
    scale: 1,
    skin: appearance.skin,
    colors: { main: colors.main, trim: colors.trim },
    gear: [],
    parts,
  });
  view.draw(1);
  while (!view.ready) await new Promise((r) => setTimeout(r, 30));
  const [w, h] = shot.size;
  Object.assign(view.canvas.parentElement.style, {
    width: `${w}px`,
    height: `${h}px`,
    flex: "none",
  });
  view.shot = "body";
  view.lens = shot.lens;
  view.mood = shot.mood ?? null;
  // The canvas takes its new size with the next frame.
  const sized = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const out = [];
  if (shot.acts) {
    view.turn = shot.turn;
    view.act = shot.acts[0][0];
    await sized();
    view.draw(120);
    for (const [act, frames] of shot.acts) {
      view.act = act;
      for (let i = 0; i < frames; i++) {
        view.draw(2);
        out.push(view.canvas.toDataURL("image/jpeg", 0.95));
      }
    }
  } else {
    view.act = shot.act ?? "stand";
    for (const turn of shot.turns) {
      view.turn = turn;
      await sized();
      // Long enough for hair and cloth to come to rest.
      view.draw(shot.frames ?? 150);
      out.push(view.canvas.toDataURL());
    }
  }
  return out;
}

try {
  let stone = null;
  for (const shot of plan) {
    if (shot.page !== undefined) {
      const [width, height] = shot.size;
      const page = await browser.newPage({
        viewport: { width, height },
        deviceScaleFactor: shot.scale ?? 1,
      });
      page.on("pageerror", (e) => problems.push(String(e)));
      await page.goto(`${origin}look/?quality=0&${shot.page}`);
      await page.waitForFunction(() => globalThis.lookReady, null, { timeout: 120_000 });
      await page.waitForTimeout(900);
      await page.screenshot({ path: join(folder, `${shot.name}.png`) });
      await page.close();
      continue;
    }
    if (!stone) {
      stone = await browser.newPage({ viewport: { width: 1500, height: 1200 } });
      stone.on("pageerror", (e) => problems.push(String(e)));
      await stone.goto(origin, { waitUntil: "domcontentloaded" });
      await stone.locator("#workshop").click({ timeout: 60_000 });
      await stone.locator("#wardrobe").click();
      await stone.waitForFunction(() => window.__ds?.wardrobe?.view.ready, null, {
        timeout: 60_000,
      });
    }
    const person = people.find((one) => one.id === shot.who);
    if (!person) throw new Error(`nobody is called ${shot.who}`);
    const urls = await stone.evaluate(shoot, [person.appearance, shot]);
    urls.forEach((url, i) =>
      save(
        shot.acts ? `${shot.name}-${String(i).padStart(3, "0")}.jpg` : `${shot.name}-${i}.png`,
        url,
      ),
    );
  }
} finally {
  await browser.close();
  await server.close();
}
if (problems.length) {
  console.error(problems.slice(0, 5).join("\n"));
  process.exitCode = 1;
}
