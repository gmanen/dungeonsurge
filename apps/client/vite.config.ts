import { defineConfig } from "vite";
import { fieldHelpPlugin } from "./fieldHelp.ts";
import { recordingsPlugin } from "./recordings.ts";

// A relative base so the built client works from any path (a sub-folder, a
// preview deploy, a file server).
export default defineConfig({ base: "./", plugins: [fieldHelpPlugin(), recordingsPlugin()] });
