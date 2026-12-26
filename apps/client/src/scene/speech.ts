/** What somebody says, in a bubble over their head: in the dungeon and in the town alike. */
import type { Point } from "../layout.ts";
import type { PlateItem } from "./hud.ts";
import { worldToView } from "./iso.ts";
import type { Stage } from "./stage.ts";

export function bubble(
  { hud, view }: Pick<Stage, "hud" | "view">,
  key: string,
  text: string,
  at: Point,
  height: number,
): PlateItem {
  const head = worldToView(view, at, height);
  return {
    key,
    text,
    at: { x: head.x, y: head.y - 10 },
    ink: { size: 13, color: 0x1a1a1a, weight: 500 },
    box: {
      fill: 0xf4efe4,
      edge: 0x1a1a1a,
      wrap: Math.min(200, hud.canvas.clientWidth * 0.42),
      tail: true,
    },
  };
}
