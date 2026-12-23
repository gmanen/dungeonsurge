import { defineProject } from "vitest/config";
import { recordingsPlugin } from "./recordings.ts";

export default defineProject({
  plugins: [recordingsPlugin()],
  test: { name: "client", environment: "node" },
});
