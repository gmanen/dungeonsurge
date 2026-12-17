/**
 * A party's combos in words (D28): who sets what up for whom, and whether a
 * companion's rule is live or idle with the party at hand (D30). Nothing is
 * decided here: the links come from `comboLinks`, what a rule waits for from
 * `ruleNeeds`, and the names and numbers from the data.
 */
import {
  indexContent,
  payoffStatuses,
  statusesApplied,
  type CharacterBuild,
  type Content,
} from "@dungeonsurge/content";
import {
  buildUnitSpec,
  comboLinks,
  ruleNeeds,
  skillSummary,
  type ComboLink,
  type RuleNeed,
  type UnitSpec,
} from "@dungeonsurge/core";
import { skillName, statusName, terrainName } from "./describe.ts";
import { payoffGains } from "./skillText.ts";
import { andList, orList, possessive } from "./text.ts";

/** One member of a party as its combos are read: how to call it, and the unit it fights as. */
export interface ComboMember {
  /** The build's name; in a fight, the unit's name on screen. */
  name: string;
  /** A `UnitSpec` from its build, or the unit itself during a fight. */
  spec: UnitSpec;
}

/**
 * The members of a party from its builds, the player's character first, as
 * `comboLinks` wants them. A build that is not legal yet still reads: the core
 * derives a sound unit from it.
 */
export function comboParty(content: Content, builds: readonly CharacterBuild[]): ComboMember[] {
  return builds.map((build) => ({ name: build.name, spec: buildUnitSpec(content, build) }));
}

const isLeader = (member: ComboMember | undefined): boolean => member?.spec.role === "leader";
/** "your" for the player's own character, "Dorn's" for anybody else. */
const whose = (member: ComboMember): string =>
  isLeader(member) ? "your" : possessive(member.name);
const upperFirst = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** What brings a setup about: "your Charge applies Weak", "Dorn's weapon can apply Weak on a hit". */
function sourcePhrase(content: Content, party: readonly ComboMember[], link: ComboLink): string {
  const member = party[link.from.member];
  const owner = member ? whose(member) : "somebody's";
  const thing =
    link.kind === "status" ? statusName(content, link.id) : terrainName(content, link.id);
  if (link.from.skill === null) {
    return `${owner} weapon can ${link.kind === "status" ? "apply" : "leave"} ${thing} on a hit`;
  }
  const skill = indexContent(content).skills.get(link.from.skill);
  // A status that comes from a coated blade or from the ground the skill leaves is one step away.
  const direct = skill !== undefined && statusesApplied(skill).includes(link.id);
  const verb = link.kind === "terrain" ? "leaves" : direct ? "applies" : "leads to";
  return `${owner} ${skillName(content, link.from.skill)} ${verb} ${thing}`;
}

// --- live or idle (D30) ----------------------------------------------------------

export interface RuleStanding {
  /**
   * "live": the party brings everything the rule waits for, or it waits for
   * nothing. "idle": with this party the rule will never apply.
   */
  state: "live" | "idle";
  /** One clause per need: what is missing when idle, who brings it when live. */
  reasons: string[];
  /** "Idle: no skill in your loadout pays off on Marked." */
  text: string;
}

/**
 * Whether the rule `skillId` of party member `member` can ever apply with
 * this party, and why (`ruleNeeds`). The player's own character is "you".
 */
