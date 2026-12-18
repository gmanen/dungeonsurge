/**
 * The run log (M2): one sentence per `RunEvent`, like `log.ts` for a fight.
 * Names come from the run (party members' builds) and the data (rooms,
 * encounters, supplies, items, materials). Pure.
 */
import { indexContent, type Content } from "@dungeonsurge/content";
import type { RoomId, RunEvent, RunState } from "@dungeonsurge/core";
import { count } from "../text.ts";
import { itemLabel, itemsText, materialsText, suppliesText } from "./text.ts";

/** The name of a room of the run, from its template: "Rat nest". */
export function roomName(content: Content, state: RunState, id: RoomId): string {
  const room = state.rooms[id];
  if (!room) return "a room";
  return indexContent(content).rooms.get(room.template)?.name ?? room.template;
}

/** A party member by its place in the party: its build's name. */
export function memberName(state: RunState, member: number): string {
  return state.party[member]?.build.name ?? `Party member ${member + 1}`;
}

/** "the Rat nest", but "The Crypt Gate" keeps its own article. */
function the(name: string): string {
  return /^the\s/i.test(name) ? name : `the ${name}`;
}

/** First letter up, for a name that starts a sentence. */
function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const minutes = (n: number): string => count(n, "minute");

/**
 * One sentence for an event. `state` is the run after the command (rooms and
 * members keep their ids, so names read the same before and after).
 */
export function describeRunEvent(content: Content, state: RunState, event: RunEvent): string {
  const index = indexContent(content);
  const room = (id: RoomId): string => the(roomName(content, state, id));
  const who = (member: number): string => memberName(state, member);
  switch (event.type) {
    case "moved":
      return `The party walks into ${room(event.to)} (${minutes(event.minutes)}).`;
    case "roomsSeen":
      return event.rooms.length === 1
        ? "A door leads on to a room the map did not show."
        : `Doors lead on to ${count(event.rooms.length, "room")} the map did not show.`;
    case "fightStarted": {
      const encounter = index.encounters.get(event.encounter)?.name ?? event.encounter;
      return `Monsters in ${room(event.room)}: ${encounter}. The fight begins.`;
    }
    case "fightWon":
      return `${capital(room(event.room))} is cleared (${minutes(event.minutes)}).`;
    case "fled": {
      const lost =
        event.lost.length > 0
          ? `leaving ${itemsText(content, event.lost)} behind`
          : "without losing anything from the pack";
      return `The party flees ${room(event.room)} back to ${room(event.to)}, ${lost}.`;
    }
    case "stoodUp":
      return `${who(event.member)} stands up again with ${event.hp} HP.`;
    case "injured":
      return `${who(event.member)} is injured for ${count(event.injury.runs, "run")}: ${event.injury.cause}`;
    case "xpGained":
      return `${who(event.member)} gains ${event.xp} XP.`;
    case "lootFound": {
      const parts = [
        ...event.items.map((item) => itemLabel(content, item).text),
        ...[materialsText(content, event.materials)].filter(Boolean),
        ...[suppliesText(content, event.supplies)].filter(Boolean),
      ];
      const where = event.source === "chest" ? "In the chest" : "Left by the monsters";
      return parts.length > 0
        ? `${where}: ${parts.join("; ")}.`
        : `${where}: nothing worth taking.`;
    }
    case "chestOpened":
      return `The party opens the chest in ${room(event.room)}.`;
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
        ? `${capital(room(event.room))} is surveyed: what the ${count(event.rooms.length, "room")} next to it ${event.rooms.length === 1 ? "holds is" : "hold is"} on the map.`
        : `${capital(room(event.room))} is surveyed.`;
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
      return `${capital(room(event.room))} is won: the run is complete. Leave the dungeon to keep what you found.`;
    case "runEnded":
      return event.outcome === "extracted"
        ? "The party leaves the dungeon with everything in the pack."
        : "Your character is down: the run is over, and the pack is lost.";
  }
}
