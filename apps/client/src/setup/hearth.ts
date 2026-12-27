/**
 * The picture on the start screen, and on the one after a run: the party by a
 * fire. The leader stands behind it, the companions sit or stand about.
 * It is drawn by the scene of the game itself, so what one sees here is who
 * goes down into the dungeon. Purely for show: without it those screens
 * do all they did.
 */
import { fetchAhead } from "../files.ts";
import { figureFiles } from "../ahead.ts";
import { indexContent, type Biome, type CharacterBuild, type Content } from "@dungeonsurge/content";
import { ELEVATION, screenToGround, WORLD_HEX } from "../scene/iso.ts";
import { buildSetting } from "../fight/place.ts";
import type { FightRenderer } from "../fight/renderer.ts";
import { characterFigure } from "../scene/appearance.ts";
import type { FigureSpec } from "../scene/appearance.ts";
import { activityOf, ACTIVITIES, type Activity } from "../scene/idles.ts";
import type { Place } from "../scene/dungeon.ts";

export interface Hearth {
  /** Who sits there now: the leader first, null where nobody was chosen. */
  show(party: readonly (CharacterBuild | null)[]): void;
  close(): void;
}

export interface Seat {
  /** Where on the picture, from the fire, in hexes: to the right, and down towards the viewer. */
  x: number;
  y: number;
  /** Sits on the ground, so as to hide nobody behind it. */
  low: boolean;
}

/** In party order. Nobody is between the viewer and the fire. */
export const SEATS: readonly Seat[] = [
  { x: -0.75, y: -1.15, low: false },
  { x: 0.95, y: -1.05, low: false },
  { x: -1.75, y: 0.1, low: true },
  { x: 1.8, y: 0.2, low: true },
];

/** The place is a hexagon of this radius, with the fire in the middle. */
const GROUND = { arenaRadius: 2, blocked: [{ q: 0, r: 0 }] };
/** What must be seen, in hexes on the picture: the party's width, and from heads to feet. */
const WIDE = 5.3;
const HIGH = 3.5;
/** The middle of that is this far above the fire. */
const ABOVE = 0.75;
/** Faces are turned from the fire towards the viewer by this share. */
const TO_VIEWER = 0.62;
/** Seconds of standing about between two things to do. */
const PAUSE = { min: 5, max: 12 };
/** On a machine too slow for a moving picture, a still one is taken once the fire has burnt this many seconds. */
const STILL_AFTER = 2.5;

export interface Pastime {
  doing: Activity;
  seconds: number;
}

/** What somebody may do in a seat: what everyone does, and their own habits. */
export function pastimesAt(
  content: Content,
  build: Pick<CharacterBuild, "id">,
  seat: Seat,
): Pastime[] {
  const habits = content.companions.find((c) => c.id === build.id)?.personality.habits ?? [];
  return content.idles.flatMap((idle) => {
    const doing = activityOf(idle.action);
    if (!doing || idle.offered || !(idle.everyone || habits.includes(idle.id))) return [];
    const { drawn, low = false, handsFree } = ACTIVITIES[doing];
    // Blades stay where they are among friends, and nobody shows the viewer a bent back.
    if (drawn || low !== seat.low || (low && !handsFree)) return [];
    return [{ doing, seconds: (idle.seconds.min + idle.seconds.max) / 2 }];
  });
}

interface Member {
  key: string;
  spec: FigureSpec;
  pastimes: Pastime[];
  doing: Activity | null;
  /** Seconds until something else. */
  left: number;
  /** Seconds since they came out of the dark: nobody is there all at once. */
  here: number;
  /** Seconds they have been there, until their portrait is taken; null once it is. */
  posing: number | null;
}

/** The people come after the fire itself, and after the next place (files.ts). */
const PEOPLE = 1.5;
/** Seconds in which somebody comes out of the dark. */
const COMING = 0.8;
/** Pixels of a portrait: twice what the page shows, for fine screens. */
const FACE_PIXELS = 160;
/** Seconds somebody needs to find their pose, and those after which nobody waits for a portrait any more. */
const POSE = 0.35;
const POSE_LATE = 2;
/** The most that one frame counts for, however slow: a pose is found in several. */
const POSE_STEP = 0.12;

const between = ({ min, max }: { min: number; max: number }): number =>
  min + Math.random() * (max - min);

