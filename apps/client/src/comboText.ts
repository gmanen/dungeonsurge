/**
 * A party's combos in words (D28): which companion opens enemies for which
 * skill of the player's, and who follows up on what the player leaves. It
 * reads the data as the fight does: a companion takes the first skill in its
 * order that suits.
 */
import {
  answeredStatuses,
  indexContent,
  payoffStatuses,
  statusesApplied,
  statusesCaused,
  type CharacterBuild,
  type Content,
  type Move,
  type Skill,
} from "@dungeonsurge/content";
import { buildUnitSpec, moveOf, type UnitSpec } from "@dungeonsurge/core";
import { skillName, statusName } from "./describe.ts";
import { payoffGains } from "./skillText.ts";
import { andList, orList, possessive } from "./text.ts";

/** One member of a party as its combos are read: how to call it, and the unit it fights as. */
export interface ComboMember {
  name: string;
  spec: UnitSpec;
}

/** The members of a party from its builds, the player's character first. */
export function comboParty(content: Content, builds: readonly CharacterBuild[]): ComboMember[] {
  return builds.map((build) => ({ name: build.name, spec: buildUnitSpec(content, build) }));
}

export type ComboGroupId = "companionsToLeader" | "leaderToCompanions" | "leaderAlone";

export interface ComboGroup {
  id: ComboGroupId;
  title: string;
  /** One sentence per setup: what brings it about, then everybody who gains from it. */
  lines: string[];
  /** What to say when there is no line: why, and what would make one. */
  note: string;
}

const unique = <T>(list: readonly T[]): T[] => [...new Set(list)];

/** A status the player leaves on enemies, and the words for how: "Your Charge leaves Weak". */
interface Setup {
  status: string;
  /** Null: from the weapon and the rest of the gear. */
  skill: string | null;
  text: string;
}

/** "heavy attack, Crossing cuts" */
const weaponAttack = (kind: "heavy" | "special", { name }: Move): string =>
  `${kind} attack${name ? `, ${name}` : ""}`;

function leaderSetups(content: Content, leader: UnitSpec, skills: readonly Skill[]): Setup[] {
  const { statuses, terrains } = indexContent(content);
  const fromSkills = skills.flatMap((skill) =>
    statusesCaused(content, skill)
      .filter((id) => statuses.get(id)?.polarity === "debuff")
      .map((status) => {
        // A coated blade or the ground it leaves is one step away.
        const verb = statusesApplied(skill).includes(status) ? "leaves" : "leads to";
        const text = `Your ${skill.name} ${verb} ${statusName(content, status)}`;
        return { status, skill: skill.id, text };
      }),
  );
  const fromGear = leader.onHit.flatMap(({ apply }) => {
    if (apply.type === "status") return [apply.status];
    const ground = apply.type === "ground" && terrains.get(apply.ground);
    return ground ? [ground.status] : [];
  });
  const fromWeapon = (["heavy", "special"] as const).flatMap((kind) => {
    const id = leader[kind];
    const move = id && moveOf(content, leader, id);
    if (!move) return [];
    const left = [...statusesCaused(content, { move }), move.parry?.leaves.status ?? []];
    return unique(left.flat())
      .filter((status) => statuses.get(status)?.polarity === "debuff")
      .map((status) => ({
        status,
        skill: move.id,
        text: `Your ${weaponAttack(kind, move)} leaves ${statusName(content, status)}`,
      }));
  });
  return [
    ...fromSkills,
    ...fromWeapon,
    ...unique(fromGear).map((status) => ({
      status,
      skill: null,
      text: `Your weapon hits can leave ${statusName(content, status)}`,
    })),
  ];
}

/**
 * The combos of a party, by direction, in sentences. The two main directions
 * are always there, with a note when they are empty; what the player's
 * character does for itself only when there is something to say.
 */
