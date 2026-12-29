import { BODY_SETTINGS, type Body } from "../schemas/bodies.ts";
import { loadCity } from "../town.ts";
import type { Checker } from "./context.ts";

/** Bodies: limits make sense, and nobody goes past those of their base. */
export const checkBodies: Checker = ({ c, err }) => {
  for (const { id, height, limits } of c.bodies) {
    const where = `bodies.${id}`;
    if (height.usual < height.min || height.usual > height.max)
      err(`${where}.height: the usual height is outside its own limits`);
    for (const key of BODY_SETTINGS) {
      const { min, max } = limits[key];
      // What isn't set is 0, so 0 has to be allowed.
      if (min > 0 || max < 0) err(`${where}.limits.${key}: has to include 0, which is the usual`);
    }
  }
  const check = (where: string, body: Body | undefined): void => {
    if (!body) return;
    const base = c.bodies.find((b) => b.id === body.base);
    if (!base) return err(`${where}: unknown body "${body.base}"`);
    const within = (key: string, value: number | undefined, min: number, max: number): void => {
      if (value !== undefined && (value < min || value > max))
        err(`${where}: ${key} is ${value}, but "${base.id}" goes from ${min} to ${max}`);
    };
    within("height", body.height, base.height.min, base.height.max);
    for (const key of BODY_SETTINGS)
      within(key, body[key], base.limits[key].min, base.limits[key].max);
  };
  for (const one of [...c.presets, ...c.companions])
    check(`${one.id}.appearance.parts.body`, one.appearance?.parts?.body);
  for (const one of loadCity().folk) check(`city.folk.${one.id}.body`, one.body);
  for (const one of c.receptionists)
    check(`receptionists.${one.id}.appearance.parts.body`, one.appearance.parts?.body);
};
