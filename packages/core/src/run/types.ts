/**
 * M2, one run (GDD 6.7): the contract between the run rules, the client and
 * tests. Same principles as combat: `RunState` is plain JSON, it changes only
 * through `applyRunCommand`, which returns a new state and the `RunEvent`s
 * that happened, or a sentence for the player. Same seed and commands, same
 * run.
 *
 * Fights are not played here. A room's fight is laid out by `roomFightSetup`
 * (a `CombatSetup` for either combat engine, carrying the party's wounds),
 * played by the client or the simulation, and its end handed back as a
 * `FightReport` with the `endFight` or `flee` command.
 */
import type { CharacterBuild, ItemInstance } from "@dungeonsurge/content";

export type RoomId = string;

/** A room's place on the run's grid map: neighbours differ by 1 in x or y. */
export interface Cell {
  x: number;
  y: number;
}

export interface Room {
  id: RoomId;
  /** Room template id (rooms.json). Name, description and what it holds come from there. */
  template: string;
  cell: Cell;
  /** Rooms a door leads to. Links go both ways. */
  links: RoomId[];
  /** The encounter picked for this room, if it has monsters. */
  encounter?: string;
  /** Its fight has been won (or it never had one). */
  cleared: boolean;
  /** A chest, when the template rolled one: opened yet? */
  chest?: { opened: boolean };
  /** A camp's free rest has been used. */
  campUsed?: boolean;
  /** What the auto-map knows (GDD 6.6): seen = drawn as an unknown room; visited = the party was here. */
  seen: boolean;
  visited: boolean;
  /** Surveyed with a survey kit: the room and its neighbours' contents are recorded. */
  surveyed: boolean;
  /** Placed by the territory's `forced` list. */
  forced: boolean;
}

export interface Injury {
  /** Runs the character will miss or be weakened for (D16: 1 to 3). Tracked across runs from M3. */
  runs: number;
  /** How it happened, for the summary: "Downed while fleeing the Goblin den." */
  cause: string;
}

/** One character of the party during a run, in party order (the leader first, D21). */
export interface RunMember {
  /** The build as it is now: gear equipped from the pack changes it. */
  build: CharacterBuild;
  /** Current HP. Max HP follows from the build (`memberMaxHp`). */
  hp: number;
  downed: boolean;
  injuries: Injury[];
  /** XP earned this run, not yet turned into levels. */
  xp: number;
}

/** What the party found and carries out only if it leaves (D2: at risk until extraction). */
export interface Pack {
  items: ItemInstance[];
  /** By material id. */
  materials: Record<string, number>;
  /** Rooms surveyed this run: the survey data cartography will use (GDD 6.6). */
  surveys: number;
}

export type RunOutcome =
  /** Left the dungeon out of combat (D16): the pack is banked. */
  | "extracted"
  /** The leader went down (D25): unbanked loot is lost (D2). */
  | "wiped";

export interface RunState {
  version: 1;
  territory: string;
  seed: number;
  /** The run's own random generator state (loot, flee losses, injuries). */
  rngState: number;
  rooms: Record<RoomId, Room>;
  entrance: RoomId;
  /** Where the party stands. */
  at: RoomId;
  /** Where the party came from: fleeing goes back there. */
  from: RoomId | null;
  party: RunMember[];
  pack: Pack;
  /** Supplies left, by supply id. */
  supplies: Record<string, number>;
  /** The run clock (D3), in dungeon minutes. */
  minutes: number;
  /** A fight in progress in the current room, and the seed it is played with. */
  fight: { room: RoomId; seed: number } | null;
  /** A boss room's fight has been won: the run is complete (GDD 6.7, M2 proposal). */
  complete: boolean;
  /** Set when the run is over. No command is accepted after that. */
  outcome: RunOutcome | null;
}