export function comboGroups(content: Content, party: readonly ComboMember[]): ComboGroup[] {
  const { skills } = indexContent(content);
  const loadout = (member: ComboMember | undefined): Skill[] =>
    (member?.spec.loadout ?? []).flatMap((id) => skills.get(id) ?? []);
  const leader = party.find((m) => m.spec.role === "leader");
  const companions = party.filter((m) => m.spec.role === "companion");
  const own = loadout(leader);
  const setups = leader ? leaderSetups(content, leader.spec, own) : [];
  /** What of the player's pays off: skills, then the weapon's heavy attack. */
  const heavy = leader?.spec.heavy && moveOf(content, leader.spec, leader.spec.heavy);
  const payers = [
    ...own.map((s) => ({ id: s.id, name: s.name, statuses: payoffStatuses(s) })),
    ...(heavy
      ? [
          {
            id: heavy.id,
            name: weaponAttack("heavy", heavy),
            statuses: heavy.payoff?.statuses ?? [],
          },
        ]
      : []),
  ];
  const wanted = unique(payers.flatMap((p) => p.statuses));
  const statuses = (ids: readonly string[]): string =>
    orList(ids.map((id) => statusName(content, id)));

  /** "your Swipe (50% more damage) pays off on it", for the player's skills that do; null for none. */
  const paysOff = (status: string, except: string | null = null): string | null => {
    const paying = payers.filter((p) => p.id !== except && p.statuses.includes(status));
    if (!leader || paying.length === 0) return null;
    const told = paying.map((s) => {
      const { payoff } = moveOf(content, leader.spec, s.id);
      return `${s.name}${payoff ? ` (${payoffGains(content, payoff).join(", ")})` : ""}`;
    });
    return `your ${andList(told)} ${paying.length === 1 ? "pays" : "pay"} off on it`;
  };

  const openings = companions.flatMap((member) => {
    const suits = loadout(member).filter(
      (s) => s.use?.when === "open" && statusesApplied(s).some((id) => wanted.includes(id)),
    );
    const [first, ...others] = suits;
    if (!first) return [];
    const spare =
      others.length > 0
        ? ` It comes before ${andList(others.map((s) => s.name))}, which would do too.`
        : "";
    return statusesApplied(first).flatMap((status) => {
      const gain = paysOff(status);
      return gain
        ? `${possessive(member.name)} ${first.name} leaves ${statusName(content, status)}: ${gain}.${spare}`
        : [];
    });
  });

  const answers = setups.flatMap(({ status, text }) => {
    const able = companions.flatMap((member) => {
      const skill = loadout(member).find((s) => answeredStatuses(s).includes(status));
      return skill ? `${member.name} can follow up with ${skillName(content, skill.id)}` : [];
    });
    return able.length > 0 ? `${text}: ${andList(able)}.` : [];
  });

  const alone = setups.flatMap(({ status, skill, text }) => {
    const gain = paysOff(status, skill);
    return gain ? `${text}: ${gain}.` : [];
  });

  // What to say about a direction nothing goes in.
  const nobody = !leader
    ? "Choose your character to see what the party does for it."
    : companions.length === 0
      ? "No companion comes along: take one to see what it sets up."
      : null;
  const awaited = unique(companions.flatMap((m) => loadout(m).flatMap(answeredStatuses)));
  const groups: ComboGroup[] = [
    {
      id: "companionsToLeader",
      title: "Your companions set you up",
      lines: openings,
      note:
        nobody ??
        (wanted.length === 0
          ? "Neither your weapon nor a skill in your loadout has a payoff. Take a skill whose text has a Payoff line: your companions then open enemies for it."
          : `What you have pays off on ${statuses(wanted)}, but no companion here opens an enemy with ${wanted.length === 1 ? "it" : "any of them"}.`),
    },
    {
      id: "leaderToCompanions",
      title: "You set your companions up",
      lines: answers,
      note:
        nobody ??
        (awaited.length === 0
          ? "None of your companions has a skill that follows up on you."
          : `Nothing in your loadout or on your weapon leaves what your companions follow up on: ${statuses(awaited)}.`),
    },
    { id: "leaderAlone", title: "You set yourself up", lines: alone, note: "" },
  ];
  return groups.filter((group) => group.lines.length > 0 || group.note !== "");
}
