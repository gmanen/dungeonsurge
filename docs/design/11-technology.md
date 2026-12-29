# 11. Technology

[DECIDED D5] Early prototypes use a web stack in TypeScript; the engine is revisited after prototyping. The criteria for agent-built development still hold: everything is text so agents can read and diff it, the rules run and are tested headlessly, feedback is fast, and the tools are mainstream.

## 11.1 Architecture

- **Pure rules core** (a TypeScript package with no rendering or browser dependency): combat, progression, crafting, economy, dungeon generation, cartography. Deterministic from a seeded random generator.
- **Thin client** that renders core state and sends player commands.
- **Data-driven content:** jobs, skills, items, materials, recipes and monsters in JSON or YAML, validated by a schema (for example Zod) in the test suite.
- **Simulation and balance bots:** headless auto-played fights and runs to catch soft-locks and measure balance.
- **Serialisable state** for saves and, later, for sending runs and maps to a server.

**Project principle (Guillaume):** every game rule list (job tree, skills, stats, gear slots, rarity levels, materials, recipes) must be easy to change. Agents implement them as data with schemas and validation tests, never as hard-coded lists.

A strong side benefit for D1: the same TypeScript rules core can run on a Node server to validate runs and maps, so async features don't need the rules written twice.

## 11.2 Suggested prototype stack

| Area                        | Suggestion                                                                                                       | Alternatives                                      |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| Language and build          | TypeScript (strict), Vite, pnpm workspace with packages for the rules core, the client and content data          | npm workspaces                                    |
| Tests                       | Vitest for the core; Playwright for a scripted smoke playthrough and screenshots of the client                   | Jest                                              |
| Rendering (prototype)       | three.js for an isometric 3D view (D34; PixiJS in 2D before that); plain HTML and CSS for menus and town screens | Phaser (more built-in game features); Babylon.js  |
| Content data                | JSON or YAML with Zod schemas                                                                                    | A spreadsheet exported to JSON for balance tables |
| Backend (when async starts) | Node service reusing the rules core, with Postgres (for example via Supabase)                                    | Nakama game server; serverless functions          |
| Repo and CI                 | GitHub, Actions running type checks, tests and the smoke run on every change                                     |                                                   |
| Art pipeline                | Placeholder shapes and sprites until the art test; Aseprite with command-line export after                       | AI-assisted or commissioned sprites               |

## 11.3 When to revisit the engine

After the vertical slice, compare staying on the web (desktop release through Tauri or Electron, playtests by link) with moving the client to Godot 4.x (a full 3D engine with editor, animation tools and Windows export). Moving keeps the design docs, content data and test cases; the client would be rewritten, and the rules core either ported or kept as the server's validator. Other engines considered and set aside for agent work: Unity (editor-centric), Bevy (frequent breaking changes).
