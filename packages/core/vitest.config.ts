import { defineProject } from "vitest/config";

// The tests here play whole fights with the AI on both sides. One fight takes
// a second or two on a developer's machine and about two and a half times that
// on the CI runner, so Vitest's default limit of five seconds is too tight for
// them. Tests that play many fights still set a longer limit of their own.
export default defineProject({ test: { name: "core", environment: "node", testTimeout: 30_000 } });
