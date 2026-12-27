/** Where the sign to the dungeon stands: over its door, or at the edge of the picture on the way there. Pure. */
import { besidePanels, type Box } from "../fight/clear.ts";
import type { Point } from "../layout.ts";

interface Size {
  width: number;
  height: number;
}

const EDGE = 10;
/** So much is kept free below, for what is written there (a share of the view's height), and over the door (pixels). */
const BELOW = 0.12;
const OVER = 26;

export interface Sign {
  /** Its top left. */
  at: Point;
  /** Where its arrow points, in radians on the screen: 0 is right, a quarter turn is down. */
  angle: number;
}

/** `door`: where the door is on screen, however far outside; `sign`: how large the sign is. */
export function signTo(door: Point, sign: Size, screen: Size, panels: readonly Box[]): Sign {
  const room = {
    left: EDGE + sign.width / 2,
    right: screen.width - EDGE - sign.width / 2,
    top: EDGE + sign.height / 2,
    bottom: screen.height * (1 - BELOW) - sign.height / 2,
  };
  const over = { x: door.x, y: door.y - OVER - sign.height / 2 };
  const inside =
    over.x >= room.left && over.x <= room.right && over.y >= room.top && over.y <= room.bottom;
  const centre = { x: screen.width / 2, y: screen.height / 2 };
  const [dx, dy] = [door.x - centre.x, door.y - centre.y];
  // As far towards the door as the picture goes.
  const far = Math.min(
    dx > 0 ? (room.right - centre.x) / dx : dx < 0 ? (room.left - centre.x) / dx : Infinity,
    dy > 0 ? (room.bottom - centre.y) / dy : dy < 0 ? (room.top - centre.y) / dy : Infinity,
  );
  const middle = inside ? over : { x: centre.x + dx * far, y: centre.y + dy * far };
  const at = besidePanels(
    { x: middle.x - sign.width / 2, y: middle.y - sign.height / 2 },
    sign,
    panels,
    screen,
    EDGE,
  );
  return {
    at,
    angle: Math.atan2(door.y - (at.y + sign.height / 2), door.x - (at.x + sign.width / 2)),
  };
}
