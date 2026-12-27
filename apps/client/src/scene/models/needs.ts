/** Which shaped props the models are made of, found out without building anything. */
import { DRESSING } from "./dressing.ts";
import { LANDMARK_MODELS } from "./landmarks.ts";
import { PROP_MODELS } from "./props.ts";
import { RECESS_MODELS } from "./recesses.ts";
import { onlyNoting, type PropModel, type SceneryBuilder } from "./scenery.ts";

const MODELS: Record<string, PropModel | undefined> = {
  ...DRESSING,
  ...LANDMARK_MODELS,
  ...RECESS_MODELS,
  ...PROP_MODELS,
};

/** Every shaped prop a model may show: in all its variants, next to others, and once it was used. */
export function shapesOf(model: PropModel): Set<string> {
  const names = new Set<string>();
  // Takes every part and only notes the shaped ones.
  const b = {
    empty: false,
    add: () => b,
    worn: (name: string) => (names.add(name), b),
  } as unknown as SceneryBuilder;
  const note = (one: PropModel | undefined): void => {
    if (!one) return;
    for (let i = 0; i < (one.variants ?? 1); i++) one.build(b, i);
    one.used?.(b);
    const { front, joined, alone, downhill, hung } = one as Record<string, unknown> & PropModel;
    for (const other of [front, joined, alone, downhill, hung?.standing])
      note(other as PropModel | undefined);
  };
  onlyNoting(() => note(model));
  return names;
}

const known = new Map<string, ReadonlySet<string>>();

/** The same for models by name. */
export function shapesNamed(models: Iterable<string>): Set<string> {
  const all = new Set<string>();
  for (const name of models) {
    const model = MODELS[name];
    if (!model) continue;
    let shapes = known.get(name);
    if (!shapes) known.set(name, (shapes = shapesOf(model)));
    for (const shape of shapes) all.add(shape);
  }
  return all;
}
