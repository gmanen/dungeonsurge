# Dungeon Surge

A dungeon-crawler about a party of adventurers, their job trees and crafted
gear, and a living dungeon that changes under their feet. Early prototype stage.

- Design: [docs/design](docs/design/README.md)
- Roadmap: [docs/design/12-milestones-and-roadmap.md](docs/design/12-milestones-and-roadmap.md)
- Working on the code (people and agents): [AGENTS.md](AGENTS.md)

## Quick start

Needs Node 22+ and pnpm 10 (`corepack enable`).

```sh
pnpm install
pnpm dev      # open http://localhost:5173
pnpm check    # format, types, data validation, tests, build
```

## Editing game data

All rule lists live in [`packages/content/data`](packages/content/data) as JSON:
stats, rarities, gear slots, jobs, skills, affixes, items, monsters, and
`rules.json` for tuning numbers. After an edit, run `pnpm validate:content`. It
lists every problem (unknown ids, job tree loops, impossible prerequisites...)
in plain words.