export function ruleStanding(
  content: Content,
  party: readonly ComboMember[],
  member: number,
  skillId: string,
): RuleStanding {
  const specs = party.map((m) => m.spec);
  const needs = ruleNeeds(content, specs, member, skillId);
  const leader = party.find(isLeader);
  const names = (need: RuleNeed): string =>
    orList(
      need.ids.map((id) =>
        need.kind === "terrain" ? terrainName(content, id) : statusName(content, id),
      ),
    );

  const missing = (need: RuleNeed): string => {
    switch (need.kind) {
      case "status":
        return `nobody in the party makes an enemy ${names(need)}`;
      case "terrain":
        return `nobody in the party leaves ${names(need)}`;
      case "leaderPayoff":
        return leader
          ? `no skill in your loadout pays off on ${need.ids.length > 0 ? names(need) : "what it applies"}`
          : "your character is not chosen yet";
      case "rangedLeader":
        return leader
          ? `your character does not fight at range (a basic attack that reaches ${content.rules.companions.rangedReach} hexes or more)`
          : "your character is not chosen yet";
    }
  };

  const brought = (need: RuleNeed): string => {
    switch (need.kind) {
      case "status":
      case "terrain": {
        const sources = [
          ...new Set(
            comboLinks(content, specs)
              .filter(
                (link) =>
                  link.to.member === member &&
                  link.to.skill === skillId &&
                  link.to.how === "trigger" &&
                  link.kind === need.kind &&
                  need.ids.includes(link.id),
              )
              .map((link) => sourcePhrase(content, party, link)),
          ),
        ];
        if (sources.length === 0) return `the party brings ${names(need)}`;
        const more = sources.length - 2;
        return `${sources.slice(0, 2).join(" and ")}${more > 0 ? ` (and ${more} more)` : ""}`;
      }
      case "leaderPayoff": {
        const skills = indexContent(content).skills;
        const paying = (leader?.spec.loadout ?? []).filter((id) => {
          const skill = skills.get(id);
          return skill !== undefined && payoffStatuses(skill).some((s) => need.ids.includes(s));
        });
        const used = need.ids.filter((id) =>
          paying.some((skill) => payoffStatuses(skills.get(skill)!).includes(id)),
        );
        return `your ${andList(paying.map((id) => skillName(content, id)))} ${paying.length === 1 ? "pays" : "pay"} off on ${orList(used.map((id) => statusName(content, id)))}`;
      }
      case "rangedLeader":
        return "your character fights at range";
    }
  };

  const unmet = needs.filter((need) => !need.met);
  if (unmet.length > 0) {
    const reasons = unmet.map(missing);
    return { state: "idle", reasons, text: `Idle: ${reasons.join("; ")}.` };
  }
  const reasons = needs.map(brought);
  return {
    state: "live",
    reasons,
    text:
      reasons.length > 0
        ? `Live: ${reasons.join("; ")}.`
        : "Live: waits for nothing from the party.",
  };
}

// --- the combos of a party -------------------------------------------------------

export type ComboGroupId =
  "companionsToLeader" | "leaderToCompanions" | "betweenCompanions" | "leaderAlone" | "idle";

export interface ComboGroup {
  id: ComboGroupId;
  title: string;
  /** One sentence per setup: what brings it about, then everybody who gains from it. */
  lines: string[];
  /** What to say when there is no line: why, and what would make one. */
  note: string;
}

const TITLES: Record<ComboGroupId, string> = {
  companionsToLeader: "Your companions set you up",
  leaderToCompanions: "You set your companions up",
  betweenCompanions: "Companions set each other up",
  leaderAlone: "You set yourself up",
  idle: "Idle rules",
};

/** Groups shown even when empty: the two directions a party is built around. */
const ALWAYS: readonly ComboGroupId[] = ["companionsToLeader", "leaderToCompanions"];

/**
 * The combos of a party, grouped by direction, in sentences (D28): a
 * companion's setup and the leader's payoff, the leader's setup and a
 * companion's rule, then what companions do for each other and what the
 * leader does for itself, and the companion rules that sit idle. The two
 * main directions are always there, with a note when they are empty; the
 * others only when they have something to say.
 */
