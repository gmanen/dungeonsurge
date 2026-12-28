import { defineProject } from "vitest/config";
import { recordingsPlugin } from "./recordings.ts";

export default defineProject({
  plugins: [recordingsPlugin()],
  // Many tests walk or fight for minutes of game time: on a busy computer that takes longer than the usual 5 s, as in `core`.
  test: { name: "client", environment: "node", testTimeout: 30_000 },
});
