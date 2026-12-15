import { defineConfig } from "vite";

// A relative base so the built client works from any path (a sub-folder, a
// preview deploy, a file server).
export default defineConfig({ base: "./" });
