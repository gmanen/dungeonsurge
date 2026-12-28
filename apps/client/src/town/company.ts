/**
 * The first's company in the town. They come along loosely, each at a distance and a pace of their own, look at what
 * they like on the way, and once the first stands about they find something to do nearby: the dungeon's roaming
 * (`roam` in rules.json, idles, interests, habits), on open ground instead of hexes. Pure: no three.js, no page.
 */
import type { CharacterBuild, Content, Opens, Town } from "@dungeonsurge/content";
import type { Rng } from "@dungeonsurge/core";
import type { Passer } from "./folk.ts";
import {
  clear,
  doorstep,
  follow,
  SPEED,
  yardless,
  type Place,
  type Spot,
  type Walker,
} from "./walk.ts";
import { openLine, route, type Ground } from "./way.ts";

type Idle = Content["idles"][number];
type Personality = NonNullable<CharacterBuild["personality"]>;

/** A hex is this many of its sides wide: the rules count in hexes. */
const HEX = Math.sqrt(3);
/** How near they come to each other and to the first, and how far apart they stand about. */
const APART = 1.15;
const ROOM = 2.1;
/** Never left farther behind than this for something on the way; from here on they hurry. */
const LEASH = 7.5;
/** The most they walk faster than the first, to catch up. */
const HURRY = 1.5;
/** From where one can walk to, this far at most to where one stands or sits for something. */
const REACHES = 1.3;
/** How far behind it a tall house hides somebody from the camera, and how far any does. */
const HIDES = { tall: 9, any: 5.5 };
/** Seconds between two looks at something on the way, and how long one takes. */
const GLANCE = { every: 9, more: 10, seconds: 1.3, more_: 0.9, near: 3.4 };
/** How often somebody goes to a thing that is not to their liking, when they think of it. */
const INDIFFERENT = 0.45;
/** From a townsperson one stops this far; nobody greets the same one twice within `again` seconds, or anybody within `quiet`. */
const GREET = { from: 1.9, near: 7, chance: 0.6, quiet: 6, again: 70, talks: 0.55 };
/** When, in a greeting, the other one answers, when their words change over, and when it is done. */
const ANSWERS = { looks: 0.5, says: 1.9, ends: 3.9 };

const far = (a: Spot, b: Spot): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
const unit = ([x, y]: Spot): Spot => {
  const long = Math.hypot(x, y) || 1;
  return [x / long, y / long];
};

/** Whether no house hides somebody here. The camera looks from the front of the plan. */
const inSight = (town: Town, built: ReadonlySet<string>, at: Spot, far = HIDES.tall): boolean =>
  openLine(town, built, at, [at[0], at[1] - far]);

/** Somewhere in the town with something to do. */
export interface Offer {
  idle: Idle;
  at: Spot;
  /** Before it, where there is room to walk. */
  approach: Spot;
  facing: Spot;
  faces: "it" | "away";
  /** What it is done at, what the player is asked there, and what they read or notice. */
  thing: Place;
  label: string;
  lines: readonly string[];
  interests: readonly string[];
  habits: readonly string[];
  /** The page that using it opens. */
  opens?: Opens | undefined;
}