export interface HearthOptions {
  content: Content;
  /** Its biome is the place. */
  territory: string;
  /** The page's 3D scene. */
  scene(): Promise<FightRenderer>;
  host: HTMLElement;
  /** How much of the picture's top, bottom and left is under other things, in CSS pixels. */
  covered(): { top: number; bottom: number; left?: number };
  /** After a defeat, or a win that cost somebody dear: for each seat, whether that one is hurt. They sit with hanging heads. */
  beaten?: readonly boolean[];
  /** They have come here together, and sit there as soon as the fire is seen. */
  together?: boolean;
  /** The portrait of whoever now has a seat; null while there is none of them yet. */
  onFace(seat: number, face: HTMLCanvasElement | null): void;
}

/**
 * The party by the fire, for a screen that is there before the scene is: the
 * controls come first, the fire is lit as soon as the scene is made. A scene
 * that cannot be made leaves the screen as it is.
 */
export function lightHearth(options: HearthOptions): Hearth {
  const { content, host } = options;
  let hearth: Hearth | null = null;
  let party: readonly (CharacterBuild | null)[] = [];
  let closed = false;

  async function light(): Promise<void> {
    await new Promise((done) => setTimeout(done));
    if (closed) return;
    try {
      const renderer = await options.scene();
      const index = indexContent(content);
      const biome = index.biomes.get(index.territories.get(options.territory)?.biome ?? "");
      if (closed || !biome) return;
      hearth = openHearth(content, biome, renderer, options);
      hearth.show(party);
    } catch (error) {
      console.error(error);
    }
  }
  void light();

  return {
    show(next) {
      party = next;
      hearth?.show(next);
    },
    close() {
      closed = true;
      hearth?.close();
    },
  };
}

