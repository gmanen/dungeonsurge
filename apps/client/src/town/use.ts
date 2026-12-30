/**
 * What the first of the party does with the town's things and people: the same that companions do (`company.ts`), but
 * only when the player asks for it, and until they walk on. Pure: no three.js, no page.
 */
import type { Opens, Town } from "@dungeonsurge/content";
import type { Company, Offer } from "./company.ts";
import type { Passer } from "./folk.ts";
import { SPEED, type Place, type Spot, type Walker } from "./walk.ts";
import { openLine } from "./way.ts";

/** So near to where one stands for a thing, or to somebody, it is offered. */
const REACH = { thing: 2.2, person: 2.4 };
/** What one can also read about comes before what one can only do there; beside a board one means the board, not its other reader. */
const BEHIND = 0.8;
const PEOPLE = 0.4;
/** What a companion is busy with counts as so much farther away, if there is another place for it. */
const TAKEN = 3;
/** From here one greets somebody who has walked on a little meanwhile. */
const HAIL = 3.4;
/** How long one waits for a companion to make room. */
const PATIENCE = 4;
const ROOM = 0.9;
/** The last bit, right up to a thing, goes slower. */
const LAST_BIT = 0.6;
/** Who is tapped: so far to either side, and from the feet up to where the ground behind the head is seen. */
const PERSON = { wide: 0.6, below: 0.4, above: 2.3 };
/** A finger may miss a thing by so much, or touch the ground at its foot. */
const MISSES = 0.8;

const far = (a: Spot, b: Spot): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

export type Usable = ({ kind: "offer"; offer: Offer } | { kind: "greet"; who: string }) & {
  label: string;
  /** The page that opens once they are there. */
  opens?: Opens | undefined;
};

type State =
  /** On the way there. */
  | { is: "coming"; what: Usable }
  /** Up to the thing, once there is room. */
  | { is: "close"; offer: Offer; waits: number; opens: Opens | undefined }
  | { is: "busy"; offer: Offer; line: string | null }
  | { is: "greeting"; who: string; waves: boolean };

const least = <T>(all: readonly T[], of: (one: T) => number): T | null => {
  let [best, value]: [T | null, number] = [null, Infinity];
  for (const one of all) {
    const v = of(one);
    if (v < value) [best, value] = [one, v];
  }
  return best;
};

export class Hand {
  private readonly town: Town;
  private readonly company: Company;
  /** One talks across a counter, but not through a wall. */
  private readonly walls: ReadonlySet<string>;
  private state: State | null = null;
  /** Up against a thing one cannot walk: first back to here. */
  private out: Spot | null = null;
  /** What is to be opened now that they are there. */
  private page: Opens | null = null;
  /** How often each thing was looked at: it says something else the next time. */
  private readonly looked = new Map<string, number>();

  /** `opens`: whether there are pages to open here. Without, one looks at things and greets people, as companions do. */
  constructor(
    town: Town,
    built: ReadonlySet<string>,
    company: Company,
    private readonly opens = false,
  ) {
    [this.town, this.company] = [town, company];
    this.walls = new Set([...built].filter((id) => !town.stalls.some((s) => s.id === id)));
  }

  /** What the first does there (`Idle.action`, or how they greet), or null: they walk or just stand. */
  get doing(): string | null {
    if (this.state?.is === "busy") return this.state.offer.idle.action;
    return this.state?.is === "greeting" ? (this.state.waves ? "wave" : "nod") : null;
  }
  /** What there is to read or to see where they are busy. */
  get line(): string | null {
    return this.state?.is === "busy" ? this.state.line : null;
  }
  get idle(): boolean {
    return this.state === null;
  }
  /** The page to open now, once: whoever asks shows it. */
  takePage(): Opens | null {
    const { page } = this;
    this.page = null;
    return page;
  }
  /** From where a way on begins: up against a thing one cannot walk. */
  from(first: Spot): Spot {
    return this.out ?? first;
  }

  /** What is offered to somebody who stands here. */
  near(first: Spot, folk: readonly Passer[]): Usable | null {
    if (!this.idle) return null;
    const offer = this.best(
      this.company.offers.filter(({ approach }) => far(approach, first) < REACH.thing),
      first,
    );
    const who = least(
      folk.filter(
        ({ at }) => far(at, first) < REACH.person && openLine(this.town, this.walls, first, at),
      ),
      ({ at }) => far(at, first),
    );
    if (who && (!offer || far(who.at, first) + PEOPLE < this.costs(offer, first)))
      return this.greets(who.id);
    return offer && this.does(offer);
  }

  /** The nearest of a guild's quest boards, and where it stands. */
  board(guild: string, from: Spot): { at: Spot; what: Usable } | null {
    const offer = this.best(
      this.company.offers.filter(({ opens }) => opens?.panel === "quests" && opens.guild === guild),
      from,
    );
    return offer && { at: offer.thing.at, what: this.does(offer) };
  }

  /** What there is to do with somebody or something the map marks. */
  marked({ who, thing }: { who?: string; thing?: Place }, from: Spot): Usable | null {
    if (who) return this.greets(who);
    const at = thing?.at;
    const offer = this.best(
      this.company.offers.filter((o) => o.opens && o.thing.at === at),
      from,
    );
    return offer && this.does(offer);
  }

