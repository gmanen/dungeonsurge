import { existsSync, readdirSync } from "node:fs";
import { indexContent, loadContent, spokenLines, voiceFile } from "@dungeonsurge/content";
import {
  autoInput,
  createCombat,
  createRng,
  encounterSetup,
  stepCombat,
  type CombatEvent,
  type CombatState,
} from "@dungeonsurge/core";
import { describe, expect, it } from "vitest";
import { cuesFor } from "../src/audio/cues.ts";
import { DEFAULT_SOUND, loadSoundSettings, SOUND_SETTINGS_KEY } from "../src/audio/settings.ts";

const content = loadContent();
const { builds } = indexContent(content);
const AUDIO = new URL("../public/audio/", import.meta.url);
const preset = (id: string) => {
  const build = builds.get(id);
  if (!build) throw new Error(`unknown preset ${id}`);
  return build;
};
const ENCOUNTER = "goblin-raid";
const LEADER_BUILD = "warrior-sword-and-board";
const FOUR = ["dorn", "finch", "quill"];
const begin = (companions: string[], seed = 1): CombatState => {
  const party = [LEADER_BUILD, ...companions].map(preset);
  return createCombat(content, encounterSetup(content, { encounter: ENCOUNTER, party, seed }));
};
const state = begin(FOUR);
const LEADER = "p1";
const DORN = "p2";
const QUILL = "p4";

describe("audio files", () => {
  const effects = content.sounds.sounds.flatMap((s) =>
    Array.from({ length: s.takes }, (_, i) => `effects/${s.id}-${i + 1}.mp3`),
  );
  const voices = spokenLines(content).map((l) => voiceFile(l.speaker, l.text));

  it("every effect has its file; the data editor marks the lines that have none", () => {
    expect(effects.filter((f) => !existsSync(new URL(f, AUDIO)))).toEqual([]);
  });
  it("no recording is left over from a line that has changed", () => {
    const known = new Set([...effects, ...voices]);
    const files = readdirSync(AUDIO, { recursive: true, encoding: "utf8" })
      .map((f) => f.replaceAll("\\", "/"))
      .filter((f) => f.endsWith(".mp3"));
    expect(files.filter((f) => !known.has(f))).toEqual([]);
  });
  it("companions speak in a whole fight; only the shared callouts of a status have no recording", () => {
    const known = new Set(voices);
    const said = new Set<string>();
    const trio = ["dorn", "quill", "odo"];
    for (const companions of [FOUR, trio]) {
      let s = begin(companions, 3);
      const rng = createRng(5);
      while (s.winner === null && s.time < 120) {
        const step = stepCombat(content, s, autoInput(content, s, rng), 2);
        s = step.state;
        for (const cue of cuesFor(content, s, step.events))
          if (cue.type === "voice" && cue.kind !== "setup" && cue.kind !== "payoff")
            said.add(cue.file);
      }
    }
    expect(said.size).toBeGreaterThan(5);
    expect([...said].filter((f) => !known.has(f))).toEqual([]);
    // Two whole fights: on a busy computer they take longer than a test usually may.
  }, 30_000);
});

describe("what a fight sounds like", () => {
  const cues = (...events: CombatEvent[]) => cuesFor(content, state, events);
  const { sides } = content.sounds;

  it("the player's own blows are louder than the companions'", () => {
    expect(cues({ type: "moveStarted", unit: LEADER, move: "blade-1", seconds: 0.1 })).toEqual([
      { type: "sound", sound: "slash", volume: sides.leader, at: LEADER },
    ]);
    expect(cues({ type: "moveStarted", unit: DORN, move: "sunder", seconds: 0.4 })).toEqual([
      { type: "sound", sound: "great-slash", volume: sides.companions, at: DORN },
    ]);
    expect(sides.leader).toBeGreaterThan(sides.companions);
  });
  it("ordinary attacks of companions and monsters are silent", () => {
    const attacks = [
      ...content.companions.flatMap((c) => c.attack ?? []),
      ...content.monsters.map((m) => m.attack.move),
    ];
    for (const move of attacks)
      expect(cues({ type: "moveStarted", unit: DORN, move, seconds: 0.5 })).toEqual([]);
  });
  it("a long spell swells until it falls or is given up", () => {
    const start = cues({ type: "moveStarted", unit: QUILL, move: "cinderfall", seconds: 8 });
    expect(start).toContainEqual(expect.objectContaining({ type: "swell", at: QUILL, seconds: 8 }));
    for (const end of [
      { type: "moveStruck", unit: QUILL, move: "cinderfall", hit: [] },
      { type: "moveStopped", unit: QUILL, move: "cinderfall" },
      { type: "downed", unit: QUILL },
    ] as const)
      expect(cues(end as CombatEvent)).toContainEqual({ type: "stopSwell", at: QUILL });
  });
  it("one blow that strikes three enemies is one sound", () => {
    const struck = structuredClone(state);
    const body = struck.bodies[LEADER];
    if (body) body.move = { id: "swipe", startedAt: 0, hitsAt: 0, endsAt: 1, struck: true };
    const hit = (unit: string): CombatEvent => ({
      type: "damaged",
      unit,
      amount: 3,
      hpAfter: 5,
      kind: "physical",
      source: LEADER,
    });
    expect(cuesFor(content, struck, [hit("m1"), hit("m2"), hit("m3")])).toHaveLength(1);
  });
  it("a blow is heard when the shot is seen to arrive", () => {
    const hit: CombatEvent = {
      type: "damaged",
      unit: "m1",
      amount: 3,
      hpAfter: 5,
      kind: "physical",
      source: LEADER,
    };
    const struck = structuredClone(state);
    const body = struck.bodies[LEADER];
    if (body) body.move = { id: "swipe", startedAt: 0, hitsAt: 0, endsAt: 1, struck: true };
    const shot: CombatEvent = { type: "moveStruck", unit: LEADER, move: "swipe", hit: ["m1"] };
    const cue = cuesFor(content, struck, [shot, hit], () => 0.3).find(
      (c) => "at" in c && c.at === "m1",
    );
    expect(cue).toMatchObject({ type: "sound", wait: 0.3 });
  });
  it("bleeding is silent", () => {
    expect(
      cues({ type: "damaged", unit: "m1", amount: 1, hpAfter: 5, kind: "pure", source: LEADER }),
    ).toEqual([]);
  });
  it("a line is heard in the voice of whoever says it", () => {
    expect(cues({ type: "said", unit: DORN, kind: "shelter", text: "Behind me, now!" })).toEqual([
      { type: "voice", file: "voices/dorn/behind-me-now.mp3", kind: "shelter", at: DORN },
    ]);
  });
});

describe("volumes", () => {
  const storage = (value: string) => ({ getItem: () => value, setItem: () => undefined });
  it("are kept between visits, and damaged ones fall back to the defaults", () => {
    expect(SOUND_SETTINGS_KEY).toContain("sound");
    expect(loadSoundSettings(storage('{"voices":0.2,"effects":0}'))).toEqual({
      voices: 0.2,
      effects: 0,
    });
    expect(loadSoundSettings(storage('{"voices":7}'))).toEqual(DEFAULT_SOUND);
    expect(loadSoundSettings(storage("not json"))).toEqual(DEFAULT_SOUND);
    expect(loadSoundSettings(null)).toEqual(DEFAULT_SOUND);
  });
});
