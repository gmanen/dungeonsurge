/**
 * Who draws each frame, in the order they came. One of them may stop another
 * halfway through a frame, as the dungeon does with a fight that has just
 * ended: the one stopped is not called again, not even for that frame. One
 * that joins during a frame starts with the next.
 */
export interface FrameList {
  add(draw: (deltaMs: number) => void): () => void;
  run(deltaMs: number): void;
}

export function createFrameList(): FrameList {
  const drawers = new Set<(deltaMs: number) => void>();
  return {
    add(draw) {
      drawers.add(draw);
      return () => void drawers.delete(draw);
    },
    run(deltaMs) {
      for (const draw of [...drawers]) if (drawers.has(draw)) draw(deltaMs);
    },
  };
}