  /** Whether a thing is there to be used. */
  has = ({ at }: Place): boolean => this.company.offers.some(({ thing }) => thing.at === at);

  /** What a tap means: somebody, or a thing. `on`: what is seen there. Null: the ground, or a house. */
  tapped(at: Spot, on: Place | null, folk: readonly Passer[]): Usable | null {
    const who = least(
      folk.filter((f) => {
        const up = at[1] - f.at[1];
        return Math.abs(at[0] - f.at[0]) < PERSON.wide && up > -PERSON.below && up < PERSON.above;
      }),
      (f) => f.at[1],
    );
    if (who) return this.greets(who.id);
    const { town } = this;
    const offers = this.company.offers.filter(({ thing, faces }) => {
      const stands = town.props.some((p) => p.at === thing.at);
      // At a house's wall one means the house, or the ground before it.
      if (!stands && faces === "away") return false;
      return on ? on.at === thing.at : far(thing.at, at) < MISSES;
    });
    const offer = this.best(offers, at);
    return offer && this.does(offer);
  }

  private does(offer: Offer): Usable {
    const opens = this.opens ? offer.opens : undefined;
    return { kind: "offer", offer, label: opens?.label ?? offer.label, opens };
  }
  private greets(who: string): Usable {
    const opens = this.opens ? this.town.folk.find((f) => f.id === who)?.opens : undefined;
    return { kind: "greet", who, label: opens?.label ?? "Say hello", opens };
  }
  private costs({ approach, at, lines }: Offer, from: Spot): number {
    return (
      far(approach, from) + (lines.length ? 0 : BEHIND) + (this.company.busyAt(at) ? TAKEN : 0)
    );
  }
  private best(offers: readonly Offer[], from: Spot): Offer | null {
    return least(offers, (offer) => this.costs(offer, from));
  }

  /** Goes to use it. Returns where to walk. */
  use(what: Usable, first: Walker, folk: readonly Passer[]): Spot {
    this.stop();
    this.state = { is: "coming", what };
    if (what.kind === "offer") {
      this.company.claim(what.offer.at);
      return what.offer.approach;
    }
    const who = folk.find((f) => f.id === what.who);
    if (!who || far(who.at, first.at) < REACH.person) return first.at;
    return this.company.before(who, first.at) ?? who.at;
  }

  /** The player walks on. */
  stop(): void {
    this.company.claim(null);
    if (this.state?.is === "greeting") this.company.partFrom(this.state.who);
    this.state = null;
    this.page = null;
  }

  /** The first `seconds` later while they are led by this, or null: they walk as they are told. `there`: their way is at its end. */
  step(first: Walker, folk: readonly Passer[], there: boolean, seconds: number): Walker | null {
    const { state } = this;
    if (this.out && state?.is !== "close" && state?.is !== "busy") {
      const next = nearer(first, this.out, SPEED * seconds);
      if (far(next.at, this.out) < 0.02) this.out = null;
      return next;
    }
    if (!state) return null;
    if (state.is === "coming") {
      if (!there) return null;
      const { what } = state;
      if (what.kind === "greet") {
        const who = folk.find((f) => f.id === what.who);
        const waves = who ? this.company.greet(who) : false;
        this.state =
          who && far(who.at, first.at) < HAIL ? { is: "greeting", who: who.id, waves } : null;
        if (this.state) this.page = what.opens ?? null;
        else this.company.partFrom(what.who);
      } else if (far(first.at, what.offer.approach) < 0.4) {
        this.state = { is: "close", offer: what.offer, waits: 0, opens: what.opens };
        this.out = what.offer.approach;
      }
      // Somebody or something is in the way.
      else this.stop();
      return first;
    }
    if (state.is === "greeting") {
      const who = folk.find((f) => f.id === state.who);
      if (!who || !this.company.greets(state.who)) {
        this.state = null;
        return null;
      }
      return { ...first, facing: towards(first.at, who.at) };
    }
    const { offer } = state;
    if (state.is === "busy") return first;
    if (this.company.walkers.some((mate) => far(mate.at, offer.at) < ROOM)) {
      state.waits += seconds;
      if (state.waits > PATIENCE) this.stop();
      return first;
    }
    const next = nearer(first, offer.at, SPEED * LAST_BIT * seconds);
    if (far(next.at, offer.at) > 0.03) return next;
    this.page = state.opens ?? null;
    this.state = { is: "busy", offer, line: this.reads(offer) };
    return { ...next, facing: offer.facing };
  }

  private reads({ lines, thing }: Offer): string | null {
    const key = `${thing.id} ${thing.at.join()}`;
    const often = this.looked.get(key) ?? 0;
    this.looked.set(key, often + 1);
    return lines[often % lines.length] ?? null;
  }
}

function towards(from: Spot, to: Spot): Spot {
  const long = far(from, to) || 1;
  return [(to[0] - from[0]) / long, (to[1] - from[1]) / long];
}

function nearer(who: Walker, to: Spot, step: number): Walker {
  const left = far(who.at, to);
  if (left < 1e-3) return who;
  const facing = towards(who.at, to);
  const go = Math.min(left, step);
  return { ...who, facing, at: [who.at[0] + facing[0] * go, who.at[1] + facing[1] * go] };
}