export function comboGroups(content: Content, party: readonly ComboMember[]): ComboGroup[] {
  const skills = indexContent(content).skills;
  const specs = party.map((m) => m.spec);
  const leaderAt = party.findIndex(isLeader);
  const leader = party[leaderAt];
  const companions = party.flatMap((member, at) =>
    member.spec.role === "companion" ? [{ member, at }] : [],
  );

  const groupOf = (link: ComboLink): ComboGroupId => {
    const from = link.from.member === leaderAt;
    const to = link.to.member === leaderAt;
    if (from && to) return "leaderAlone";
    if (to) return "companionsToLeader";
    return from ? "leaderToCompanions" : "betweenCompanions";
  };

  /** A payoff skill with what it adds: "Telling Blow (+50% damage)". */
  const payoffSkill = (member: ComboMember, skillId: string): string => {
    const payoff = skillSummary(content, member.spec, skillId)?.payoff;
    const gains = payoff
      ? [...payoffGains(payoff), ...(payoff.effects.length > 0 ? ["more effects"] : [])]
      : [];
    return `${skillName(content, skillId)}${gains.length > 0 ? ` (${gains.join(", ")})` : ""}`;
  };

  // Per group, per setup (who brings what), per member that gains and how: the skills.
  interface Setup {
    source: string;
    /** Who brings it about: a companion that gains from its own setup is "it". */
    from: ComboMember | undefined;
    gainers: Map<string, { member: ComboMember; how: "trigger" | "payoff"; skills: string[] }>;
  }
  const setups = new Map<ComboGroupId, Map<string, Setup>>();
  for (const link of comboLinks(content, specs)) {
    const gainer = party[link.to.member];
    if (!gainer) continue;
    const group = groupOf(link);
    const ofGroup = setups.get(group) ?? new Map<string, Setup>();
    setups.set(group, ofGroup);
    const key = [link.from.member, link.from.skill, link.kind, link.id].join("|");
    const setup = ofGroup.get(key) ?? {
      source: sourcePhrase(content, party, link),
      from: party[link.from.member],
      gainers: new Map(),
    };
    ofGroup.set(key, setup);
    const gainKey = `${link.to.member}|${link.to.how}`;
    const gain = setup.gainers.get(gainKey) ?? { member: gainer, how: link.to.how, skills: [] };
    setup.gainers.set(gainKey, gain);
    if (!gain.skills.includes(link.to.skill)) gain.skills.push(link.to.skill);
  }

  const sentence = (setup: Setup): string => {
    const gains = [...setup.gainers.values()].map(({ member, how, skills: ids }) =>
      how === "trigger"
        ? `${isLeader(member) ? "you" : member === setup.from ? "it" : member.name} can then use ${andList(ids.map((id) => skillName(content, id)))}`
        : `${whose(member)} ${andList(ids.map((id) => payoffSkill(member, id)))} ${ids.length === 1 ? "pays" : "pay"} off on it`,
    );
    return `${upperFirst(setup.source)}: ${gains.join("; ")}.`;
  };
  const linesOf = (group: ComboGroupId): string[] =>
    [...(setups.get(group)?.values() ?? [])].map(sentence);

  // The companion rules that will never apply with this party, each with what is missing.
  const idle = companions.flatMap(({ member, at }) =>
    member.spec.loadout.flatMap((id) => {
      const standing = ruleStanding(content, party, at, id);
      return standing.state === "idle"
        ? [
            `${possessive(member.name)} ${skillName(content, id)} is idle: ${standing.reasons.join("; ")}.`,
          ]
        : [];
    }),
  );

  // What to say about a direction nothing goes in.
  const nobody = !leader
    ? "Choose your character to see what the party does for it."
    : companions.length === 0
      ? "No companion comes along: take one to see what it sets up."
      : null;
  const wanted = [
    ...new Set(
      (leader?.spec.loadout ?? []).flatMap((id) => {
        const skill = skills.get(id);
        return skill ? payoffStatuses(skill) : [];
      }),
    ),
  ].map((id) => statusName(content, id));
  const awaited = [
    ...new Set(
      companions.flatMap(({ member, at }) =>
        member.spec.loadout.flatMap((id) =>
          ruleNeeds(content, specs, at, id).flatMap((need) =>
            need.met || (need.kind !== "status" && need.kind !== "terrain")
              ? []
              : need.ids.map((needed) =>
                  need.kind === "terrain"
                    ? terrainName(content, needed)
                    : statusName(content, needed),
                ),
          ),
        ),
      ),
    ),
  ];
  const notes: Record<ComboGroupId, string> = {
    companionsToLeader:
      nobody ??
      (wanted.length === 0
        ? "No skill in your loadout has a payoff. Take one whose text has a Payoff line: your companions then lay the setup it pays off on."
        : `Your loadout pays off on ${orList(wanted)}, but no companion here applies ${wanted.length === 1 ? "it" : "any of them"}.`),
    leaderToCompanions:
      nobody ??
      (awaited.length === 0
        ? "None of your companions' rules waits for something you do."
        : `Nothing in your loadout or on your weapon brings what your companions' rules wait for: ${orList(awaited)}.`),
    betweenCompanions: "",
    leaderAlone: "",
    idle: "",
  };

  const order: ComboGroupId[] = [
    "companionsToLeader",
    "leaderToCompanions",
    "betweenCompanions",
    "leaderAlone",
    "idle",
  ];
  return order
    .map((id) => ({
      id,
      title: TITLES[id],
      lines: id === "idle" ? idle : linesOf(id),
      note: notes[id],
    }))
    .filter((group) => group.lines.length > 0 || ALWAYS.includes(group.id));
}
