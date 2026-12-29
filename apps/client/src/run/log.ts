/**
 * The run log (M2): one sentence per `RunEvent`.
 * Names come from the run (party members' builds, rooms, monster groups,
 * props) and the data (room templates, encounters, props, supplies, items,
 * materials). Pure.
 */
import { indexContent, type Content } from "@dungeonsurge/content";
import { hexKey, type Hex, type RoomId, type RunEvent, type RunState } from "@dungeonsurge/core";
import { andList, count } from "../text.ts";
import { itemLabel, itemsText, materialsText, suppliesText } from "./text.ts";

/** The name of a room of the run, from its template: "Rat nest". */
export function roomName(content: Content, state: RunState, id: RoomId): string {
  const room = state.map.rooms[id];
  if (!room) return "a room";
  return indexContent(content).rooms.get(room.template)?.name ?? room.template;
}

/** The room a hex belongs to, or null in a corridor. */
export function roomAt(state: RunState, at: Hex): RoomId | null {
  const key = hexKey(at);
  for (const room of Object.values(state.map.rooms)) {
    if (room.hexes.includes(key)) return room.id;
  }
  return null;
}

/** A party member by its place in the party: its build's name. */
export function memberName(state: RunState, member: number): string {
  return state.party[member]?.build.name ?? `Party member ${member + 1}`;
}

/** A monster group by its encounter's name: "Goblin den". */
export function groupName(content: Content, state: RunState, id: string): string {
  const group = state.groups.find((g) => g.id === id);
  if (!group) return "the monsters";
  return indexContent(content).encounters.get(group.encounter)?.name ?? group.encounter;
}

/** A monster group as it is met: "a lone rat", "the Weaver", "Hask". */
function metGroup(content: Content, state: RunState, id: string): string {
  const group = state.groups.find((g) => g.id === id);
  const known = group && indexContent(content).encounters.get(group.encounter);
  return known?.who ?? the(groupName(content, state, id));
}

/** A monster group that is known by now: "the lone rat", "the Weaver", "Hask". */
function theGroup(content: Content, state: RunState, id: string): string {
  return metGroup(content, state, id).replace(/^an? /, "the ");
}

/** A prop standing on the map, by its data name ("old campfire"). */
export function propName(content: Content, state: RunState, id: string): string {
  const placed = state.map.props.find((p) => p.id === id);
  const prop = placed ? indexContent(content).props.get(placed.prop) : undefined;
  return prop?.name ?? placed?.prop ?? "thing";
}

/** In a sentence: "the Rat nest", "the Crypt Gate" with its own article, "the smith's chest", and "Hask's hall" without one. */
export function the(name: string): string {
  if (/^the\s/i.test(name)) return `t${name.slice(1)}`;
  return /^\p{Lu}\S*'s\s/u.test(name) ? name : `the ${name}`;
}

/** "a cracked wall", "an iron-bound door", "fallen stones". */
function a(name: string): string {
  if (/[^s]s$/.test(name)) return name;
  return `${/^[aeiou]/i.test(name) ? "an" : "a"} ${name}`;
}

/** First letter up, for a name that starts a sentence. */
export function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "Spotted by a lone rat!": the banner when monsters notice the party. */
export function spottedText(content: Content, state: RunState, group: string): string {
  return `Spotted by ${metGroup(content, state, group)}!`;
}

const minutes = (n: number): string => count(n, "minute");

/**
 * One sentence for an event, or null for the blows of a fight, which are seen. `before` and `after` are the run around
 * the step or the command: names are read from whichever still has them.
 */
