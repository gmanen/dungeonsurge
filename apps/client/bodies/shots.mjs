/** Pictures of the trial: `node bodies/shots.mjs <folder> <shots.json>`; each shot is `{name, size, people, act, seconds, turn, lens, gap}`. */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { createServer } from "vite";

const [folder, list] = process.argv.slice(2);
const shots = JSON.parse(readFileSync(list, "utf8"));
mkdirSync(folder, { recursive: true });
const server = await createServer({
  root: fileURLToPath(new URL("..", import.meta.url)),
  logLevel: "error",
  server: { host: "127.0.0.1", port: 5193, hmr: false, watch: null },
});
await server.listen();
const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? "/opt/pw-browsers/chromium",
  headless: true,
  args: ["--no-sandbox", "--ignore-gpu-blocklist", "--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1600, height: 900 },
    deviceScaleFactor: 1,
  });
  page.on("pageerror", (e) => console.log("page:", e.message));
  page.on(
    "console",
    (m) =>
      ["error", "warning"].includes(m.type()) &&
      !/GPU stall|GL Driver/.test(m.text()) &&
      console.log("console:", m.text()),
  );
  await page.goto("http://127.0.0.1:5193/bodies.html");
  await page.waitForFunction(() => globalThis.bodies);
  for (const s of shots) {
    const [width, height] = s.size;
    const data = await page.evaluate(async (s) => {
      const b = globalThis.bodies;
      const people = s.people.map((p) => ({
        ...p,
        body: { base: "female", ...p.body },
      }));
      Object.assign(document.querySelector(".stage").style, {
        width: `${s.size[0]}px`,
        height: `${s.size[1]}px`,
        position: "fixed",
        zIndex: 9,
      });
      await b.shoot(people, s.act ?? "stand", s.seconds ?? 2, s.turn ?? 0.3, s.lens, s.gap);
      return b.renderer.domElement.toDataURL("image/png");
    }, s);
    writeFileSync(`${folder}/${s.name}.png`, Buffer.from(data.split(",")[1], "base64"));
    console.log(s.name, width, height);
  }
} finally {
  await browser.close();
  await server.close();
}
