/**
 * M2, one run, second design (Guillaume, 18 Dec 2026; GDD 6.7): a run is one
 * contiguous dungeon, explored in real time. The party sees only what its
 * line of sight and its light reach; monsters notice it when they see it, and
 * the fight is played where it starts, on the dungeon's own floor, by the
 * combat engine. The run follows a main path of a few legs (its
 * shape on the global dungeon map, D14) with side paths off it.
 *
 * Same principles as combat: `RunState` is plain JSON; it changes only
 * through `stepRun` (time passes: walking, sight, fights) and
 * `applyRunCommand` (out-of-combat actions), which return a new state and
 * the events that happened, or a sentence for the player. Same seed and
 * inputs, same run.
 *
 * Coordinates: the dungeon is a hex map in axial coordinates; points are
 * `Vec`s from space.ts (hexToWorld). Fights use the same.
 */
import type { CharacterBuild, EliteSpec, ItemInstance } from "@dungeonsurge/content";
import type { CombatEvent, CombatInput, CombatState, Pressure, UnitId } from "../combat/types.ts";
import type { HexKey } from "../grid.ts";
import type { Hex } from "../hex.ts";
import type { Vec } from "../space.ts";

export type RoomId = string;

/** Compass directions of the main path's legs, on the global dungeon map. */
export type Heading = "north" | "east" | "south" | "west";

/** A leg of the main path: so many rooms heading one way. */
export interface Leg {
  heading: Heading;
  rooms: number;
}

export interface Room {
  id: RoomId;
  /** Room template id (rooms.json). */
  template: string;
  /** The room's middle, and every floor hex of it (corridors are not rooms). */
  centre: Hex;
  hexes: HexKey[];
  /** Rooms a corridor leads to. Both ways. */
  links: RoomId[];
  /** On the main path (index of its leg), or on a side path. */
  path: { main: true; leg: number } | { main: false; branch: number };
  forced: boolean;
  /** Seen at least once (a hex of it was visible), entered, surveyed. */
  seen: boolean;
  visited: boolean;
  surveyed: boolean;
  /**
   * It lies behind a way that is shut, which nobody has to go: the prop that shuts it, and the room that way starts
   * from. It has no `links` until the way is open.
   */
  behind?: { door: string; from: RoomId };
}

/** One prop standing on the map (props.json). */
export interface PlacedProp {
  id: string;
  prop: string;
  hex: Hex;
  /** The neighbour it faces, where its scene says: 0 is east, then clockwise in steps of 60 degrees. */
  faces?: number;
  /** A chest that was opened, a camp that was rested at. */
  used?: boolean;
  /** A trap somebody has stepped on: the run time at which it goes off. */
  goesOffAt?: number;
  /** Hidden, and somebody has had a hunch about it: nobody has another. */
  felt?: boolean;
}

/** A monster of a group, at home or not, alive or not. */
export interface GroupMonster {
  monster: string;
  elite?: EliteSpec;
  /** Where it waits while asleep. */
  home: Hex;
  down: boolean;
  /** Health it is still short of since newcomers fought it and fell or ran. */
  wounds?: number;
  /** It comes with this wave of its encounter, counted from 0, and is not to be seen until then. */
  wave?: number;
}

/** The monsters of one room, from one encounter of its template. */
export interface MonsterGroup {
  id: string;
  room: RoomId;
  encounter: string;
  monsters: GroupMonster[];
  /**
   * asleep: waiting at home, not in any fight. fighting: in `fight`. dead: every monster down. hidden: nobody sees them,
   * and they see nobody, until a choice at `event` calls them.
   */
  state: "asleep" | "fighting" | "dead" | "hidden";
  /** The prop of the odd encounter they belong to (events.json). */
  event?: string;
  /** Run time until which an asleep group does not notice the party: it has just gone home after the party escaped it. */
  calmUntil?: number;
}

export interface DungeonMap {
  biome: string;
  /** Every walkable hex (props that block movement stand on floor hexes). Everything else is rock. */
  floor: HexKey[];
  rooms: Record<RoomId, Room>;
  entrance: RoomId;
  /** Where the party arrives. */
  start: Hex;
  props: PlacedProp[];
  /** The main path, from the entrance: the run's shape on the global map (D14). */
  legs: Leg[];
  /** The room at the end of the main path. */
  end: RoomId;
}

