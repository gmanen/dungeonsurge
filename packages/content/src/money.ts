import type { Content } from "./schemas/index.ts";

/** An amount as it is written everywhere: "40 gold". */
export const moneyText = (content: Pick<Content, "rules">, amount: number): string =>
  `${amount} ${content.rules.money.name}`;