/** How a fight ended, from the combat engine's last state, in party order. */
export interface FightReport {
  /** "players": won; "monsters": the leader is down (D25). Ignored by `flee`. */
  winner: "players" | "monsters";
  /** Per party member, same order as `RunState.party`. */
  party: Array<{ hp: number; downed: boolean }>;
  /** Monsters downed in the fight, by monster id, and how many of them were elites (XP). */
  defeated: Array<{ monster: string; level: number; elite: boolean }>;
  /** Fight length in seconds (real-time) or rounds times `rules.action.secondsPerTurn` (turn-based). */
  seconds: number;
}

export type RunCommand =
  /** Walk through a door of the current room. Entering a room with monsters starts its fight. */
  | { type: "move"; to: RoomId }
  /** The fight in the current room ended with the party standing or the leader down. */
  | { type: "endFight"; report: FightReport }
  /** Run from the fight (D16): back to the previous room, part of the pack left behind, downed are injured. */
  | { type: "flee"; report: FightReport }
  | { type: "openChest" }
  /** Use a supply. `member`: who drinks a heal (party index); ignored otherwise. */
  | { type: "useSupply"; supply: string; member?: number }
  /** Rest at the current room's camp, for free, once. */
  | { type: "camp" }
  /** Equip an item from the pack on a party member; what it replaces goes to the pack. */
  | { type: "equip"; item: number; member: number }
  /** Take an equipped item off (index into the member's `build.equipment`) and put it in the pack. */
  | { type: "unequip"; member: number; item: number }
  /** Break an item of the pack down into materials (D13). */
  | { type: "disassemble"; item: number }
  /** Leave the dungeon now (D16: any time out of combat, no penalty). */
  | { type: "extract" };

export type RunEvent =
  | { type: "moved"; from: RoomId; to: RoomId; minutes: number }
  /** Rooms the auto-map now draws. */
  | { type: "roomsSeen"; rooms: RoomId[] }
  | { type: "fightStarted"; room: RoomId; encounter: string; seed: number }
  | { type: "fightWon"; room: RoomId; minutes: number }
  | { type: "fled"; room: RoomId; to: RoomId; lost: ItemInstance[] }
  /** A downed character stood up after a won fight. */
  | { type: "stoodUp"; member: number; hp: number }
  | { type: "injured"; member: number; injury: Injury }
  | { type: "xpGained"; member: number; xp: number }
  | {
      type: "lootFound";
      source: "fight" | "chest";
      items: ItemInstance[];
      materials: Record<string, number>;
      supplies: Record<string, number>;
    }
  | { type: "chestOpened"; room: RoomId }
  | { type: "supplyUsed"; supply: string; left: number }
  | { type: "healed"; member: number; amount: number; hp: number }
  | { type: "rested"; minutes: number }
  | { type: "surveyed"; room: RoomId; rooms: RoomId[] }
  | { type: "equipped"; member: number; item: ItemInstance; replaced: ItemInstance[] }
  | { type: "unequipped"; member: number; item: ItemInstance }
  | { type: "disassembled"; item: ItemInstance; materials: Record<string, number> }
  /** The boss room's fight is won (GDD 6.7). */
  | { type: "runComplete"; room: RoomId }
  | { type: "runEnded"; outcome: RunOutcome };

export type RunResult =
  { ok: true; state: RunState; events: RunEvent[] } | { ok: false; error: string };

/** What the run brings home, for the end screen (and, from M3, the town). */
export interface RunSummary {
  outcome: RunOutcome | null;
  complete: boolean;
  minutes: number;
  /** Banked: the pack when extracted, nothing when wiped. */
  items: ItemInstance[];
  materials: Record<string, number>;
  surveys: number;
  /** Per party member: XP earned (kept even on a wipe, M2 proposal), levels it makes, injuries. */
  party: Array<{
    name: string;
    xp: number;
    levelsGained: number;
    level: number;
    injuries: Injury[];
  }>;
  roomsVisited: number;
  roomsTotal: number;
}
