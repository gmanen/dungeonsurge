/**
 * Pictures of the look test, taken on the machine's own graphics card:
 * `node look/shots.mjs <folder> [view...]` while `pnpm dev` runs.
 * `LOOK_URL` names another address, `LOOK_SCALE` the pixels per CSS pixel.
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";

const VIEWS = {
  archive: "scene=archive&q=1&r=-1.9&zoom=3.4",
  dark: "scene=archive&q=2&r=0&zoom=5",
  close: "scene=archive&q=1.4&r=-3.2&zoom=6",
  store: "scene=store&q=1&r=-1.6&zoom=3.8",
  party: "scene=archive&q=1&r=-1.9&zoom=3.4&party=1",
  corners: "scene=archive&q=1&r=-2.6&zoom=4.4&party=2",
  niche: "scene=archive&q=3&r=-2.6&zoom=8",
  room: "q=0&r=-1&zoom=1.8",
  floor: "q=1&r=-1&zoom=4",
  wall: "q=2&r=-5&zoom=4",
  props: "q=3&r=-4&zoom=4",
  table: "q=-1&r=3&zoom=11",
  crates: "q=3&r=-5&zoom=9",
  bones: "q=1&r=3&zoom=11",
  sacks: "q=-3&r=0&zoom=8",
  shelf: "q=2&r=-6&zoom=8",
  corridor: "q=9&r=-1&zoom=2.4",
};

const [folder = "look-shots", ...asked] = process.argv.slice(2);
const names = asked.length > 0 ? asked : Object.keys(VIEWS);
const origin = process.env.LOOK_URL ?? "http://localhost:5173";
mkdirSync(folder, { recursive: true });
const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: ["--enable-gpu", "--use-angle=d3d11", "--ignore-gpu-blocklist"],
});
try {
  await Promise.all(
    names.map(async (name) => {
      const page = await browser.newPage({
        viewport: { width: 1440, height: 810 },
        deviceScaleFactor: Number(process.env.LOOK_SCALE ?? 1),
      });
      page.on("console", (m) => {
        if (m.type() !== "debug") console.log(`${name}: ${m.text()}`);
      });
      page.on("pageerror", (e) => console.log(`${name}: ${e.message}`));
      await page.goto(`${origin}/look/?quality=0&${VIEWS[name] ?? name}`);
      await page.waitForFunction(() => globalThis.lookReady, null, { timeout: 60_000 });
      await page.waitForTimeout(800);
      await page.screenshot({ path: join(folder, `${name}.png`) });
      if (name === names[0])
        console.log(
          await page.evaluate(() => {
            const gl = document.querySelector("canvas").getContext("webgl2");
            const info = gl.getExtension("WEBGL_debug_renderer_info");
            return gl.getParameter(info.UNMASKED_RENDERER_WEBGL);
          }),
        );
    }),
  );
} finally {
  await browser.close();
}
