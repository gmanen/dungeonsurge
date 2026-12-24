import { defineConfig } from "vite";
import { fieldHelpPlugin } from "./fieldHelp.ts";
import { recordingsPlugin } from "./recordings.ts";

// A relative base so the built client works from any path (a sub-folder, a
// preview deploy, a file server). Pictures and fonts stay files, however
// small: a strict page refuses those written into the style sheet.
export default defineConfig({
  base: "./",
  plugins: [fieldHelpPlugin(), recordingsPlugin()],
  build: { assetsInlineLimit: (file) => (/\.(svg|woff2?)$/.test(file) ? false : undefined) },
});
