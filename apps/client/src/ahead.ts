/**
 * What the next place will need, fetched while the player is still busy in
 * this one. Only the files: nothing is unpacked or built before it is asked for,
 * but the stone of a dungeon, which a second thread can lay.
 */
import {
  loadCity,
  type CharacterBuild,
  type Content,
  type Receptionist,
} from "@dungeonsurge/content";
import type { RunState } from "@dungeonsurge/core";
import { fetchAhead } from "./files.ts";
import { DESK_FILES } from "./guild/desk.ts";
import { groupTurns, planPlace } from "./run/world.ts";
import { characterFigure, monsterFigure } from "./scene/appearance.ts";
import type { FigureSpec } from "./scene/appearance.ts";
import { isCovered } from "./scene/cover.ts";
import { characterUrl, closeupUrl, filesOf } from "./scene/models/character.ts";
import { clothesFile, clothesUrl } from "./scene/models/kit.ts";
import { shapesNamed } from "./scene/models/needs.ts";
import { wornFiles } from "./scene/models/worn.ts";
import { layAhead } from "./scene/stoneAhead.ts";
import { ALL_SURFACES, surfaceFiles } from "./scene/surfaces.ts";
import { townFiles } from "./scene/town.ts";
import { folkFigure } from "./town/folk.ts";

/** The files of these figures. */
export const figureFiles = (specs: readonly FigureSpec[]): string[] =>
  specs.flatMap((spec) => {
    const source = spec.parts ?? spec.model;
    return source ? filesOf(source) : [];
  });

/** The files of clothes that were found. Only for whoever wears clothes that others wear too, as the people do whom players make. */
export function clothesFor(
  content: Content,
  party: readonly CharacterBuild[],
  found: CharacterBuild["equipment"],
): string[] {
  const all = party.flatMap((build) =>
    found.flatMap((item) => {
      const { parts } = characterFigure(content, { ...build, equipment: [item] });
      return (parts && "armor" in parts && clothesFile(parts)) || [];
    }),
  );
  return [...new Set(all)].map(clothesUrl);
}

/** Fetches clothes when they are found, before anybody puts them on. */
export const clothesAhead = (...found: Parameters<typeof clothesFor>): void =>
  fetchAhead(clothesFor(...found));

/** The guild's desk with whoever is there, for somebody new. */
export const deskAhead = ({ appearance }: Receptionist): void =>
  fetchAhead([
    ...townFiles(DESK_FILES),
    ...[appearance.parts?.who ?? []].flat().flatMap((who) => [characterUrl(who), closeupUrl(who)]),
  ]);

/** The city, with the people in it. */
export function cityAhead({ bodies }: Content): void {
  const town = loadCity();
  fetchAhead([
    ...townFiles(town.files),
    ...figureFiles(town.folk.map((who) => folkFigure(who, bodies))),
  ]);
}

/**
 * A dungeon that is known already: whoever is met there, and what stands in it. What its props are made of takes a slow
 * phone a moment to find out: one kind at a time, so that the city goes on meanwhile, and not while the player still
 * waits for it.
 */
export async function dungeonAhead(content: Content, state: RunState): Promise<void> {
  const { map, groups, party, meeting } = state;
  layAhead(planPlace(content, map).site);
  const people = [...party, ...(meeting?.people ?? [])];
  fetchAhead([
    ...surfaceFiles(ALL_SURFACES),
    ...figureFiles(people.map(({ build }) => characterFigure(content, build))),
    ...figureFiles(
      groups.flatMap((group) => {
        const turns = groupTurns(state, group);
        return group.monsters.map((m, i) => monsterFigure(content, m.monster, false, turns[i]));
      }),
    ),
  ]);
  const models = new Map(content.props.map((prop) => [prop.id, prop.model]));
  for (const model of new Set(map.props.flatMap(({ prop }) => models.get(prop) ?? []))) {
    do await new Promise((done) => setTimeout(done, 30));
    while (isCovered());
    fetchAhead(wornFiles(shapesNamed([model])));
  }
}
