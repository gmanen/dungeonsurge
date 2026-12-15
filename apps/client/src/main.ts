/**
 * M0 placeholder client: draws a hex arena from the rules core and shows that
 * game data loads. The real combat sandbox comes in M1.
 */
import { Application, Graphics } from "pixi.js";
import { hex, hexDistance, hexesWithin } from "@dungeonsurge/core";
import { loadContent } from "@dungeonsurge/content";
import { hexCorners, hexToPixel } from "./layout.ts";

const HEX_SIZE = 28;
const ARENA_RADIUS = 5;

async function main() {
  const content = loadContent();
  const app = new Application();
  await app.init({ resizeTo: window, background: "#14161c", antialias: true });
  document.body.appendChild(app.canvas);

  const grid = new Graphics();
  const origin = hex(0, 0);
  for (const h of hexesWithin(origin, ARENA_RADIUS)) {
    const { x, y } = hexToPixel(h, HEX_SIZE);
    const shade = 0x2a2f3a + hexDistance(origin, h) * 0x030303;
    grid
      .poly(hexCorners(x, y, HEX_SIZE - 1))
      .fill(shade)
      .stroke({ width: 1, color: 0x4a5160 });
  }
  app.stage.addChild(grid);

  const center = () => grid.position.set(app.screen.width / 2, app.screen.height / 2);
  center();
  app.renderer.on("resize", center);

  const hud = document.getElementById("hud");
  if (hud) {
    hud.textContent =
      `Dungeon Surge M0. Data loaded: ${content.jobs.length} jobs, ${content.skills.length} skills, ` +
      `${content.monsters.length} monsters.`;
  }
}

void main();
