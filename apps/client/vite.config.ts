import { execFileSync } from "node:child_process";
import { defineConfig } from "vite";
import { fieldHelpPlugin } from "./fieldHelp.ts";
import { recordingsPlugin } from "./recordings.ts";

/** The commit the build is made from, for the feedback written in it. */
function commit(): string {
  try {
    return execFileSync("git", ["describe", "--always", "--dirty"], { encoding: "utf8" }).trim();
  } catch {
    return "unknown";
  }
}

// A relative base so the built client works from any path (a sub-folder, a
// preview deploy, a file server). Pictures and fonts stay files, however
// small: a strict page refuses those written into the style sheet.
export default defineConfig({
  base: "./",
  define: { __BUILD__: JSON.stringify(commit()) },
  plugins: [fieldHelpPlugin(), recordingsPlugin()],
  build: { assetsInlineLimit: (file) => (/\.(svg|woff2?)$/.test(file) ? false : undefined) },
});
