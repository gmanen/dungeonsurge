import type { Party } from "./schemas/index.ts";

/** The preset ids of a party in fight order: its leader first, then its companions (D21). */
export const partyMembers = (party: Pick<Party, "leader" | "companions">): string[] => [
  party.leader,
  ...party.companions,
];