/** All that the town's things offer (`things` in city.json), wherever one of them stands. */
export function offersOf(town: Town, built: ReadonlySet<string>, idles: readonly Idle[]): Offer[] {
  const { model, at } = town.entrance;
  const things: Array<Place & { opens?: Opens | undefined }> = [
    { id: model, at, turn: 0 },
    ...town.buildings,
    ...town.stalls,
    ...[...town.props, ...town.background].map((p) => ({ ...p, id: p.model })),
  ];
  return things.flatMap((thing) => {
    const {
      id,
      at: [x, y],
      turn,
    } = thing;
    return (town.things[id]?.offers ?? []).flatMap((offer): Offer[] => {
      const idle = idles.find((d) => d.id === offer.idle);
      if (!idle) return [];
      const a = (turn * Math.PI) / 180;
      const [u, before] = offer.at;
      const spot: Spot = [
        x + u * Math.cos(a) + before * Math.sin(a),
        y + u * Math.sin(a) - before * Math.cos(a),
      ];
      const front: Spot = [Math.sin(a), -Math.cos(a)];
      const approach = clear(town, built, spot);
      if (offer.inSight && !inSight(town, built, approach)) return [];
      return [
        {
          idle,
          at: spot,
          approach,
          facing: offer.faces === "away" ? front : [-front[0], -front[1]],
          faces: offer.faces,
          thing,
          label: idle.offered ?? idle.name,
          lines: town.things[id]?.lines ?? [],
          interests: offer.interests ?? [],
          habits: offer.habits ?? [],
          opens: thing.opens ?? town.things[id]?.opens,
        },
      ];
    });
  });
}

/** What somebody is after, once they do not simply come along. */
type Plan =
  | { kind: "offer"; offer: Offer; glance: boolean }
  | { kind: "spot"; at: Spot }
  | { kind: "greet"; who: string; at: Spot };

export interface Mate extends Walker {
  /** What it does there (`Idle.action`, or how it greets), or null: it walks or just stands. */
  doing: string | null;
}

interface Own extends Mate {
  /** How far behind the first it likes to walk, how far to its side, and how readily it sets out. */
  back: number;
  side: number;
  ready: number;
  phase: number;
  likes: Personality;
  speed: number;
  plan: Plan | null;
  /** The places to it, one after the other. */
  way: Spot[];
  /** Up against a thing, nearer than one gets walking: the way out leads by here. */
  out: Spot | null;
  /** It has been there since, and stays until. */
  since: number | null;
  until: number;
  /** When it next looks for something. */
  next: number;
  glances: number;
  last: string | null;
  /** How long it has not got nearer. */
  stuck: number;
}

/** Somebody of the town who is greeted, and what they do about it. */
export interface Answer {
  who: string;
  facing: Spot;
  doing: "nod" | "wave" | null;
}
export interface Words {
  /** One of the company, or one of the town by their id. */
  by: number | string;
  text: string;
}

interface Greeting {
  /** Which of the companions, or the first. */
  mate: number | "first";
  who: string;
  since: number;
  waves: boolean;
  talk: { say: string; reply: string } | null;
}

export class Company {
  private readonly town: Town;
  private readonly built: ReadonlySet<string>;
  private readonly ground: Ground;
  private readonly content: Content;
  private readonly rng: Rng;
  readonly offers: readonly Offer[];
  /** Nobody stands about here: doors, gates, the way down. */
  private readonly keepClear: readonly { at: Spot; wide: number }[];
  private mates: Own[];
  private time = 0;
  /** Seconds since the first last walked, or since it set out (negative). */
  private rests = 0;
  private greeting: Greeting | null = null;
  /** What the first is about to use: nobody else takes it. */
  private claimed: Spot | null = null;
  private first: Walker | null = null;
  private quietUntil = 2;
  private readonly greeted = new Map<string, number>();

  constructor(
    town: Town,
    built: ReadonlySet<string>,
    ground: Ground,
    content: Content,
    party: readonly Walker[],
    likes: readonly (Personality | undefined)[],
    rng: Rng,
  ) {
    [this.town, this.built, this.ground, this.content] = [town, built, ground, content];
    this.rng = rng;
    this.keepClear = [
      ...town.background
        .filter(({ model }) => model.endsWith("-gate"))
        .map(({ at }) => ({ at, wide: 4.2 })),
      ...[...town.buildings, ...town.stalls]
        .filter(({ id }) => !yardless(id))
        .map((b) => ({ at: doorstep(town, built, b), wide: 1.6 })),
      { at: town.entrance.at, wide: 7.5 },
    ];
    // A thing may stand anywhere, so some of what it offers is of no use: too near a gate, or something is in the way.
    const gates = this.keepClear.filter(({ wide }) => wide > 4);
    this.offers = offersOf(town, built, content.idles).filter(
      ({ at, approach }) =>
        far(at, approach) < REACHES && gates.every((gate) => far(gate.at, at) > gate.wide),
    );
    this.mates = party.slice(1).map((walker, i): Own => ({
      ...walker,
      doing: null,
      back: 1.5 + i * 0.85 + rng.next() * 0.5,
      side: (i % 2 ? 1 : -1) * (0.75 + rng.next() * 0.7),
      ready: 0.1 + rng.next() * 0.6,
      phase: rng.next() * 6,
      likes: likes[i] ?? { interests: [] },
      speed: 0,
      plan: null,
      way: [],
      out: null,
      since: null,
      until: 0,
      next: 0.6 + i * 1.1 + rng.next(),
      glances: 5 + rng.next() * GLANCE.more,
      last: null,
      stuck: 0,
    }));
  }