export interface Injury {
  /** Runs the character will miss or be weakened for (D16: 1 to 3). Tracked across runs from M3. */
  runs: number;
  cause: string;
}

/** One character of the party, in party order (the leader first, D21). */
export interface RunMember {
  build: CharacterBuild;
  /** Current HP, max from `memberMaxHp`. Kept up to date from the fight while one runs. */
  hp: number;
  downed: boolean;
  injuries: Injury[];
  xp: number;
  /** Where the character stands while exploring (world point). In a fight, its unit's body is the truth. */
  pos: Vec;
  /** Facing, radians, for drawing. */
  angle: number;
}

/** A companion's own wandering while the party explores a room. */
export interface Roam {
  /** The hex it walks to, or null when it stands about. */
  to: Hex | null;
  /** The prop it walks over to, to toy with it (or, with `idle`, to warm itself). */
  prop: string | null;
  /** What it does at rest (idles.json), or is on its way to do; null: it just stands. See `idleOf`. */
  idle: string | null;
  /** What it did last at rest, so as not to do it again right away. */
  last: string | null;
  /** It stays where it is until then. */
  restUntil: number;
  /** Busy at a prop until then. */
  busyUntil: number;
}

/** What the party carries out only if it leaves (D2: at risk until extraction). */
export interface Pack {
  items: ItemInstance[];
  materials: Record<string, number>;
  /** Rooms surveyed this run (GDD 6.6 placeholder). */
  surveys: number;
}

/** A fight in progress, on the dungeon's floor. */
export interface LocalFight {
  /** Its units: the standing party members, then the groups' monsters. */
  combat: CombatState;
  /** Who each unit of the fight is. */
  units: Record<UnitId, { member: number } | { group: string; monster: number }>;
  groups: string[];
  /** Fight seconds since a fighting monster last saw a standing party member (escape, D16). */
  unseenFor: number;
  /** Fight seconds the leader has been far from every monster of the fight (escape, D16). */
  awayFor: number;
}

/** Somebody met in the dungeon who is not in the party yet. */
export interface MetPerson {
  build: CharacterBuild;
  pos: Vec;
  angle: number;
}

/** The territory's meeting (meetings.json), in this run. */
export interface RunMeeting {
  id: string;
  room: RoomId;
  /** Those who wait to be spoken to; nobody once they have joined. */
  people: MetPerson[];
}

/** What a run was fitted to as it began: the party, and the difficulty the player chose. All shares are 1 for "as made". */
export interface RunScale {
  /** Id in difficulties.json. */
  difficulty: string;
  /** The level the run is played at. */
  level: number;
  /** Levels its monsters are above (or below) what monsters.json says. */
  levels: number;
  /** Shares of monsters.json: health, and harm done. */
  health: number;
  damage: number;
  /** Things found, times this many. */
  loot: number;
  /** Gear better than common is this many times as likely. */
  rarity: number;
  /** The share of draughts and rations there is, at the start and among what is found. */
  healing: number;
  /** On everybody's share of the XP. */
  xp: number;
  /** How close its monsters' blows come. */
  pressure: Pressure;
}

/** Something the party has found: its kind (finds.json) and where it is. */
export interface Found {
  kind: string;
  at: Hex;
}

/** A door with a puzzle to it (puzzles.json), in this run. Props are given by their ids on the map. */
export interface RunPuzzle {
  puzzle: string;
  door: string;
  /** What is to be touched, or, for dials, the stone that gives each of them away. */
  pieces: string[];
  /** For an order: the pieces (by place in `pieces`) as they have to be touched. For dials: the right sign of each. */
  answer: number[];
  /** For an order: those touched so far. For fires: 1 for each that burns. For dials: the sign each shows. */
  at: number[];
  solved: boolean;
}

/** What a trap has left in the air (traps.json `cloud`). */
export interface Cloud {
  trap: string;
  at: Hex;
  /** Run time at which it hurts whoever is in it next, and at which it is gone. */
  bitesAt: number;
  until: number;
}

export type RunOutcome = "extracted" | "wiped";

