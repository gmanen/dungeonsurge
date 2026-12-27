import type { Meeting, MeetingLine } from "../schemas/meetings.ts";
import { checkBuild } from "./builds.ts";
import type { Checker } from "./context.ts";
import { meetingBuilds } from "../companions.ts";

/** People met in the dungeon: they exist, they fit into the party, and their talk comes to its end. */
export const checkMeetings: Checker = (ctx) => {
  const { c, err, ids } = ctx;
  for (const m of c.meetings) {
    const where = `meetings.${m.id}`;
    const room = c.rooms.find((r) => r.id === m.room);
    if (!room) err(`${where}: unknown room "${m.room}"`);
    else if (!room.camp) err(`${where}: room "${m.room}" has no camp for them to be found at`);
    const who = m.members.map((x) => x.companion);
    for (const id of who) if (!ids.companions.has(id)) err(`${where}: unknown companion "${id}"`);
    if (new Set(who).size < who.length) err(`${where}: lists a companion twice`);
    const spots = m.members.flatMap((x) => (x.at ? [`${x.at.q},${x.at.r}`] : []));
    if (new Set(spots).size < spots.length) err(`${where}: two of them stand in the same place`);
    const full = new Set(
      (room?.furniture ?? [])
        .filter((f) => c.props.find((p) => p.id === f.prop)?.blocksMove)
        .map((f) => `${f.at.q},${f.at.r}`),
    ).add("0,0");
    if (spots.some((spot) => full.has(spot)))
      err(`${where}: one of them stands in the fire or in the furniture`);
    if (1 + who.length > c.rules.party.size)
      err(
        `${where}: ${1 + who.length} members with the player, but a party holds ${c.rules.party.size}`,
      );
    for (const build of meetingBuilds(c, m)) checkBuild(ctx, `${where}.${build.id}`, build);
    if (m.gift && !ids.items.has(m.gift.item)) err(`${where}: unknown gift "${m.gift.item}"`);
    if (!who.includes(m.again.who)) err(`${where}.again: "${m.again.who}" is not one of them`);
    checkTalk(m, "talk", err);
    checkTalk(m, "after", err);
    for (const line of m.after)
      if (line.shows !== undefined)
        err(
          `${where}: "${line.id}" shows something of the room they were found in, but is said later`,
        );
    for (const line of m.talk)
      if (line.shows !== undefined && !room?.furniture?.some((f) => f.prop === line.shows))
        err(`${where}: "${line.id}" shows "${line.shows}", which is not in the room`);
    for (const line of [...m.talk, ...m.after]) {
      const prop = c.props.find((p) => p.id === line.takes);
      if (line.takes !== undefined && !prop)
        err(`${where}: "${line.id}" takes unknown prop "${line.takes}"`);
      // What blocks the way would go on doing so.
      else if (prop?.blocksMove)
        err(`${where}: "${line.id}" takes the ${prop.name}, which is too big to pick up`);
    }
    const from = m.talk.findIndex((line) => line.id === m.resume);
    if (from < 0) err(`${where}: goes on from unknown line "${m.resume}"`);
  }
  for (const t of c.territories) {
    if (t.meeting === undefined) continue;
    const meeting = c.meetings.find((m) => m.id === t.meeting);
    const rooms = "rooms" in t.path ? t.path.rooms : [];
    if (!meeting) err(`territories.${t.id}: unknown meeting "${t.meeting}"`);
    else if (!rooms.includes(meeting.room))
      err(`territories.${t.id}: the meeting's room "${meeting.room}" is not on its main path`);
  }
};

function checkTalk(m: Meeting, part: "talk" | "after", err: (message: string) => void): void {
  const lines: readonly MeetingLine[] = m[part];
  const at = new Map(lines.map((line, i) => [line.id, i]));
  if (at.size < lines.length) err(`meetings.${m.id}.${part}: two lines have the same id`);
  lines.forEach((line, i) => {
    const where = `meetings.${m.id}.${part}.${line.id}`;
    if (!m.members.some((x) => x.companion === line.who))
      err(`${where}: "${line.who}" is not one of them`);
    if (line.to !== undefined && line.replies)
      err(`${where}: has answers, so they say what follows`);
    for (const to of [line.to, ...(line.replies ?? []).map((r) => r.to)]) {
      if (to === undefined) continue;
      const next = at.get(to);
      if (next === undefined) err(`${where}: leads to unknown line "${to}"`);
      else if (next <= i) err(`${where}: leads back to "${to}": talk only goes on`);
    }
    if (part === "after" && line.replies?.some((r) => r.leaves))
      err(`${where}: nobody breaks off the last talk`);
    for (const [, blank = ""] of line.text.matchAll(/\{(.*?)\}/g))
      if (blank !== "name") err(`${where}: nothing is known to put in for "{${blank}}"`);
  });
}