  get walkers(): readonly Mate[] {
    return this.mates;
  }

  /** What the one who is being greeted does. */
  get answer(): Answer | null {
    const g = this.greeting;
    const mate = g && this.whoGreets(g);
    const t = g ? this.time - g.since : 0;
    if (!mate || t < ANSWERS.looks || t > ANSWERS.ends) return null;
    const who = this.greeted_;
    if (!who) return null;
    const begins = g.talk ? ANSWERS.says : ANSWERS.looks + 0.4;
    return {
      who: g.who,
      facing: unit([mate.at[0] - who[0], mate.at[1] - who[1]]),
      doing: t < begins ? null : g.waves ? "wave" : "nod",
    };
  }
  private greeted_: Spot | null = null;

  /** Never more than one of them speaks. */
  get words(): Words | null {
    const g = this.greeting;
    if (!g?.talk) return null;
    const t = this.time - g.since;
    if (t < ANSWERS.says) return { by: g.mate === "first" ? 0 : g.mate + 1, text: g.talk.say };
    return t < ANSWERS.ends ? { by: g.who, text: g.talk.reply } : null;
  }

  private whoGreets = ({ mate }: Greeting): Walker | null =>
    mate === "first" ? this.first : (this.mates[mate] ?? null);

  /** Whether one of them does something right here, or is on the way to it. */
  busyAt(at: Spot): boolean {
    return this.mates.some(({ plan }) => plan?.kind === "offer" && far(plan.offer.at, at) < 0.5);
  }

  /** The first is going to use what is offered here: whoever is at it makes room. Null: no longer. */
  claim(at: Spot | null): void {
    this.claimed = at;
    if (!at) return;
    for (const mate of this.mates) {
      const heads = mate.plan?.kind === "offer" ? mate.plan.offer.at : mate.plan?.at;
      if (!heads || far(heads, at) >= 1) continue;
      this.drop(mate);
      mate.next = this.time + 0.4 + this.rng.next();
    }
  }

  /** The first greets somebody, and is always answered. Returns whether they wave; else they nod. */
  greet(who: Passer): boolean {
    for (const mate of this.mates) if (mate.plan?.kind === "greet") this.drop(mate);
    const waves = this.rng.chance(0.5);
    const talk = this.rng.pick(this.town.greetings);
    this.greeting = { mate: "first", who: who.id, since: this.time, waves, talk };
    this.greeted_ = who.at;
    this.greeted.set(who.id, this.time + GREET.again);
    return waves;
  }
  /** Whether the first still greets them. */
  greets = (who: string): boolean => this.greeting?.mate === "first" && this.greeting.who === who;
  partFrom(who: string): void {
    if (this.greets(who)) this.greeting = null;
  }

