import type { Material } from "three";

/**
 * In which order solid things are drawn: the place, the light in the dust,
 * then the figures. So the dust never lies over a figure and washes it out.
 */
export const BEAM_TURN = 1;
export const FIGURE_TURN = 2;

interface Drawn {
  id: number;
  groupOrder: number;
  renderOrder: number;
  z: number;
  material: Material;
}
export function inTurn(a: Drawn, b: Drawn): number {
  const turn = (d: Drawn): number => (d.material.userData.turn as number | undefined) ?? 0;
  return (
    turn(a) - turn(b) ||
    a.groupOrder - b.groupOrder ||
    a.renderOrder - b.renderOrder ||
    a.material.id - b.material.id ||
    a.z - b.z ||
    a.id - b.id
  );
}