export interface RunState {
  version: 2;
  territory: string;
  seed: number;
  /** Null: played as the territory was made. */
  scale: RunScale | null;
  rngState: number;
  map: DungeonMap;
  groups: MonsterGroup[];
  party: RunMember[];
  pack: Pack;
  supplies: Record<string, number>;
  /** Of these, how many are lent for this run only (the territory's own). They are used first, and do not go home. */
  lent: Record<string, number>;
  /** Seconds of exploring and fighting since the run began. */
  time: number;
  /** The run clock (D3), in dungeon minutes. */
  minutes: number;
  /** Every hex the party has seen: the auto-map. Sorted keys. */
  explored: HexKey[];
  /** Where the leader is walking to while exploring (a click), or null. */
  goal: Hex | null;
  /** The leader is sprinting: moving, and faster than a walk. Nobody notices anything hidden meanwhile. */
  sprinting: boolean;
  /** The last room with a camp the party was in: where newcomers wake when they fall. */
  refuge: RoomId;
  fight: LocalFight | null;
  /** People to be found in this dungeon, or null. */
  meeting: RunMeeting | null;
  /** Per companion (party index), the time its next ambient interaction may happen. */
  ambientAt: Record<number, number>;
  /** Per companion (party index), what it does while the party explores a room. */
  roam: Record<number, Roam>;
  /** Props a companion has toyed with, and who: none toys with the same one twice. */
  touched: Record<string, number[]>;
  /** What the party has found, each thing once, in the order it was found. */
  finds: Found[];
  /** Doors with a puzzle to them. */
  puzzles: RunPuzzle[];
  clouds: Cloud[];
  /** The party searches the spot the leader stands on until this run time; null when it doesn't. */
  searchUntil: number | null;
  /** How many hidden things there were as the run began. */
  hidden: number;
  /** The boss room's fight has been won. */
  complete: boolean;
  outcome: RunOutcome | null;
}

/** What the player does during one step. */
export interface RunInput {
  /** Exploring: walk this way (unit vector or zero), as the walking keys say. Overrides `goal`. */
  move?: Vec;
  /** Exploring: walk there along the shortest way (a click on the map). null clears it. */
  goTo?: Hex | null;
  /** Exploring: sprint rather than walk, wherever the leader is going. */
  sprint?: boolean;
  /** In a fight: what the player's character does. */
  fight?: CombatInput;
}

export type RunCommand =
  /** Open a chest or a door, take a trap apart, or rest at a camp, standing next to its prop (out of combat). */
  | { type: "useProp"; prop: string }
  /** Choose what to do at an odd encounter, standing next to its prop (events.json; `choice` counted from 0). */
  | { type: "answer"; prop: string; choice: number }
  /** Turn a dial of a door to its next sign, standing next to it (counted from 0). */
  | { type: "turnDial"; prop: string; dial: number }
  /** Search the spot: takes a moment of standing still, and finds everything hidden close by. */
  | { type: "search" }
  /** `member`: who drinks a heal (party index). Survey kits survey the room the leader stands in. */
  | { type: "useSupply"; supply: string; member?: number }
  | { type: "equip"; item: number; member: number }
  | { type: "unequip"; member: number; item: number }
  | { type: "disassemble"; item: number }
  /** The people met in the room the leader stands in come along: their talk is over. */
  | { type: "welcome" }
  /** Leave the dungeon now (D16: any time out of combat). */
  | { type: "extract" };