  /** Everybody `seconds` later. `town`: with its people in it, as things in the way. */
  step(town: Town, first: Walker, walks: boolean, folk: readonly Passer[], seconds: number): void {
    this.time += seconds;
    this.first = first;
    this.rests = walks ? Math.min(0, this.rests) - seconds : Math.max(0, this.rests) + seconds;
    this.attend(folk);
    const placed: Spot[] = [first.at];
    this.mates.forEach((mate, i) => {
      this.leave(mate, i, first, walks);
      if (!mate.plan) this.choose(mate, i, first, walks, folk);
      const goal = mate.plan ? this.towards(mate, i, first) : this.along(town, mate, first, walks);
      this.move(town, mate, goal, first, placed, seconds, walks);
      placed.push(mate.at);
    });
  }

  /** Ends a greeting whose time is over, or whose two have parted. */
  private attend(folk: readonly Passer[]): void {
    const g = this.greeting;
    if (!g) return;
    const who = folk.find((f) => f.id === g.who);
    this.greeted_ = who?.at ?? null;
    const goesOn = g.mate === "first" || this.mates[g.mate]?.plan?.kind === "greet";
    if (who && goesOn && this.time - g.since < ANSWERS.ends) return;
    this.greeting = null;
    this.quietUntil = this.time + GREET.quiet * (1 + this.rng.next());
  }

  private drop(mate: Own): void {
    Object.assign(mate, { plan: null, way: [], since: null, doing: null });
  }

  /** Gives up what it is doing: the first goes on, needs the room, or it is done. */
  private leave(mate: Own, i: number, first: Walker, walks: boolean): void {
    const { plan } = mate;
    if (!plan) return;
    const off = far(mate.at, first.at);
    const glance = plan.kind === "offer" && plan.glance;
    const parted = walks && -this.rests > mate.ready && off > (glance ? LEASH : LEASH * 0.6);
    const inTheWay = walks && off < APART;
    const done = mate.since !== null && this.time > mate.until;
    if (!parted && !inTheWay && !done) return;
    this.drop(mate);
    if (glance || walks) mate.glances = this.time + GLANCE.every + this.rng.next() * GLANCE.more;
    // After something to do it stands about for a moment, unless the first is on the way.
    mate.next = this.time + (walks ? 0 : 0.4 + this.rng.next() * 1.5);
    if (this.greeting?.mate === i)
      this.greeting.since = Math.min(this.greeting.since, -ANSWERS.ends);
  }

  private free(at: Spot, i: number, room: number, first: Spot): boolean {
    return (
      far(at, first) >= Math.min(room, 1.6) &&
      (!this.claimed || far(at, this.claimed) >= 1) &&
      this.mates.every((other, j) => {
        if (j === i) return true;
        const { plan } = other;
        const heads = plan?.kind === "offer" ? plan.offer.at : plan?.at;
        return far(other.at, at) >= room && (!heads || far(heads, at) >= room);
      })
    );
  }

