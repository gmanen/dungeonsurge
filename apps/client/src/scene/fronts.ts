/**
 * Which building one taps on: the picture shows its front where the ground
 * behind it would be. A tap follows the camera's line from that ground up to
 * the nearest house on it.
 */
import type { Town } from "@dungeonsurge/content";
import { Matrix4, Mesh, Vector3 } from "three";
import type { Place, Spot } from "../town/walk.ts";
import { tappable } from "../town/walk.ts";
import { Blinds } from "./columns.ts";
import { ELEVATION } from "./iso.ts";
import type { WornParts } from "./models/worn.ts";

/** From the ground to the camera, in the plan's directions: right, up, and against `away`. */
const TO_CAMERA = new Vector3(0, Math.sin(ELEVATION), Math.cos(ELEVATION));

export class Fronts {
  private readonly all: { place: Place; blinds: Blinds }[] = [];

  constructor(town: Town, models: ReadonlyMap<string, WornParts>) {
    for (const place of tappable(town)) {
      const parts = models.get(place.id);
      if (!parts) continue;
      const stands = new Matrix4()
        .makeRotationY((place.turn * Math.PI) / 180)
        .setPosition(place.at[0], 0, -place.at[1]);
      const meshes = parts.map(([, geometry]) => {
        const mesh = new Mesh(geometry);
        mesh.applyMatrix4(stands);
        return mesh;
      });
      this.all.push({ place, blinds: new Blinds(meshes) });
    }
  }

  /** What one sees where this place on the ground would be, if something stands before it. `is`: what counts. */
  over([right, away]: Spot, is: (place: Place) => boolean = () => true): Place | null {
    const from = new Vector3(right, 0, -away);
    let [seen, nearest]: [Place | null, number] = [null, -1];
    for (const { place, blinds } of this.all) {
      if (!is(place)) continue;
      const far = blinds.last(from, TO_CAMERA);
      if (far > nearest) [seen, nearest] = [place, far];
    }
    return seen;
  }
}
