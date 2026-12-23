/** Lays a tree out from left to right: parents to the left of their children, leaves one per row. */
export interface TreeNode {
  id: string;
  /** What it needs. The first one is the branch it hangs from. */
  parents: readonly string[];
}

export interface PlacedNode {
  id: string;
  column: number;
  /** May fall between two rows: a parent stands in the middle of its children. */
  row: number;
}

export interface TreeLayout {
  nodes: PlacedNode[];
  edges: { from: string; to: string }[];
  columns: number;
  rows: number;
}

/** Unknown parents are ignored and loops are cut, so that a tree being edited always shows. */
export function layoutTree(input: readonly TreeNode[]): TreeLayout {
  const known = new Map(input.map((n) => [n.id, n]));
  const parentsOf = (id: string) =>
    [...new Set(known.get(id)!.parents)].filter((p) => p !== id && known.has(p));

  const columns = new Map<string, number>();
  const column = (id: string, seen: ReadonlySet<string>): number => {
    const done = columns.get(id);
    if (done !== undefined) return done;
    const path = new Set(seen).add(id);
    const above = parentsOf(id).filter((p) => !path.has(p));
    const value = above.length === 0 ? 0 : 1 + Math.max(...above.map((p) => column(p, path)));
    if (seen.size === 0) columns.set(id, value);
    return value;
  };
  for (const { id } of input) column(id, new Set());

  const children = new Map<string, string[]>();
  const roots: string[] = [];
  for (const { id } of input) {
    const trunk = parentsOf(id).find((p) => columns.get(p)! < columns.get(id)!);
    if (trunk === undefined) roots.push(id);
    else children.set(trunk, [...(children.get(trunk) ?? []), id]);
  }

  const rows = new Map<string, number>();
  let next = 0;
  const place = (id: string): number => {
    const below = (children.get(id) ?? []).map(place);
    const row = below.length === 0 ? next++ : (below[0]! + below.at(-1)!) / 2;
    rows.set(id, row);
    return row;
  };
  roots.forEach(place);

  return {
    nodes: input.map(({ id }) => ({ id, column: columns.get(id)!, row: rows.get(id)! })),
    edges: input.flatMap(({ id }) => parentsOf(id).map((from) => ({ from, to: id }))),
    columns: Math.max(0, ...columns.values()) + (input.length > 0 ? 1 : 0),
    rows: next,
  };
}