  /** Finds something to do: at a thing, with somebody, or just a place to stand. */
  private choose(
    mate: Own,
    i: number,
    first: Walker,
    walks: boolean,
    folk: readonly Passer[],
  ): void {
    const { roam } = this.content.rules.run.explore;
    const { rng, time } = this;
    if (walks) {
      if (time < mate.glances || far(mate.at, first.at) > LEASH * 0.6) return;
      // One at a time, or the first would soon walk alone.
      if (this.mates.some((m) => m.plan)) return;
      const seen = this.offers.find(
        (offer) =>
          this.likes(mate, offer) > 1 &&
          offer.idle.id !== "lean" &&
          offer.idle.id !== "sit-bench" &&
          far(offer.approach, mate.at) < GLANCE.near &&
          this.free(offer.at, i, 1, first.at) &&
          openLine(this.town, this.built, mate.at, offer.approach),
      );
      if (seen) this.go(mate, { kind: "offer", offer: seen, glance: true }, seen.approach);
      return;
    }
    if (
      time < mate.next ||
      this.rests < mate.ready ||
      far(mate.at, first.at) > roam.radius * HEX * 1.4
    )
      return;
    if (!this.greeting && time > this.quietUntil && rng.chance(GREET.chance)) {
      const met = folk
        .filter((f) => far(f.at, first.at) < GREET.near && time > (this.greeted.get(f.id) ?? -1))
        .map((f) => ({ who: f.id, at: this.before(f, mate.at) }))
        .filter((f) => f.at && this.free(f.at, i, 1.3, first.at));
      if (met.length > 0) {
        const { who, at } = rng.pick(met);
        if (this.mates.every(({ plan }) => plan?.kind !== "greet") && at) {
          this.greeted.set(who, time + GREET.again);
          return this.go(mate, { kind: "greet", who, at }, at);
        }
      }
    }
    if (rng.chance(roam.idleChance)) {
      const near = this.offers
        .filter(
          (o) => far(o.at, first.at) < roam.radius * HEX * 1.25 && this.free(o.at, i, 1, first.at),
        )
        .map((offer) => ({
          offer,
          weight: offer.idle.id === mate.last ? 0.3 : this.likes(mate, offer),
        }));
      let roll = rng.next() * near.reduce((sum, { weight }) => sum + weight, 0);
      for (const { offer, weight } of near)
        if ((roll -= weight) < 0) {
          // What is not to somebody's liking they often pass over.
          if (weight <= 1 && !rng.chance(INDIFFERENT)) break;
          return this.go(mate, { kind: "offer", offer, glance: false }, offer.approach);
        }
    }
    // Behind a house the roof would stay open over them for as long as they rest there.
    const seen = inSight(this.town, this.built, first.at, HIDES.any);
    for (let k = 0; k < 16; k++) {
      const a = rng.next() * Math.PI * 2;
      const off = ROOM + rng.next() * (roam.radius * HEX * 0.8 - ROOM);
      const at: Spot = [first.at[0] + Math.cos(a) * off, first.at[1] + Math.sin(a) * off];
      if (far(clear(this.town, this.built, at), at) > 0.05 || !this.free(at, i, ROOM, first.at))
        continue;
      if (this.keepClear.some((place) => far(place.at, at) < place.wide)) continue;
      if (folk.some((f) => far(f.at, at) < 1.4) || !openLine(this.town, this.built, first.at, at))
        continue;
      if (seen && !inSight(this.town, this.built, at, HIDES.any)) continue;
      return this.go(mate, { kind: "spot", at }, at);
    }
    mate.next = time + this.rest();
  }

  /** How much a thing draws somebody: 1, or more when it is to their liking. */
  private likes({ likes }: Own, { interests, habits }: Offer): number {
    const drawn =
      interests.some((id) => likes.interests.includes(id)) ||
      habits.some((id) => likes.habits?.includes(id));
    return drawn ? this.content.rules.run.explore.roam.habitWeight : 1;
  }

  /** Where one stops to greet somebody: before them, not at their back. */
  before({ at, facing }: Passer, from: Spot): Spot | null {
    const [x, y] = unit([from[0] - at[0], from[1] - at[1]]);
    const seen = x * facing[0] + y * facing[1] > 0.2;
    const [u, v] = seen ? [x, y] : unit([facing[0] + x * 0.6, facing[1] + y * 0.6]);
    const spot: Spot = [at[0] + u * GREET.from, at[1] + v * GREET.from];
    return far(clear(this.town, this.built, spot), spot) < 0.1 ? spot : null;
  }

  private go(mate: Own, plan: Plan, at: Spot): void {
    const straight = openLine(this.town, this.built, mate.at, at);
    if (!straight && !this.ground.ready) {
      mate.next = this.time + 1;
      return;
    }
    const way = straight ? [at] : route(this.ground, mate.at, at);
    // Not all round the houses for a look.
    const long = way.reduce((sum, to, k) => sum + far(k ? way[k - 1]! : mate.at, to), 0);
    if (long > 16 || far(way.at(-1)!, at) > 0.1) {
      mate.next = this.time + 1;
      return;
    }
    Object.assign(mate, { plan, way, since: null, stuck: 0 });
  }

  private rest(): number {
    const { min, max } = this.content.rules.run.explore.roam.rest;
    return min + (max - min) * this.rng.next();
  }