export type RunEvent =
  /** The party entered a room for the first time. */
  | { type: "roomEntered"; room: RoomId }
  /** The party found something worth telling (finds.json), for the first time. */
  | ({ type: "found" } & Found)
  /** Somebody noticed what a prop really is. `prop`: its id on the map. */
  | { type: "noticed"; member: number; prop: string }
  /** Somebody feels that something is hidden near by, and doesn't know where. */
  | { type: "hunch"; member: number; line: string }
  /** The party has begun to search the spot; it takes so many seconds. */
  | { type: "searching"; seconds: number }
  /** It is done: these props have turned out to be something else. */
  | { type: "searched"; props: string[] }
  /** A piece of a puzzle was touched, or a clue read. `back`: it was the wrong one, and all begins anew. */
  | { type: "puzzleTouched"; prop: string; line: string; back: boolean }
  /** The leader stepped on a trap: it goes off at that prop in so many seconds, and hurts whoever is within `radius` hexes. */
  | { type: "trapStepped"; prop: string; trap: string; seconds: number; radius: number }
  | { type: "trapSprung"; prop: string; trap: string }
  | { type: "trapDisarmed"; prop: string; trap: string; member: number; line: string }
  /** Hurt, but not in a fight. */
  | { type: "hurt"; member: number; amount: number; hp: number }
  /** A way that was shut is open: `rooms` are the two it joins. */
  | { type: "opened"; prop: string; member: number; line: string; rooms: RoomId[] }
  /** A choice at an odd encounter, and what came of it. */
  | { type: "answered"; prop: string; event: string; choice: number; member: number; text: string }
  /** Every trap and hidden way still unknown is known now; these props. */
  | { type: "revealed"; props: string[] }
  /** No trap works any more. */
  | { type: "trapsDead" }
  /** Monsters saw the party: a fight begins here. `spottedBy`: the group that saw it first. */
  | { type: "fightStarted"; groups: string[]; spottedBy: string }
  /** Another group saw the party during a fight, and comes in. */
  | { type: "fightJoined"; group: string }
  /** What happened in the fight. */
  | { type: "fight"; events: CombatEvent[] }
  | { type: "fightWon"; groups: string[] }
  /** The party got away (D16): the monsters go home, part of the pack was dropped. */
  | { type: "escaped"; groups: string[]; lost: ItemInstance[] }
  /** Newcomers fell and wake in this room, nothing lost (`newcomers` in territories.json). */
  | { type: "rescued"; room: RoomId }
  /** A map was laid out: these rooms are on the auto-map now. */
  | { type: "charted"; rooms: RoomId[] }
  /** People met in the dungeon are members of the party from now on. */
  | { type: "joined"; members: number[] }
  /** The leader cannot go on without the people of this room (it stopped there). */
  | { type: "heldBack"; room: RoomId }
  | { type: "stoodUp"; member: number; hp: number }
  | { type: "injured"; member: number; injury: Injury }
  | { type: "xpGained"; member: number; xp: number }
  /** A companion did something with a prop it likes (flavour). `line` is the sentence. */
  | {
      type: "ambient";
      member: number;
      prop: string;
      /** The animation to play (interests.json `action`). */
      action: string;
      /** For the log: what it did. */
      line: string;
      /** Said aloud, only when another companion stands close, who answers. */
      say?: string;
      reply?: { member: number; line: string };
    }
  | {
      type: "lootFound";
      source: "fight" | "chest" | "gift" | "trap" | "event";
      items: ItemInstance[];
      materials: Record<string, number>;
      supplies: Record<string, number>;
    }
  /** Companions picked up materials for their own craft. */
  | {
      type: "craftFound";
      finds: Array<{ member: number; materials: Record<string, number> }>;
    }
  | { type: "propUsed"; prop: string }
  | { type: "supplyUsed"; supply: string; left: number }
  | { type: "healed"; member: number; amount: number; hp: number }
  | { type: "rested"; minutes: number }
  | { type: "surveyed"; room: RoomId; rooms: RoomId[] }
  | { type: "equipped"; member: number; item: ItemInstance; replaced: ItemInstance[] }
  | { type: "unequipped"; member: number; item: ItemInstance }
  | { type: "disassembled"; item: ItemInstance; materials: Record<string, number> }
  | { type: "runComplete"; room: RoomId }
  | { type: "runEnded"; outcome: RunOutcome };

export type RunResult =
  { ok: true; state: RunState; events: RunEvent[] } | { ok: false; error: string };

export interface RunStep {
  state: RunState;
  events: RunEvent[];
}

export interface RunSummary {
  outcome: RunOutcome | null;
  complete: boolean;
  minutes: number;
  items: ItemInstance[];
  materials: Record<string, number>;
  surveys: number;
  party: Array<{
    name: string;
    /** Earned on this run. */
    xp: number;
    /** What they have towards the level after `level`, earlier runs counted in. */
    towardsNext: { xp: number; of: number };
    levelsGained: number;
    level: number;
    injuries: Injury[];
  }>;
  /** What the party found on the way, brought home or not. */
  finds: Found[];
  /** Of what was hidden as the run began, how much the party has found. */
  secrets: { found: number; of: number };
  roomsVisited: number;
  roomsTotal: number;
  /** The run's shape for the global map (D14). */
  legs: Leg[];
}
