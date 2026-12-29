import {
  indexContent,
  meetingBuilds,
  type CharacterBuild,
  type Territory,
} from "@dungeonsurge/content";
import { describe, expect, it } from "vitest";
import {
  blankForm,
  createRng,
  generateDungeon,
  hexKey,
  hexNeighbors,
  isWalkable,
  playRun,
  register,
  runSummary,
  xpToNext,
} from "../../src/index.ts";
import { content } from "./helpers.ts";

/** The dungeon behind the first run: for a player of level 1 or 2 and the three they met there. */
const first = content.territories.find((t) => t.newcomers)!;
const cellars: Territory = indexContent(content).territories.get(first.next!)!;
const [meeting] = content.meetings;
const skills = content.registration.skills.map((s) => s.skill);

/** Everybody as they come out of the first run, one point spent. */
const party = (skill = skills[0]!, other = skills[1]!, level = 2): CharacterBuild[] => {
  const me = register(content, { ...blankForm(content), name: "Mina", skill }, "mina");
  const learned = level > 1 ? { [other]: 1 } : {};
  const sword = meeting!.gift!;
  const holds = indexContent(content).items.get(sword.item)!.occupies;
  const kept = me.equipment.filter(
    (worn) =>
      !indexContent(content)
        .items.get(worn.item)!
        .occupies.some((s) => holds.includes(s)),
  );
  return [
    {
      ...me,
      level,
      skills: { ...me.skills, ...learned },
      loadout: [...me.loadout, ...Object.keys(learned)],
      equipment: [...kept, sword],
    },
    ...meetingBuilds(content, meeting!),
  ];
};
/** How many of four runs reach the boss's end, one with each first skill. */
const wins = (hands?: Parameters<typeof playRun>[1]["hands"], level = 2, from = 7): number =>
  skills.filter((skill, i) => {
    const members = party(skill, skills[(i + 1) % skills.length]!, level);
    const { state } = playRun(content, {
      territory: cellars.id,
      party: members,
      seed: from + i,
      ...(hands && { hands }),
    });
    return runSummary(content, state).complete;
  }).length;

describe("the dungeon after the first run", () => {
  it("is won by whoever plays with some care, at level 2 and at level 1", () => {
    expect(wins()).toBe(4);
    expect(wins(undefined, 1)).toBeGreaterThanOrEqual(3);
  });

  it("is won about every other time by somebody who never dodges and often stands still", () => {
    const clumsy = { notices: 0, idles: 0.5, strays: 45 };
    const won = [1, 5, 9].reduce((all, from) => all + wins(clumsy, 2, from), 0);
    expect(won).toBeGreaterThanOrEqual(4);
  }, 60_000);

  it("is another one each time, with four fights at least and one nest of spiders before the boss", () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 60; seed++) {
      const { map, groups } = generateDungeon(content, cellars.id, createRng(seed));
      expect(groups.length).toBeGreaterThanOrEqual(4);
      expect(groups.filter((g) => g.encounter === "cellar-webs")).toHaveLength(1);
      seen.add(
        Object.values(map.rooms)
          .map((r) => r.template)
          .join(),
      );
    }
    expect(seen.size).toBeGreaterThan(30);
  });

  it("has a chest one can walk up to in every room that promises one", () => {
    const { rooms, props } = indexContent(content);
    let promised = 0;
    for (let seed = 1; seed <= 100; seed++) {
      const { map } = generateDungeon(content, cellars.id, createRng(seed));
      for (const room of Object.values(map.rooms)) {
        if (rooms.get(room.template)?.chest?.chance !== 1) continue;
        promised++;
        const chest = map.props.find(
          (p) => props.get(p.prop)?.chest && room.hexes.includes(hexKey(p.hex)),
        );
        const beside = chest ? hexNeighbors(chest.hex) : [];
        expect(
          beside.some((hex) => isWalkable(content, map, hex)),
          `${room.template}, seed ${seed}`,
        ).toBe(true);
      }
    }
    expect(promised).toBeGreaterThan(200);
  });
});

describe("what one learns on a run", () => {
  it("counts on the next one, also when it was not enough for a level", () => {
    const members = party();
    const play = (from: CharacterBuild[]) => {
      const { state } = playRun(content, { territory: cellars.id, party: from, seed: 7 });
      return runSummary(content, state).party[0]!;
    };
    const fresh = play(members);
    expect(fresh.towardsNext.of).toBe(xpToNext(content, fresh.level));
    const nearly = xpToNext(content, 2) - 1;
    const later = play([{ ...members[0]!, xp: nearly }, ...members.slice(1)]);
    expect(later.xp).toBe(fresh.xp);
    expect(later.level).toBe(3);
    expect(later.towardsNext.xp).toBe(nearly + fresh.xp - xpToNext(content, 2));
  });
});