  /** Where it goes next on its way to what it is after; null: it is there. */
  private towards(mate: Own, i: number, first: Walker): Spot | null {
    const plan = mate.plan!;
    const { rng, time } = this;
    if (mate.since !== null) {
      const g = this.greeting;
      if (plan.kind === "greet" && g && this.greeted_)
        mate.facing = unit([this.greeted_[0] - mate.at[0], this.greeted_[1] - mate.at[1]]);
      return null;
    }
    const next = mate.way[0];
    if (next) {
      if (far(mate.at, next) > (mate.way.length > 1 ? 0.4 : 0.12)) return next;
      mate.way = mate.way.slice(1);
      return this.towards(mate, i, first);
    }
    // The last bit leads right up to the thing.
    if (plan.kind === "offer" && far(mate.at, plan.offer.at) > 0.04) {
      mate.out ??= plan.offer.approach;
      return plan.offer.at;
    }
    // The first was quicker.
    if (plan.kind === "greet" && this.greeting) {
      this.drop(mate);
      mate.next = time + 1;
      return null;
    }
    mate.since = time;
    if (plan.kind === "offer") {
      const { idle, facing } = plan.offer;
      const { min, max } = idle.seconds;
      const long = plan.glance
        ? GLANCE.seconds + rng.next() * GLANCE.more_
        : min + (max - min) * rng.next();
      Object.assign(mate, { facing, doing: idle.action, last: idle.id, until: time + long });
    } else if (plan.kind === "greet") {
      const waves = rng.chance(0.5);
      const talk = rng.chance(GREET.talks) ? rng.pick(this.town.greetings) : null;
      this.greeting = { mate: i, who: plan.who, since: time, waves, talk };
      Object.assign(mate, { doing: waves ? "wave" : "nod", until: time + ANSWERS.ends + 0.3 });
    } else {
      const idle = this.pastime(mate);
      const { min, max } = idle?.seconds ?? { min: 0, max: 0 };
      const long = idle ? min + (max - min) * rng.next() : this.rest();
      Object.assign(mate, { doing: idle?.action ?? null, last: idle?.id ?? mate.last });
      mate.until = time + long;
      // Turned to the first, as friends stand about.
      mate.facing = unit([first.at[0] - mate.at[0], first.at[1] - mate.at[1]]);
    }
    return null;
  }

  /** Something to do anywhere, by the dungeon's rule: its own habits are likelier, and never the same twice. */
  private pastime(mate: Own): Idle | null {
    const { idleChance, habitWeight } = this.content.rules.run.explore.roam;
    if (!this.rng.chance(idleChance)) return null;
    const choices = this.content.idles
      .filter((d) => !d.warmth && !d.offered && d.id !== mate.last)
      // Nobody draws a blade among the townspeople.
      .filter((d) => d.action !== "practise")
      .map((d) => ({
        d,
        weight: mate.likes.habits?.includes(d.id) ? habitWeight : d.everyone ? 1 : 0,
      }));
    let roll = this.rng.next() * choices.reduce((sum, { weight }) => sum + weight, 0);
    for (const { d, weight } of choices) if ((roll -= weight) < 0) return d;
    return null;
  }

