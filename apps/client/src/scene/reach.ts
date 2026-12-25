/**
 * Drawing a weapon and putting it away. The hand goes to where the weapon hangs, closes on it there, and only then does
 * the weapon change its place; what the hand cannot quite reach glides the rest of the way.
 */
import { Matrix4, Quaternion, Vector3, type Object3D } from "three";

/** Seconds until the hand is at the hilt, and from there to where the pose wants it. */
export const REACH = 0.15;
export const RETURN = 0.2;
/** Seconds in which a hand gives up its way when a blow begins. */
const LET_GO = 0.05;

/** One drawing (`on`) or putting away. */
export interface Change {
  on: boolean;
  /** Seconds since it began, and since the weapon changed its place. */
  t: number;
  since: number | null;
  hurried: boolean;
}

const ease = (x: number): number => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

export const begin = (on: boolean): Change => ({ on, t: 0, since: null, hurried: false });

/** Turned round halfway, the hand goes on from where it is. */
export function turnBack(change: Change, on: boolean): Change {
  if (change.on === on) return change;
  // The weapon has not moved yet: the hand only lets go.
  if (change.since === null)
    return { on, t: 0, since: RETURN * (1 - change.t / REACH), hurried: false };
  return { on, t: REACH * Math.max(0, 1 - change.since / RETURN), since: null, hurried: false };
}

/** How much of the hand's way belongs to the weapon, 0 to 1. */
export function hold({ t, since, hurried }: Change): number {
  if (since === null) return ease(t / REACH);
  return 1 - ease(since / (hurried ? LET_GO : RETURN));
}

/** Whether it is over. */
export const over = ({ since, hurried }: Change): boolean =>
  since !== null && since >= (hurried ? LET_GO : RETURN);

const swing = new Quaternion();
const above = new Quaternion();
/** Turns a bone, in the world, so that what points along `from` points along `to`. */
function swingBone(b: Object3D, from: Vector3, to: Vector3): void {
  swing.setFromUnitVectors(from.normalize(), to.normalize());
  b.parent?.getWorldQuaternion(above);
  b.quaternion.premultiply(above).premultiply(swing).premultiply(above.invert());
  b.updateWorldMatrix(false, true);
}

/** Where the elbow of an arm with these lengths is, whose hand goes to `to`; `hint`: about where it was. Changes `to` if that is out of reach. */
export function elbowFor(
  from: Vector3,
  to: Vector3,
  hint: Vector3,
  upper: number,
  fore: number,
): Vector3 {
  const way = to.clone().sub(from);
  const far = Math.min(
    (upper + fore) * 0.995,
    Math.max(Math.abs(upper - fore) * 1.05 + 0.001, way.length()),
  );
  way.normalize();
  to.copy(from).addScaledVector(way, far);
  const along = (upper * upper - fore * fore + far * far) / (2 * far);
  const out = hint.clone().sub(from);
  out.addScaledVector(way, -out.dot(way));
  if (out.lengthSq() < 1e-6) out.set(0, -1, 0).addScaledVector(way, way.y);
  out.normalize();
  return from
    .clone()
    .addScaledVector(way, along)
    .addScaledVector(out, Math.sqrt(Math.max(0, upper * upper - along * along)));
}

const goal = new Matrix4();
const at = new Vector3();
const turn = new Quaternion();
const size = new Vector3();
/** Brings a hand `k` of the way to a place in the world. `turns`: it also turns like that. `raised`: how much higher the elbow wants to be. */
export function bringHand(
  [upper, fore, hand]: readonly [Object3D, Object3D, Object3D],
  to: Matrix4,
  k: number,
  turns: boolean,
  raised = -0.12,
): void {
  const [s, e, w] = [upper, fore, hand].map((b) => b.getWorldPosition(new Vector3())) as [
    Vector3,
    Vector3,
    Vector3,
  ];
  goal.copy(to).decompose(at, turn, size);
  const own = hand.getWorldQuaternion(new Quaternion());
  const end = w.clone().lerp(at, k);
  const hint = e.clone();
  hint.y += raised * k;
  const elbow = elbowFor(s, end, hint, s.distanceTo(e), e.distanceTo(w));
  swingBone(upper, e.sub(s), elbow.clone().sub(s));
  fore.getWorldPosition(e);
  hand.getWorldPosition(w);
  swingBone(fore, w.sub(e), end.sub(e));
  if (!turns) return;
  own.slerp(turn, k);
  hand.parent?.getWorldQuaternion(above);
  hand.quaternion.copy(above.invert()).multiply(own);
  hand.updateWorldMatrix(false, true);
}
