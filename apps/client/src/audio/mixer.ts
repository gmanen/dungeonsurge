/**
 * Plays sounds and voices. One for the page, silent until the player's first
 * click (browsers ask for one). Everything goes through two volumes, voices
 * and effects, and voices come first: effects step back while somebody
 * speaks, and a new line cuts the one before it short.
 *
 * A file that is missing or does not play is skipped: the words are on screen.
 */
import { spokenLines, voiceFile, type Content, type CompanionLine } from "@dungeonsurge/content";
import type { UnitId } from "@dungeonsurge/core";
import type { Cue } from "./cues.ts";
import type { SoundSettings } from "./settings.ts";

export interface Mixer {
  /** Call it from a click: starts the audio, and loads the effects and these companions' voices. */
  open(speakers: readonly string[]): void;
  /** `pan` says where somebody is, from -1 (left edge of the screen) to 1. */
  play(cues: readonly Cue[], pan: (at: UnitId) => number): void;
  /** One line on its own, outside a fight. */
  preview(file: string): void;
  readonly speaking: ReadonlySet<UnitId>;
  setVolumes(settings: SoundSettings): void;
  /** Holds everything where it is. */
  setPaused(paused: boolean): void;
  /** Silences the fight: voices, swells and all. */
  stop(): void;
  /** What has been played, newest last, for scripts. */
  readonly played: readonly string[];
}

/** Off to the side at most this much: a voice should stay easy to follow. */
const WIDTH = 0.6;
const FADE = 0.06;
const PREVIEW = "preview";

interface Line {
  source: AudioBufferSourceNode;
  gain: GainNode;
  kind: CompanionLine;
}

