/**
 * What the next place will need, fetched while the player is still busy in
 * this one. Only the files: nothing is unpacked or built before it is asked for.
 */
import { loadCity, type Content } from "@dungeonsurge/content";
import type { RunState } from "@dungeonsurge/core";
import { fetchAhead } from "./files.ts";
import { DESK_FILES } from "./guild/desk.ts";
import { groupTurns } from "./run/world.ts";
import { monsterFigure } from "./scene/appearance.ts";
import type { FigureSpec } from "./scene/appearance.ts";
import { characterUrl, closeupUrl, filesOf } from "./scene/models/character.ts";
import { shapesNamed } from "./scene/models/needs.ts";
import { wornFiles } from "./scene/models/worn.ts";
import { ALL_SURFACES, surfaceFiles } from "./scene/surfaces.ts";
import { townFiles } from "./scene/town.ts";
import { folkFigure } from "./town/folk.ts";

const figureFiles = (specs: readonly FigureSpec[]): string[] =>
  specs.flatMap((spec) => {
    const source = spec.parts ?? spec.model;
    return source ? filesOf(source) : [];
  });

/** The guild's desk, for somebody new. */
export const deskAhead = (content: Content): void =>
  fetchAhead([
    ...townFiles(DESK_FILES),
    ...[content.registration.clerk.appearance.parts?.who ?? []]
      .flat()
      .flatMap((who) => [characterUrl(who), closeupUrl(who)]),
  ]);

/** The city, with the people in it. `after`: when nothing else is left to fetch. */
export function cityAhead(how: { after?: boolean } = {}): void {
  const town = loadCity();
  fetchAhead([...townFiles(town.files), ...figureFiles(town.folk.map(folkFigure))], how);
}

/** A dungeon that is known already: what lives and what stands in it. */
export function dungeonAhead(content: Content, state: RunState): void {
  const { map, groups } = state;
  const models = new Map(content.props.map((prop) => [prop.id, prop.model]));
  fetchAhead([
    ...wornFiles(shapesNamed(map.props.flatMap(({ prop }) => models.get(prop) ?? []))),
    ...figureFiles(
      groups.flatMap((group) => {
        const turns = groupTurns(state, group);
        return group.monsters.map((m, i) => monsterFigure(content, m.monster, false, turns[i]));
      }),
    ),
    ...surfaceFiles(ALL_SURFACES),
  ]);
}
