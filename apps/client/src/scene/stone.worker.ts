/** The second thread of stoneAhead.ts: gets a site, sends its stone back and is done. */
import type { Site } from "./stoneAhead.ts";
import { groundOf, layStone } from "./stonework.ts";

self.onmessage = ({ data }: MessageEvent<Site>) => {
  const stone = layStone(data[0], data[2], groundOf(...data));
  // Handed over, not copied.
  const lists = stone.flatMap((s) => [s.shape.data.buffer, s.shape.index.buffer, s.points.buffer]);
  self.postMessage(stone, { transfer: lists });
};