export function describeRunEvent(
  content: Content,
  before: RunState,
  after: RunState,
  event: RunEvent,
): string | null {
  const index = indexContent(content);
  const room = (id: RoomId): string => the(roomName(content, after, id));
  const who = (member: number): string => memberName(after, member);
  const groups = (ids: readonly string[]): string =>
    andList(ids.map((id) => theGroup(content, before, id)));
  switch (event.type) {
    case "roomEntered":
      return `The party enters ${room(event.room)}.`;
    case "found":
      return `${index.finds.get(event.kind)?.name ?? event.kind} found.`;
    case "noticed":
      return `${who(event.member)} notices ${a(propName(content, after, event.prop))}.`;
    case "hunch":
      return event.line;
    case "searching":
      return "The party searches the walls and the floor.";
    case "searched":
      return event.props.length === 0
        ? "There is nothing here."
        : `Hidden until now: ${andList(event.props.map((id) => a(propName(content, after, id))))}.`;
    case "puzzleTouched":
      return event.line;
    case "trapStepped":
      return `Something gives way under ${who(0)}'s foot. Get away from there!`;
    case "trapSprung":
      return index.traps.get(event.trap)?.lines.sprung ?? "A trap goes off.";
    case "hurt":
      return `${who(event.member)} loses ${event.amount} HP (${event.hp} left).`;
    case "trapDisarmed":
    case "opened":
      return event.line;
    case "answered":
      return event.text;
    case "revealed":
      return `The party knows now where to find ${
        event.props.length === 1
          ? a(propName(content, after, event.props[0]!))
          : `${event.props.length} hidden things`
      }.`;
    case "trapsDead":
      return "No trap in here works any more.";
    case "fightStarted":
      return `${spottedText(content, before, event.spottedBy)} The fight begins.`;
    case "fightJoined":
      return `${capital(metGroup(content, before, event.group))} joins the fight.`;
    case "fight":
      return null;
    case "fightWon":
      return `${capital(groups(event.groups))} ${event.groups.length === 1 ? "is" : "are"} beaten.`;
    case "escaped": {
      const lost =
        event.lost.length > 0
          ? `, leaving ${itemsText(content, event.lost)} behind`
          : " without losing anything from the pack";
      return `The party gets away from ${groups(event.groups)}${lost}. The monsters go back to their lair.`;
    }
    case "rescued":
      return `${who(0)} wakes in ${room(event.room)}, sore, with everything still in the pack.`;
    case "joined":
      return `${andList(event.members.map(who))} ${event.members.length === 1 ? "joins" : "join"} the party.`;
    // Said by those who stand in the way.
    case "heldBack":
      return null;
    case "stoodUp":
      return `${who(event.member)} stands up again with ${event.hp} HP.`;
    case "injured":
      return `${who(event.member)} is injured for ${count(event.injury.runs, "run")}: ${event.injury.cause}`;
    case "xpGained":
      return `${who(event.member)} gains ${event.xp} XP.`;
    case "ambient":
      return event.line;
    case "lootFound": {
      const parts = [
        ...event.items.map((item) => itemLabel(content, item).text),
        ...[materialsText(content, event.materials)].filter(Boolean),
        ...[suppliesText(content, event.supplies)].filter(Boolean),
      ];
      const where = {
        chest: "In the chest",
        fight: "Left by the monsters",
        gift: "Given to you",
        trap: "Saved from the trap",
        event: "Found",
      }[event.source];
      return parts.length > 0
        ? `${where}: ${parts.join("; ")}.`
        : `${where}: nothing worth taking.`;
    }
    case "craftFound":
      return `${andList(event.finds.map((f) => `${who(f.member)} finds ${materialsText(content, f.materials)}`))}.`;
    case "propUsed": {
      const placed = before.map.props.find((p) => p.id === event.prop);
      const prop = placed ? index.props.get(placed.prop) : undefined;
      const name = the(propName(content, before, event.prop));
      if (prop?.chest) return `The party opens ${name}.`;
      if (prop?.camp) return `The party settles by ${name}.`;
      return `The party uses ${name}.`;
    }
    case "supplyUsed": {
      const name = index.supplies.get(event.supply)?.name ?? event.supply;
      return `${name} used (${event.left} left).`;
    }
    case "healed":
      return `${who(event.member)} gets back ${event.amount} HP (${event.hp} now).`;
    case "rested":
      return `The party rests for ${minutes(event.minutes)}.`;
    case "surveyed":
      return event.rooms.length > 0
        ? `${capital(room(event.room))} is surveyed: the ${count(event.rooms.length, "room")} next to it ${event.rooms.length === 1 ? "is" : "are"} on the map.`
        : `${capital(room(event.room))} is surveyed.`;
    case "charted":
      return `The map shows ${count(event.rooms.length, "room")} the party had not found.`;
    case "equipped": {
      const replaced =
        event.replaced.length > 0 ? `; ${itemsText(content, event.replaced)} goes to the pack` : "";
      return `${who(event.member)} equips ${itemLabel(content, event.item).text}${replaced}.`;
    }
    case "unequipped":
      return `${who(event.member)} takes off ${itemLabel(content, event.item).name}: it goes to the pack.`;
    case "disassembled": {
      const into = materialsText(content, event.materials);
      return into
        ? `${itemLabel(content, event.item).name} is broken down into ${into}.`
        : `${itemLabel(content, event.item).name} is broken down, and nothing could be saved.`;
    }
    case "runComplete":
      return `${index.territories.get(after.territory)?.endings.beaten.title ?? "The boss is beaten"}. The way back is open.`;
    case "runEnded":
      return event.outcome === "extracted"
        ? "The party leaves the dungeon with everything in the pack."
        : "Your character is down: the run is over, and the pack is lost.";
  }
}
