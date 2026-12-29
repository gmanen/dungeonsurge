import type { DungeonEvent, Prop, Puzzle, Trap } from "../schemas/index.ts";
import { isGameplay } from "../schemas/index.ts";
import type { Checker } from "./context.ts";

/**
 * What a dungeon hides: doors, traps and odd encounters name real things,
 * whatever is hidden can be found, every way that is shut can be opened, and
 * a prop says which trap or encounter it is.
 */
export const checkSecrets: Checker = ({ c, err, ids }) => {
  const props = new Map(c.props.map((p) => [p.id, p]));
  const rooms = new Map(c.rooms.map((r) => [r.id, r]));
  const craft = (where: string, id: string) => {
    if (!ids.crafts.has(id)) err(`${where}: unknown craft "${id}"`);
    else if (!c.companions.some((p) => p.craft === id))
      err(`${where}: no companion has the craft "${id}"`);
  };
  const known = (where: string, id: string): Prop | undefined => {
    const prop = props.get(id);
    if (!prop) err(`${where}: unknown prop "${id}"`);
    return prop;
  };
  const loot = (where: string, id: string) => {
    if (!ids.loot.has(id)) err(`${where}: unknown loot table "${id}"`);
  };

  for (const p of c.props) {
    const where = `props.${p.id}`;
    if (p.find !== undefined && !ids.finds.has(p.find)) err(`${where}: unknown find "${p.find}"`);
    if (p.trap !== undefined && !ids.traps.has(p.trap)) err(`${where}: unknown trap "${p.trap}"`);
    if (p.puzzle !== undefined && !ids.puzzles.has(p.puzzle))
      err(`${where}: unknown puzzle "${p.puzzle}"`);
    if (p.event !== undefined && !ids.events.has(p.event))
      err(`${where}: unknown event "${p.event}"`);
    if (p.hidden) {
      const found = known(`${where}.hidden`, p.hidden.becomes);
      if (found?.hidden) err(`${where}: becomes "${found.id}", which is hidden as well`);
      if (found && (found.blocksMove !== p.blocksMove || found.blocksSight !== p.blocksSight))
        err(`${where}: "${found.id}" must block the way and the view as it does itself`);
      if (p.hidden.eye) craft(`${where}.hidden.eye`, p.hidden.eye);
      const { count, props: signs } = p.hidden.signs;
      if (count.min > count.max)
        err(`${where}.hidden.signs: count.min ${count.min} is above count.max ${count.max}`);
      for (const { prop: id } of signs) {
        const sign = known(`${where}.hidden.signs`, id);
        if (sign?.blocksMove || sign?.blocksSight)
          err(`${where}.hidden.signs: "${id}" must lie flat, so that nothing is in the way`);
        if (sign && (sign.hidden || isGameplay(sign)))
          err(`${where}.hidden.signs: "${id}" already has another use`);
      }
      const level = c.hiding.find((h) => h.id === p.hidden?.level);
      if (!level) err(`${where}.hidden: unknown level "${p.hidden.level}"`);
      else {
        if (p.hidden.eye && !level.eye)
          err(`${where}.hidden: nobody has an eye for what is hidden as well as "${level.id}"`);
        if (level.hunch && !p.hidden.hunch)
          err(`${where}.hidden: "${level.id}" gives a hunch, but there are no words for it`);
        if (!p.blocksMove && !level.notice)
          err(
            `${where}.hidden: nobody could see what is hidden as "${level.id}" before stepping on it`,
          );
      }
      if (
        p.find ||
        p.door ||
        p.trap ||
        p.event ||
        p.puzzle ||
        p.chest ||
        p.camp ||
        p.interests ||
        p.light
      )
        err(`${where}: is hidden, so it can be nothing else until somebody notices it`);
    }
    if (p.door) {
      const open = known(`${where}.door`, p.door.opens);
      if (open?.blocksMove || open?.blocksSight)
        err(`${where}: opens into "${open.id}", which still blocks the way or the view`);
      if (!p.blocksMove || !p.blocksSight)
        err(`${where}: is a door, so it must block both the way and the view while it is shut`);
      if (p.door.craft) craft(`${where}.door`, p.door.craft);
    }
  }

  const checkPuzzle = (z: Puzzle) => {
    const where = `puzzles.${z.id}`;
    const { rule } = z;
    const part = (id: string): Prop | undefined => {
      const prop = known(where, id);
      if (prop && prop.puzzle !== z.id)
        err(`${where}: "${id}" does not say that it is a part of this puzzle`);
      return prop;
    };
    const door = part(z.door);
    if (door && (!door.door || door.door.craft))
      err(`${where}: "${z.door}" is no door that anybody may open`);
    /** Something to walk up to. */
    const thing = (id: string) => {
      const prop = part(id);
      if (prop && !prop.blocksMove) err(`${where}: "${id}" must block the way`);
      if (prop && (prop.door || prop.hidden || prop.chest || prop.camp || prop.interests))
        err(`${where}: "${id}" already has another use`);
    };
    if (rule.kind === "dials") return thing(rule.clue);
    const pieces = rule.kind === "order" ? rule.pieces : [rule.piece];
    for (const { prop, lit } of pieces) {
      thing(prop);
      thing(lit);
      if (prop === lit) err(`${where}: "${prop}" looks the same once it is touched`);
    }
    if (rule.count.min < 2) err(`${where}: count.min must be at least 2`);
    if (rule.count.min > rule.count.max)
      err(`${where}: count.min ${rule.count.min} is above count.max ${rule.count.max}`);
    if (rule.kind === "order" && rule.count.max > rule.pieces.length)
      err(`${where}: up to ${rule.count.max} pieces, but only ${rule.pieces.length} kinds`);
    if (rule.kind === "order" && !z.text.includes("{order}"))
      err(`${where}: its text does not say the {order}, so nobody could know it`);
  };
  c.puzzles.forEach(checkPuzzle);

  const checkTrap = (t: Trap) => {
    const where = `traps.${t.id}`;
    const prop = known(where, t.prop);
    if (prop) {
      const found = props.get(prop.hidden?.becomes ?? "");
      if (!prop.hidden) err(`${where}: its prop "${prop.id}" is not hidden`);
      else if (found && found.trap !== t.id)
        err(`${where}: "${found.id}", once noticed, does not say that it is this trap`);
      if (prop.blocksMove) err(`${where}: nobody can step on "${prop.id}", which blocks the way`);
    }
    for (const id of [t.leaves.sprung, t.leaves.disarmed])
      if (known(where, id)?.blocksMove) err(`${where}: leaves "${id}", which blocks the way`);
    craft(where, t.craft);
    loot(where, t.salvage);
  };
  c.traps.forEach(checkTrap);

  const checkEvent = (e: DungeonEvent) => {
    const where = `events.${e.id}`;
    const prop = known(where, e.prop);
    if (prop) {
      if (prop.event !== e.id)
        err(`${where}: its prop "${prop.id}" does not say that it is this event`);
      if (prop.chest || prop.camp || prop.door || prop.trap || prop.hidden || prop.interests)
        err(`${where}: its prop "${prop.id}" already has another use`);
      if (!prop.blocksMove) err(`${where}: its prop "${prop.id}" must block the way`);
    }
    if (e.find !== undefined && !ids.finds.has(e.find)) err(`${where}: unknown find "${e.find}"`);
    e.choices.forEach((choice, i) => {
      const at = `${where}, choice ${i + 1}`;
      const { needs } = choice;
      if (needs && "supply" in needs && !ids.supplies.has(needs.supply))
        err(`${at}: needs unknown supply "${needs.supply}"`);
      if (needs && "craft" in needs) craft(at, needs.craft);
      for (const { effects } of choice.outcomes)
        for (const effect of effects) if (effect.kind === "loot") loot(at, effect.loot);
    });
    if (e.choices.every((choice) => choice.needs))
      err(`${where}: every choice needs something, so some parties could do nothing here`);
  };
  c.events.forEach(checkEvent);

  for (const t of c.territories) {
    const { secrets } = t;
    if (!secrets) continue;
    const where = `territories.${t.id}.secrets`;
    for (const kind of ["hidden", "locked", "puzzles", "traps", "events"] as const) {
      const { min, max } = secrets[kind].count;
      if (min > max) err(`${where}.${kind}: count.min ${min} is above count.max ${max}`);
    }
    const room = (at: string, id: string) => {
      const found = rooms.get(id);
      if (!found) err(`${at}: unknown room "${id}"`);
      else if (found.encounters || found.camp || found.boss)
        err(`${at}: "${id}" has monsters or a camp, which nobody may miss behind a shut way`);
    };
    const { hidden, locked, puzzles, traps, events } = secrets;
    if (traps.harmless.min > traps.harmless.max)
      err(
        `${where}.traps: harmless.min ${traps.harmless.min} is above harmless.max ${traps.harmless.max}`,
      );
    for (const { door } of hidden.doors) {
      const wall = known(`${where}.hidden`, door);
      if (wall && !(wall.hidden && props.get(wall.hidden.becomes)?.door))
        err(`${where}.hidden: "${wall.id}" is no hidden door`);
    }
    for (const { puzzle } of puzzles.kinds)
      if (!ids.puzzles.has(puzzle)) err(`${where}.puzzles: unknown puzzle "${puzzle}"`);
    if (puzzles.kinds.length < puzzles.count.max)
      err(`${where}.puzzles: up to ${puzzles.count.max}, but only ${puzzles.kinds.length} kinds`);
    for (const r of puzzles.rooms) room(`${where}.puzzles`, r.room);
    for (const r of hidden.rooms) room(`${where}.hidden`, r.room);
    for (const r of locked.rooms) {
      room(`${where}.locked`, r.room);
      const door = known(`${where}.locked`, r.door);
      if (door && !door.door?.craft)
        err(`${where}.locked: "${door.id}" is no door for a craft to open`);
    }
    if (locked.rooms.length < locked.count.max)
      err(
        `${where}.locked: up to ${locked.count.max} rooms, but only ${locked.rooms.length} kinds`,
      );
    for (const { trap } of traps.kinds)
      if (!ids.traps.has(trap)) err(`${where}.traps: unknown trap "${trap}"`);
    if (events.kinds.length < events.count.max)
      err(`${where}.events: up to ${events.count.max}, but only ${events.kinds.length} kinds`);
    for (const { event, ambush } of events.kinds) {
      const known = c.events.find((e) => e.id === event);
      if (!known) err(`${where}.events: unknown event "${event}"`);
      const waits = known?.choices.some((choice) =>
        choice.outcomes.some((o) => o.effects.some((e) => e.kind === "ambush")),
      );
      if (waits && !ambush)
        err(`${where}.events: "${event}" can end in an ambush, but nobody is named for it`);
      if (known && !waits && ambush)
        err(`${where}.events: "${event}" never ends in an ambush, so nobody waits there`);
      if (ambush && !ids.encounters.has(ambush))
        err(`${where}.events: unknown encounter "${ambush}"`);
    }
  }
};
