/** Builds the page for trying bodies (`bodies.html`) by itself: `pnpm vite build -c vite.bodies.config.ts`. */
import { defineConfig, mergeConfig } from "vite";
import base from "./vite.config.ts";

export default mergeConfig(
  base,
  defineConfig({
    build: { outDir: "dist-bodies", rollupOptions: { input: "bodies.html" }, copyPublicDir: false },
  }),
);