function openHearth(
  content: Content,
  biome: Biome,
  renderer: FightRenderer,
  { host, covered, beaten, together, onFace }: HearthOptions,
): Hearth {
  const { stage } = renderer;
  const index = indexContent(content);
  const modelOf = (prop: string): string => index.props.get(prop)?.model ?? "";
  const place: Place = buildSetting(stage, modelOf, GROUND, index.arenas.get(biome.camp)!, biome);

  /** Who is seen in each seat, and who comes as soon as their figure is there. */
  const seated: Array<Member | null> = SEATS.map(() => null);
  const here = together ? COMING : 0;
  const coming: Array<Member | null | undefined> = SEATS.map(() => undefined);
  let shown: readonly (CharacterBuild | null)[] = [];
  /** The still picture, and whether it shows the party as it is. */
  let still: HTMLCanvasElement | null = null;
  let fresh = false;
  /** How long everybody has been there. */
  let settled = 0;
  let taking = false;
  /** Time stands still for the still picture: then nobody is caught with their eyes shut. */
  let held = false;
  let inSight = true;
  let closed = false;

  function memberAt(build: CharacterBuild, i: number): Member {
    const spec = characterFigure(content, build);
    const key = `hearth:${i}:${JSON.stringify(spec)}`;
    if (beaten) {
      const doing = beaten[i] ? "ache" : "brood";
      return { key, spec, pastimes: [], doing, left: Infinity, here, posing: 0 };
    }
    const pastimes = pastimesAt(content, build, SEATS[i]!);
    const { low } = SEATS[i]!;
    const first = low ? pastimes[Math.floor(Math.random() * pastimes.length)] : undefined;
    return {
      key,
      spec,
      pastimes,
      doing: first?.doing ?? null,
      left: first?.seconds ?? between(PAUSE) * (i + 1) * 0.4,
      here,
      posing: 0,
    };
  }

  function mount(): void {
    // The picture before stays until there is a new one.
    if (stage.lively) still?.remove();
    fresh = false;
    held = false;
    settled = 0;
    if (inSight) renderer.mount(host);
  }

  /** The scene stops while its canvas is not on the page. */
  function rest(): void {
    stage.canvas.remove();
    stage.hud.canvas.remove();
  }

  /** Scrolled out of sight it costs a phone nothing. */
  const watch = new IntersectionObserver((entries) => {
    const now = entries.at(-1)!.isIntersecting;
    if (now === inSight) return;
    inSight = now;
    if (fresh || shown.length === 0) return;
    if (now) renderer.mount(host);
    else rest();
  });
  watch.observe(host);

  async function takeStill(): Promise<void> {
    taking = true;
    const picture = await stage.picture(stage.canvas.width);
    taking = false;
    // Somebody may have come or gone meanwhile.
    if (closed || !inSight || settled < STILL_AFTER) return;
    still?.remove();
    still = picture;
    fresh = true;
    still.classList.add("hearth-still");
    host.append(still);
    host.classList.add("is-lit");
    rest();
  }

  /** One portrait a frame at most: each is a picture of its own. True while somebody waits for theirs. */
  function takeFace(seconds: number): boolean {
    let waits = false;
    let taken = false;
    seated.forEach((member, i) => {
      if (!member || member.posing === null) return;
      if (member.here < COMING) return void (waits = true);
      member.posing += Math.min(seconds, POSE_STEP);
      const face = member.posing > POSE && !taken ? stage.portrait(member.key, FACE_PIXELS) : null;
      if (face) {
        taken = true;
        member.posing = null;
        onFace(i, face);
      } else waits ||= member.posing < POSE_LATE;
    });
    return waits;
  }

  function next(member: Member, low: boolean, seconds: number): void {
    member.left -= seconds;
    if (member.left > 0) return;
    const { pastimes } = member;
    const idle = !low && member.doing !== null;
    const pick = idle ? undefined : pastimes[Math.floor(Math.random() * pastimes.length)];
    member.doing = pick?.doing ?? null;
    member.left = pick?.seconds ?? between(PAUSE);
  }

  function draw(member: Member, i: number, away: boolean): boolean {
    const seat = SEATS[i]!;
    const at = screenToGround({ x: seat.x, y: seat.y });
    const look = screenToGround({
      x: -seat.x * (1 - TO_VIEWER),
      y: -seat.y * (1 - TO_VIEWER) + 1.4 * TO_VIEWER,
    });
    // Whoever is still on the way waits out of the picture.
    const far = away ? 40 : 0;
    return stage.figure(member.key, member.spec, {
      x: (at.x + far) * WORLD_HEX,
      y: (at.y + far) * WORLD_HEX,
      angle: Math.atan2(look.y, look.x),
      guard: false,
      free: true,
      down: false,
      doing: member.doing,
      fade: Math.min(1, member.here / COMING),
    }).loaded;
  }

  /** The party in the middle of what is free of the picture. */
  function aim(): void {
    const { width, height } = renderer.screenSize();
    const { top, bottom, left = 0 } = covered();
    const scale = Math.min((width - left) / WIDE, Math.max(1, height - top - bottom) / HIGH);
    const up = ABOVE + (top - bottom) / 2 / scale;
    const middle = screenToGround({ x: -left / 2 / scale, y: -up / Math.sin(ELEVATION) });
    renderer.setTimeScale(held ? 0 : 1);
    renderer.setCamera({
      x: middle.x * WORLD_HEX,
      y: middle.y * WORLD_HEX,
      zoom: scale / WORLD_HEX,
    });
  }

  const stopFrames = renderer.onFrame((deltaMs) => {
    if (fresh || !inSight) return;
    stage.unseen = !stage.lively;
    const seconds = Math.min(deltaMs / 1000, 0.1);
    aim();
    let waiting = false;
    SEATS.forEach((seat, i) => {
      const guest = coming[i];
      if (guest === null || (guest && draw(guest, i, seated[i] !== null))) {
        seated[i] = guest;
        coming[i] = undefined;
      } else if (guest) waiting = true;
      const member = seated[i];
      if (!member) return;
      next(member, seat.low, seconds);
      draw(member, i, false);
      member.here += seconds;
    });
    for (const { at, flame } of place.flames)
      stage.fire({ ...flame, at, radius: flame.reach ?? 2 + flame.size * 2.4, weight: 1 });
    settled = waiting ? 0 : settled + seconds;
    const posing = !waiting && takeFace(seconds);
    // The still picture ends the frames, and with them the portraits.
    const ready = !stage.lively && settled >= STILL_AFTER && !posing && !taking;
    if (ready && held) void takeStill();
    if (ready || !taking) held = ready;
    if (held) renderer.setTimeScale(0);
  });

  return {
    show(party) {
      if (party.length === shown.length && party.every((build, i) => build === shown[i])) return;
      const first = shown.length === 0;
      shown = party;
      SEATS.forEach((_, i) => {
        const build = party[i];
        const member = build ? memberAt(build, i) : null;
        // The same person in other clothes, or nothing new at all.
        if (member?.key !== seated[i]?.key) {
          coming[i] = member;
          onFace(i, null);
        } else coming[i] = undefined;
      });
      if (first || fresh) mount();
      settled = 0;
      if (!first) return;
      const specs = coming.flatMap((member) => member?.spec ?? []);
      fetchAhead(figureFiles(specs), PEOPLE);
      // On a new page the fire burns before anybody has come. Later they are at hand, and come with it.
      void stage.prepare(stage.warm ? specs : [], { cover: false }).then(() => {
        // A still picture comes once the fire burns.
        if (!closed && stage.lively) host.classList.add("is-lit");
      });
    },
    close() {
      closed = true;
      watch.disconnect();
      stopFrames();
      stage.unseen = false;
      place.dispose();
      stage.fog.setOn(false);
      still?.remove();
    },
  };
}
