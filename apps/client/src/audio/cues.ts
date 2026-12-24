/** Which sounds a fight's events call for. Pure: `mixer.ts` plays them. */
import {
  voiceFile,
  type Content,
  type MoveSounds,
  type SoundMoment,
  type CompanionLine,
} from "@dungeonsurge/content";
import type { CombatEvent, CombatState, UnitId } from "@dungeonsurge/core";

export type Cue =
  /**
   * `at`: whose place it comes from; none for the player's own signals. `wait`: seconds until it
   * is heard, while a shot is still seen in flight.
   */
  | { type: "sound"; sound: string; volume: number; at?: UnitId; wait?: number }
  /** A sound that swells for `seconds`, until `stopSwell` for the same unit. */
  | { type: "swell"; sound: string; volume: number; at: UnitId; seconds: number }
  | { type: "stopSwell"; at: UnitId }
  | { type: "voice"; file: string; kind: CompanionLine; at: UnitId };

/**
 * What `events`, which led to `s`, sound like. The same sound from the same side is heard once.
 * `flight`: how long what somebody just shot is seen in the air; what it does is heard after that.
 */
export function cuesFor(
  content: Content,
  s: CombatState,
  events: readonly CombatEvent[],
  flight: (from: UnitId) => number = () => 0,
): Cue[] {
  const { sides, moves, moments } = content.sounds;
  const cues: Cue[] = [];
  const heard = new Set<string>();
  const volumeOf = (id: UnitId): number => {
    const unit = s.units[id];
    if (unit?.role === "leader") return sides.leader;
    return unit?.team === "players" ? sides.companions : sides.monsters;
  };
  /** How long until what has just been shot at somebody reaches them. */
  const arrives = (on: UnitId): number =>
    Math.max(
      0,
      ...events.map((e) => (e.type === "moveStruck" && e.hit.includes(on) ? flight(e.unit) : 0)),
    );
  const play = (sound: string | undefined, volume: number, at?: UnitId, wait = 0): void => {
    if (!sound || heard.has(`${sound} ${volume}`)) return;
    heard.add(`${sound} ${volume}`);
    cues.push({
      type: "sound",
      sound,
      volume,
      ...(at ? { at } : {}),
      ...(wait > 0 ? { wait } : {}),
    });
  };
  const moment = (name: SoundMoment, at?: UnitId, wait = 0): void =>
    play(moments[name], 1, at, wait);
  const soundsOf = (move: string | undefined): MoveSounds | undefined =>
    moves.find((m) => m.move === move);

  for (const e of events) {
    switch (e.type) {
      case "moveStarted": {
        const sounds = soundsOf(e.move);
        play(sounds?.start, volumeOf(e.unit), e.unit);
        // A big blow is everybody's business, whoever strikes it.
        if (sounds?.during)
          cues.push({
            type: "swell",
            sound: sounds.during,
            volume: 1,
            at: e.unit,
            seconds: e.seconds,
          });
        break;
      }
      case "moveStopped":
        if (soundsOf(e.move)?.during) cues.push({ type: "stopSwell", at: e.unit });
        break;
      case "moveStruck": {
        const sounds = soundsOf(e.move);
        if (sounds?.during) cues.push({ type: "stopSwell", at: e.unit });
        play(sounds?.strike, sounds?.during ? 1 : volumeOf(e.unit), e.unit);
        break;
      }
      case "damaged": {
        // Bleeding and the like make no sound of their own.
        if (e.kind === "pure" || !e.source) break;
        const wait = arrives(e.unit);
        play(soundsOf(s.bodies[e.source]?.move?.id)?.hit, volumeOf(e.source), e.unit, wait);
        if (s.units[e.unit]?.role === "leader") moment("leaderHurt", undefined, wait);
        break;
      }
      case "paidOff":
        if (s.units[e.unit]?.role === "leader") moment("paidOff", e.on);
        break;
      case "downed": {
        const unit = s.units[e.unit];
        cues.push({ type: "stopSwell", at: e.unit });
        if (unit?.team === "monsters") moment("monsterDown", e.unit, arrives(e.unit));
        else if (unit?.role !== "leader") moment("companionDown", e.unit, arrives(e.unit));
        break;
      }
      case "said": {
        const speaker = s.units[e.unit]?.sourceId;
        if (speaker)
          cues.push({
            type: "voice",
            file: voiceFile(speaker, e.text),
            kind: e.kind,
            at: e.unit,
          });
        break;
      }
      case "dodged":
        moment(e.type, e.unit);
        break;
      case "evaded":
      case "shielded":
        moment(e.type, e.unit, arrives(e.unit));
        break;
      case "refused":
      case "opened":
      case "waveArrived":
        moment(e.type);
        break;
      case "combatEnded":
        moment(e.winner === "players" ? "won" : "lost");
        break;
    }
  }
  return cues;
}