  /** Where it walks while it comes along: its own place behind the first, on the way that one took. */
  private along(town: Town, mate: Own, first: Walker, walks: boolean): Spot | null {
    // It sets out a moment after the first.
    if (walks && -this.rests < mate.ready && far(mate.at, first.at) < LEASH * 0.6) return null;
    const passed = [...(first.passed ?? []), first.at];
    // Back along that way.
    let left = mate.back;
    let k = passed.length - 1;
    while (k > 0 && left > far(passed[k]!, passed[k - 1]!)) left -= far(passed[k]!, passed[--k]!);
    const at = passed[k]!;
    const [dx, dy] =
      k > 0 ? unit([at[0] - passed[k - 1]![0], at[1] - passed[k - 1]![1]]) : first.facing;
    const aside = mate.side * (0.8 + 0.45 * Math.sin(this.time * 0.35 + mate.phase));
    const beside = clear(town, this.built, [at[0] - dy * aside, at[1] + dx * aside]);
    // Between the pillars of a gate all go through the middle.
    const goal = openLine(this.town, this.built, at, beside) ? beside : at;
    if (!walks && far(mate.at, first.at) < mate.back + 1.2) return null;
    const behind = far(mate.at, first.at);
    const open = openLine(town, this.built, mate.at, goal);
    // Whoever has lost the first goes by the map, and keeps to it until they are together again: now by it and now by
    // what is in sight, one could walk to and fro at a corner for ever.
    const lost =
      this.ground.ready && (mate.way.length > 0 || behind > LEASH * 1.3 || mate.stuck > 1);
    if (!lost || (open && behind < LEASH)) {
      mate.way = [];
      return open ? goal : (follow(town, this.built, mate.at, passed) ?? first.at);
    }
    if (mate.way.length === 0 || far(mate.way.at(-1)!, first.at) > LEASH)
      mate.way = route(this.ground, mate.at, first.at);
    if (mate.way[0] && far(mate.at, mate.way[0]) < 0.4) mate.way = mate.way.slice(1);
    return mate.way[0] ?? first.at;
  }

  private move(
    town: Town,
    mate: Own,
    wish: Spot | null,
    first: Walker,
    placed: readonly Spot[],
    seconds: number,
    walks: boolean,
  ): void {
    // Out from the wall first, whatever it is after next.
    const up = mate.plan?.kind === "offer" && mate.way.length === 0;
    if (mate.out && !up && far(mate.at, mate.out) < 0.06) mate.out = null;
    const goal = mate.out && !up ? mate.out : wish;
    const { pace } = this.content.rules.run.explore.roam;
    const left = goal ? far(goal, mate.at) : 0;
    const behind = far(mate.at, first.at);
    let wanted = 0;
    if (goal && left > 0.03) {
      const hurries = behind > LEASH * 0.6 ? HURRY : 1.12;
      if (!mate.plan)
        wanted = walks || behind > 5 ? Math.min(hurries, left * 0.7) : Math.min(0.8, left * 0.7);
      else wanted = mate.plan.kind === "offer" && mate.plan.glance ? 0.9 : pace;
      if (mate.out) wanted = Math.min(wanted, 0.7);
      wanted *= SPEED;
    }
    mate.speed += (wanted - mate.speed) * Math.min(1, seconds * 7);
    if (!goal && mate.speed < 0.2) mate.speed = 0;
    const was = mate.at;
    let next = was;
    if (goal && left > 1e-3) {
      const [dx, dy] = unit([goal[0] - was[0], goal[1] - was[1]]);
      const step = Math.min(left, Math.max(mate.speed, left < 0.3 ? 0.5 : 0) * seconds);
      next = [was[0] + dx * step, was[1] + dy * step];
      if (step > 0.002) mate.facing = [dx, dy];
    } else mate.speed = 0;
    if (!mate.out) {
      // Whoever is busy at something keeps to its place; all others make room.
      if (mate.since === null || mate.plan?.kind === "spot")
        for (const other of placed) {
          const [ox, oy] = [next[0] - other[0], next[1] - other[1]];
          const off = Math.hypot(ox, oy);
          if (off >= APART) continue;
          const push = Math.min(APART - off, 2.4 * seconds);
          const [ux, uy] = off > 1e-3 ? [ox / off, oy / off] : [1, 0];
          next = [next[0] + ux * push, next[1] + uy * push];
        }
      next = clear(town, this.built, next);
    }
    mate.at = next;
    mate.stuck = goal && left > 0.5 && far(next, was) < seconds * 0.5 ? mate.stuck + seconds : 0;
    // Somebody stands in its way: something else, then.
    if (mate.plan && mate.since === null && mate.stuck > 1.2) {
      this.drop(mate);
      mate.next = this.time + 1;
    }
  }
}