export function createMixer(content: Content, settings: SoundSettings): Mixer {
  const { sounds } = content;
  const byId = new Map(sounds.sounds.map((s) => [s.id, s]));
  const files = new Map<string, Promise<AudioBuffer | null>>();
  const ready = new Map<string, AudioBuffer>();
  const lines = new Map<UnitId, Line>();
  const speaking = new Set<UnitId>();
  const swells = new Map<UnitId, { source: AudioBufferSourceNode; gain: GainNode }>();
  const others = new Set<AudioBufferSourceNode>();
  const played: string[] = [];
  let volumes = settings;
  let paused = false;
  let audio: {
    context: AudioContext;
    voices: GainNode;
    effects: GainNode;
    /** Steps back while somebody speaks. */
    duck: GainNode;
  } | null = null;

  function start() {
    if (audio || typeof AudioContext === "undefined") return audio;
    const context = new AudioContext({ latencyHint: "interactive" });
    const limiter = new DynamicsCompressorNode(context, {
      threshold: -10,
      ratio: 8,
      attack: 0.002,
      release: 0.15,
    });
    const voices = new GainNode(context, { gain: volumes.voices });
    const effects = new GainNode(context, { gain: volumes.effects });
    const duck = new GainNode(context);
    duck.connect(effects).connect(limiter);
    voices.connect(limiter);
    limiter.connect(context.destination);
    audio = { context, voices, effects, duck };
    return audio;
  }

  function load(file: string): Promise<AudioBuffer | null> {
    let loading = files.get(file);
    if (!loading) {
      loading = (async () => {
        try {
          const response = await fetch(`./audio/${file}`);
          if (!response.ok || !audio) return null;
          const buffer = await audio.context.decodeAudioData(await response.arrayBuffer());
          ready.set(file, buffer);
          return buffer;
        } catch {
          return null;
        }
      })();
      files.set(file, loading);
    }
    return loading;
  }

  const effectFile = (id: string, take: number): string => `effects/${id}-${take}.mp3`;

  function ramp(param: AudioParam, to: number, seconds: number): void {
    param.setTargetAtTime(to, audio?.context.currentTime ?? 0, seconds / 3);
  }

  function fadeOut(source: AudioBufferSourceNode, gain: GainNode): void {
    if (!audio) return;
    ramp(gain.gain, 0, FADE);
    source.stop(audio.context.currentTime + FADE * 2);
  }

  function connect(
    buffer: AudioBuffer,
    volume: number,
    pan: number,
    to: AudioNode,
  ): { source: AudioBufferSourceNode; gain: GainNode } | null {
    if (!audio) return null;
    const { context } = audio;
    const source = new AudioBufferSourceNode(context, { buffer });
    const gain = new GainNode(context, { gain: volume });
    const side = Math.max(-1, Math.min(1, pan)) * WIDTH;
    source
      .connect(gain)
      .connect(new StereoPannerNode(context, { pan: side }))
      .connect(to);
    return { source, gain };
  }

  function playSound(id: string, volume: number, pan: number, seconds?: number, wait = 0) {
    const sound = byId.get(id);
    if (!sound || !audio) return null;
    const file = effectFile(id, 1 + Math.floor(Math.random() * sound.takes));
    const buffer = ready.get(file);
    if (!buffer) return null;
    const node = connect(buffer, sound.volume * volume, pan, audio.duck);
    if (!node) return null;
    const { source, gain } = node;
    source.playbackRate.value = 1 + (Math.random() * 2 - 1) * (sound.vary ?? 0);
    if (seconds !== undefined) {
      const now = audio.context.currentTime;
      source.loop = seconds > buffer.duration;
      gain.gain.setValueAtTime(sound.volume * volume * 0.25, now);
      gain.gain.linearRampToValueAtTime(sound.volume * volume, now + seconds);
    }
    others.add(source);
    source.onended = () => others.delete(source);
    source.start(audio.context.currentTime + wait);
    played.push(file);
    return node;
  }

  /** Chants give way to talk, and effects to both but the chant. */
  function balance(): void {
    if (!audio) return;
    const talking = [...lines.values()].some((l) => l.kind !== "chant");
    ramp(audio.duck.gain, talking ? sounds.whileSpeaking.effects : 1, 0.15);
    for (const line of lines.values())
      if (line.kind === "chant")
        ramp(line.gain.gain, talking ? sounds.whileSpeaking.chant : 1, 0.15);
  }

  function hush(unit: UnitId): void {
    const line = lines.get(unit);
    if (!line) return;
    lines.delete(unit);
    speaking.delete(unit);
    fadeOut(line.source, line.gain);
  }

  function speak(unit: UnitId, file: string, kind: CompanionLine, pan: number): void {
    const buffer = ready.get(file);
    // One person at a time, but for a chant, which goes on under what the others say.
    for (const [other, line] of lines)
      if (other === unit || (kind !== "chant" && line.kind !== "chant")) hush(other);
    const node = buffer && audio ? connect(buffer, 1, pan, audio.voices) : null;
    if (node) {
      const line = { ...node, kind };
      lines.set(unit, line);
      speaking.add(unit);
      node.source.onended = () => {
        if (lines.get(unit) !== line) return;
        lines.delete(unit);
        speaking.delete(unit);
        balance();
      };
      node.source.start();
      played.push(file);
    }
    balance();
  }

  function stopSwell(unit: UnitId): void {
    const swell = swells.get(unit);
    if (!swell || !audio) return;
    swells.delete(unit);
    swell.gain.gain.cancelScheduledValues(audio.context.currentTime);
    fadeOut(swell.source, swell.gain);
  }

  /** Runs the clock when there is something to hear: not while paused, nor in a hidden tab. */
  function run(): void {
    if (!audio) return;
    if (paused || document.hidden) void audio.context.suspend().catch(() => undefined);
    else void audio.context.resume().catch(() => undefined);
  }
  if (typeof document !== "undefined") document.addEventListener("visibilitychange", run);

  return {
    open(speakers) {
      if (!start()) return;
      paused = false;
      run();
      for (const { id, takes } of sounds.sounds)
        for (let take = 1; take <= takes; take++) void load(effectFile(id, take));
      for (const speaker of speakers)
        for (const { text } of spokenLines(content, speaker)) void load(voiceFile(speaker, text));
    },
    play(cues, pan) {
      if (!audio) return;
      for (const cue of cues) {
        const side = "at" in cue && cue.at ? pan(cue.at) : 0;
        if (cue.type === "sound") playSound(cue.sound, cue.volume, side, undefined, cue.wait);
        else if (cue.type === "voice") speak(cue.at, cue.file, cue.kind, side);
        else {
          stopSwell(cue.at);
          const swell = cue.type === "swell" && playSound(cue.sound, cue.volume, side, cue.seconds);
          if (swell) swells.set(cue.at, swell);
        }
      }
    },
    preview(file) {
      if (!start()) return;
      paused = false;
      run();
      void load(file).then(() => speak(PREVIEW, file, "join", 0));
    },
    speaking,
    setVolumes(next) {
      volumes = next;
      if (!audio) return;
      ramp(audio.voices.gain, next.voices, FADE);
      ramp(audio.effects.gain, next.effects, FADE);
    },
    setPaused(next) {
      paused = next;
      run();
    },
    stop() {
      for (const unit of [...lines.keys()]) hush(unit);
      for (const unit of [...swells.keys()]) stopSwell(unit);
      for (const source of others) source.stop();
      others.clear();
      balance();
      // A paused clock would keep the tail of a sound for the next fight.
      paused = false;
      run();
    },
    played,
  };
}
