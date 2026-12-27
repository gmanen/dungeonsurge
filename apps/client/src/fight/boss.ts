/**
 * The boss of a fight on screen: its name as it comes in (entrance.ts), then its health across the
 * top for as long as it stands.
 */
import type { CombatState, Unit } from "@dungeonsurge/core";
import { h } from "../dom.ts";

/** Who comes in with a name and a wide bar: the first who still stands. */
export const bossOf = (state: CombatState): Unit | null =>
  Object.values(state.units).find((u) => u.boss && !u.downed) ?? null;

/** Those the player has seen come in since the page was opened: not again on a second try. */
const seen = new Set<string>();

/** Whether this boss still has its entrance before it; from now on it has not. */
export function comesIn(boss: Unit): boolean {
  if (seen.has(boss.name)) return false;
  seen.add(boss.name);
  return true;
}

export interface BossPlate {
  readonly element: HTMLElement;
  /** `named`: its name stands large under it. `fighting`: its health is shown. */
  update(boss: Unit | null, named: boolean, fighting: boolean): void;
  /** How far down the screen its bar reaches, in CSS pixels; 0 without one. */
  bottom(): number;
}

/** Measuring the page is slow, and the bar stays where it is. */
const MEASURE_MS = 500;

export function createBossPlate(): BossPlate {
  const name = h("div", { class: "boss-name" });
  const label = h("span", { class: "boss-label" });
  // What a blow has just taken is still seen for a moment behind what is left.
  const lost = h("i", { class: "boss-lost" });
  const left = h("i", { class: "boss-left" });
  const bar = h("div", { class: "boss-bar" }, label, h("div", { class: "boss-hp" }, lost, left));
  const element = h("div", { class: "boss", attrs: { "data-boss": "" } }, name, bar);
  let share = "";
  let measured = -Infinity;
  let bottom = 0;
  return {
    element,
    update(boss, named, fighting) {
      if (boss && label.textContent !== boss.name) name.textContent = label.textContent = boss.name;
      name.classList.toggle("is-on", named);
      bar.classList.toggle("is-on", fighting && boss !== null);
      const now = `${(boss ? Math.max(0, boss.hp / boss.maxHp) * 100 : 0).toFixed(1)}%`;
      if (now === share) return;
      share = left.style.width = lost.style.width = now;
    },
    bottom() {
      if (!bar.classList.contains("is-on")) return 0;
      const now = performance.now();
      if (now - measured > MEASURE_MS) {
        measured = now;
        const top = element.offsetParent?.getBoundingClientRect().top ?? 0;
        bottom = bar.getBoundingClientRect().bottom - top;
      }
      return bottom;
    },
  };
}
