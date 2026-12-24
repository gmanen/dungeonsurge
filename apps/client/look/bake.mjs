/**
 * Makes the pictures of the surfaces from look/carve.ts, while `pnpm dev` runs,
 * without loss, in look/baked. `tools/surfaces.py` then packs them into
 * public/surfaces. `node look/bake.mjs [kind...]` (slabs, cobbles, broken, rock, rubble, timber, iron).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const asked = process.argv.slice(2);
const kinds =
  asked.length > 0
    ? asked
    : ["slabs", "cobbles", "broken", "rock", "rubble", "timber", "iron", "grain", "cloth"];
const origin = process.env.LOOK_URL ?? "http://localhost:5173";
const folder = fileURLToPath(new URL("./baked/", import.meta.url));
mkdirSync(folder, { recursive: true });
const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  // Not Direct3D: takes minutes to translate shaders this long.
  args: [
    "--enable-gpu",
    "--use-angle=vulkan",
    "--enable-features=Vulkan",
    "--ignore-gpu-blocklist",
  ],
});
try {
  const made = await Promise.all(
    kinds.map(async (kind) => {
      const page = await browser.newPage();
      page.on("console", (m) => m.type() === "error" && console.log(`${kind}: ${m.text()}`));
      const failed = new Promise((_, reject) => page.on("pageerror", reject));
      await page.goto(`${origin}/look/bake.html?kind=${kind}`, { timeout: 55_000 });
      await Promise.race([
        page.waitForFunction(() => globalThis.baked, null, { timeout: 55_000 }),
        failed,
      ]);
      return { kind, baked: await page.evaluate(() => globalThis.baked) };
    }),
  );
  // Written when all are done: the server reloads its pages when a picture changes.
  for (const { kind, baked } of made)
    for (const [part, url] of Object.entries(baked)) {
      const data = Buffer.from(url.slice(url.indexOf(",") + 1), "base64");
      writeFileSync(`${folder}${kind}-${part}.png`, data);
      console.log(`${kind}-${part}.png: ${Math.round(data.length / 1024)} kB`);
    }
} finally {
  await browser.close();
}
