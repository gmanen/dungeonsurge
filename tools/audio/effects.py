#!/usr/bin/env python3
"""Builds the sounds of skills, from recordings of real things.

    npm pack sfxbrew@0.5.0 com.mavrodiev.asset-library@1.4.0   # then unpack both
    python3 tools/audio/effects.py <folder holding both>

Writes apps/client/public/audio/effects/*.mp3. `RECIPES` says what each is made
of; which skill plays it is in packages/content/data/sounds.json. The style:
real metal, fire, thunder, drums and instruments, larger than life and in a
stone hall. No beeps, no bonks: only air and reverberation are computed.

Every recording used is CC0 (public domain), listed in SOURCES.md.
Needs numpy, scipy and ffmpeg.
"""

import subprocess
import sys
from pathlib import Path

import numpy as np
from scipy.signal import butter, fftconvolve, resample_poly, sosfilt, sosfiltfilt

OUT = Path(__file__).parent.parent.parent / "apps/client/public/audio/effects"
RATE = 44100
FOLDER = Path(sys.argv[1]) if len(sys.argv) > 1 else Path()
# Files that hold several recordings, one every so many seconds.
SLOTS = {"shield-block": 0.6, "arrow": 0.8, "impact-hits": 0.7}
rng = np.random.default_rng(11)


def recorded(name, take=0, start=0.0, seconds=None, semitones=0.0):
    """A recording from `start`, faded out at the end if cut to `seconds`; lower is also slower."""
    (path,) = [p for p in FOLDER.rglob(f"{name}.*") if p.suffix in (".mp3", ".ogg")]
    command = ["ffmpeg", "-loglevel", "error", "-i", str(path), "-f", "f32le", "-ac", "1", "-ar", str(RATE), "-"]
    x = np.frombuffer(subprocess.run(command, capture_output=True, check=True).stdout, "<f4").astype(np.float64)
    if name in SLOTS:
        slot = SLOTS[name]
        x = x[int(take * slot * RATE) : int((take + 1) * slot * RATE)]
    if name != "Detail-Fire-Crackles":
        x = x[np.flatnonzero(np.abs(x) > 0.05 * np.abs(x).max())[0] :]
    x = x[int(start * RATE) :]
    if semitones:
        x = resample_poly(x, 1000, round(1000 * 2 ** (semitones / 12)))
    if seconds:
        x = x[: int(seconds * RATE)] * fade(min(len(x), int(seconds * RATE)))
    return x / np.abs(x).max()


def fade(n):
    """Full for the first third, then down to nothing."""
    return np.cos(np.clip((np.arange(n) / n - 0.33) / 0.67, 0, 1) * np.pi / 2) ** 2


def swell(x, seconds):
    n = min(len(x), int(seconds * RATE))
    x = x.copy()
    x[:n] *= np.sin(np.linspace(0, np.pi / 2, n)) ** 2
    return x


def above(x, cut):
    return sosfilt(butter(2, cut, "highpass", fs=RATE, output="sos"), x)


def below(x, cut):
    return sosfilt(butter(2, cut, fs=RATE, output="sos"), x)


def noise(n):
    """Pink: as strong in every octave, like wind."""
    f = np.fft.rfft(rng.standard_normal(n))
    f /= np.sqrt(np.maximum(1, np.arange(len(f))))
    x = np.fft.irfft(f, n)
    return x / np.abs(x).max()


def air(seconds, peak, top, bottom):
    """Something passing fast: its rush climbs from `bottom` to `top` hertz at `peak` seconds, and falls again."""
    n = int(seconds * RATE)
    t = np.arange(n) / RATE
    near = np.where(t < peak, t / peak, np.maximum(0, 1 - (t - peak) / (seconds - peak)))
    centre = np.log(bottom) + (np.log(top) - np.log(bottom)) * near**1.3
    x = np.zeros(n)
    for hertz in np.geomspace(150, 12000, 26):
        part = sosfilt(butter(1, [hertz * 0.85, min(hertz * 1.18, 20000)], "bandpass", fs=RATE, output="sos"), noise(n))
        x += part / part.std() * np.exp(-(((np.log(hertz) - centre) / 0.42) ** 2))
    x *= near**1.8
    return x / np.abs(x).max()


def shimmer(seconds):
    """Glittering air, high and soft."""
    n = int(seconds * RATE)
    x = above(noise(n), 6000)
    slow = np.interp(np.arange(n), np.arange(0, n + 1500, 1500), rng.random(n // 1500 + 2)[: len(np.arange(0, n + 1500, 1500))])
    x = swell(x * slow**2, seconds * 0.35) * fade(n)
    return x / np.abs(x).max()


def roar(seconds):
    """The body of a large fire, under the crackle of the recorded one."""
    n = int(seconds * RATE)
    x = below(above(noise(n), 110), 1100)
    flutter = below(rng.standard_normal(n), 7)
    x *= 1 + 0.45 * flutter / np.abs(flutter).max()
    return x / np.abs(x).max()


def mix(*layers):
    """(sound, volume, start in seconds), laid over each other."""
    layers = [(layer + (0.0,))[:3] for layer in layers]
    x = np.zeros(max(len(s) + int(at * RATE) for s, _, at in layers))
    for sound, volume, at in layers:
        i = int(at * RATE)
        x[i : i + len(sound)] += sound * volume
    return x


def hall(x, seconds, wet):
    """In a stone hall that rings for `seconds`."""
    n = int(seconds * RATE)
    t = np.arange(n) / RATE
    echo = rng.standard_normal(n) * 10 ** (-3 * t / seconds)
    echo[: int(0.012 * RATE)] = 0
    echo = below(above(echo, 180), 5200)
    tail = fftconvolve(x, echo)
    tail *= np.sqrt(np.mean(x**2) * len(x) / np.sum(tail**2))
    return mix((x, 1.0), (tail, wet))


def strike(x, seconds):
    """Dies away within `seconds`: all blow and no ringing."""
    return x * 10 ** (-3 * np.arange(len(x)) / RATE / seconds)


def drop(start, end, seconds, bend=0.05):
    """The weight of a blow, felt more than heard: a deep tone that falls from `start` to `end` hertz."""
    t = np.arange(int(seconds * RATE)) / RATE
    hertz = end + (start - end) * np.exp(-t / bend)
    x = np.sin(2 * np.pi * np.cumsum(hertz) / RATE) * np.minimum(1, t / 0.002)
    return strike(x, seconds)


def press(x, amount):
    """Pushed hard, like a loud thing recorded close: thicker, and the quiet end comes up."""
    x = np.tanh(amount * x / np.abs(x).max())
    return x / np.abs(x).max()


def slash(peak, top, bottom):
    """One sharp pass of the blade: nothing rings and nothing follows it."""
    return hall(mix((air(peak + 0.1, peak, top, bottom), 1.0), (above(air(peak + 0.05, peak, 11000, 2500), 4000), 0.5)), 0.35, 0.12)


def cut(body, start=0.0):
    return hall(
        mix(
            (strike(recorded("impact-hits", body, start, 0.3, -2), 0.3), 0.9),
            (above(air(0.1, 0.008, 6500, 1200), 900), 0.8),
            (drop(150, 60, 0.18), 0.5),
        ),
        0.4,
        0.15,
    )


def great_slash(peak, top):
    return hall(
        mix(
            (air(peak + 0.13, peak, top, 110), 1.0),
            (above(air(peak + 0.06, peak, 7500, 900), 2500), 0.3),
            (below(air(peak + 0.2, peak + 0.01, 420, 70), 500), 0.8),
        ),
        0.5,
        0.15,
    )


def great_cut(body, start, semitones):
    blow = mix(
        (strike(recorded("impact-hits", body, start, 0.4, semitones), 0.5), 1.0),
        (strike(recorded("Thud-Heavy-Dirt", 0, 0.27, 0.5, -3), 0.5), 0.6),
        (strike(recorded("drum-center-loud", 0, 0, 0.6, -4), 0.5), 0.6),
        (drop(170, 48, 0.4), 0.6),
        (strike(below(above(recorded("Metal-Hit", 0, 0, 0.3, -9), 150), 1800), 0.25), 0.5),
        (strike(below(above(recorded("impact-hits", 6, 0, 0.4, -4), 140), 1500), 0.4), 0.9),
        (below(above(air(0.16, 0.008, 3800, 500), 400), 6000), 0.7),
        (strike(recorded("Rubble-Debris-Crash", 0, 0.1, 0.35, -4), 0.35), 0.3, 0.02),
    )
    return hall(press(blow, 2.2), 0.6, 0.15)


def shield_raise():
    """A heavy shield planted on the ground: wood, weight and a dull clank."""
    blow = mix(
        (strike(recorded("impact-hits", 4, 0, 0.5, -5), 0.6), 0.9),
        (strike(recorded("Thud-Heavy-Dirt", 0, 0.27, 0.6, -5), 0.6), 0.7),
        (strike(recorded("Door-Metal-Slam", 0, 0.5, 0.4, -5), 0.35), 0.6),
        (drop(120, 50, 0.45), 0.4),
        (strike(below(above(recorded("Wood-Crack", 0, 0.03, 0.4, -10), 120), 1500), 0.4), 0.8),
        (below(recorded("shield-block", 4, 0, 0.25, -19), 2200), 0.25),
    )
    return hall(mix((press(blow, 1.8), 1.0), (below(air(0.4, 0.14, 700, 120), 900), 0.35)), 0.5, 0.12)


def bow_draw():
    """The bow creaks as its string is pulled: as long as the shot is prepared, ending when the arrow leaves."""
    creak = below(recorded("Door-Creak-Short", 0, 0.12, 0.35, -9), 2600)
    creak = creak[: int(0.35 * RATE)]
    x = swell(creak, 0.25) * np.interp(np.arange(len(creak)), [0, len(creak) * 0.93, len(creak)], [0.5, 1, 0])
    return hall(x, 0.3, 0.1)


def arrow_loose():
    """The string snaps back and hums, and the arrow is gone."""
    t = np.arange(int(0.3 * RATE)) / RATE
    hum = sum(np.sin(2 * np.pi * 98 * k * np.sqrt(1 + 0.002 * k * k) * t) * np.exp(-t * (14 + 9 * k)) / k for k in range(1, 9))
    return hall(
        mix(
            (hum / np.abs(hum).max(), 0.6),
            (recorded("arrow", 1, 0, 0.12), 0.8),
            (strike(recorded("arrow", 0, 0, 0.3), 0.25), 0.6),
            (air(0.24, 0.035, 5200, 900), 0.6, 0.015),
        ),
        0.4,
        0.12,
    )


def mend():
    notes = [("hp-e3", 0.0), ("hp-b3", 0.09), ("hp-e3", 0.18, 12), ("hp-g3", 0.27, 12)]
    harp = mix(*[(recorded(n[0], 0, 0, 1.6, n[2] if len(n) > 2 else 0), 0.8, n[1]) for n in notes])
    strings = mix((recorded("str-va-e3", 0, 0.4, 1.7), 0.5), (recorded("str-va-b3", 0, 0.4, 1.7), 0.5))
    breath = below(air(1.4, 0.45, 900, 200), 1800)
    return hall(mix((harp, 1.0), (swell(strings, 0.5), 0.6), (breath, 0.25)), 1.3, 0.35)


def fire_gathering():
    """Ten seconds, longer than the spell: the fire grows, with low strings and a drum roll under it."""
    seconds = 10
    crackle = recorded("Detail-Fire-Crackles", 0, 10)[: seconds * RATE]
    low = [recorded(name, 0, 0.2, None) for name in ("str-vc-g2", "str-vc-d3")]
    drone = mix(*[(swell(x, 1) * fade(len(x)), 0.6, at) for x in low for at in (0, 2.2, 4.4)])
    roll = recorded("timp-roll", 0, 0, None)
    crackle = np.tanh(14 * above(crackle, 250) / np.abs(crackle).max())
    x = mix(
        (crackle, 0.8),
        (roar(seconds), 0.45),
        (drone, 0.45),
        (swell(roll, 3), 0.3, 1.0),
        (swell(roll, 3), 0.45, 4.6),
    )
    x = x[: int(seconds * RATE)]
    return x * np.linspace(0.45, 1, len(x))


def fire_fall():
    """The sky falls in: one great blow, then the fire and the stones coming down."""
    burst = roar(2.6) * np.exp(-np.arange(int(2.6 * RATE)) / RATE / 0.6)
    crackle = above(recorded("Detail-Fire-Crackles", 0, 14, 2.6), 400)
    blow = mix(
        (recorded("Boom-Low-Distant", 0, 0, 1.4), 1.0),
        (drop(130, 30, 1.6, 0.12), 1.2),
        (recorded("lightning-1", 0, 0.05, 1.6, -5), 1.0),
        (recorded("Thunder-Mid-Crack-Rumble", 0, 0.3, 2.6, -3), 0.5, 0.05),
        (strike(recorded("impact-hits", 4, 0, 0.6, -7), 0.7), 0.9),
        (recorded("drum-center-loud", 0, 0, 1.5, -7), 0.7),
        (air(0.7, 0.01, 6000, 200), 0.9),
        (burst, 0.9),
    )
    after = mix((recorded("Rubble-Debris-Crash", 0, 0, 1.8, -5), 0.5), (crackle, 0.35, 0.1))
    return hall(mix((press(blow, 3.0), 1.0), (after, 0.6, 0.18)), 1.8, 0.3)


RECIPES = {
    "slash": [lambda: slash(0.07, 4800, 450), lambda: slash(0.06, 5400, 550), lambda: slash(0.08, 4200, 400)],
    "slash-hit": [lambda: cut(3, 0.045), lambda: cut(1), lambda: cut(6)],
    "great-slash": [lambda: great_slash(0.15, 3000), lambda: great_slash(0.17, 2500)],
    "great-hit": [lambda: great_cut(4, 0, -3), lambda: great_cut(3, 0.03, -4)],
    "shield-raise": [shield_raise],
    "bow-draw": [bow_draw],
    "arrow-loose": [arrow_loose],
    "mend": [mend],
    "fire-gathering": [fire_gathering],
    "fire-fall": [fire_fall],
}

# Goes on until the spell falls: keeps its ends.
WHOLE = {"fire-gathering"}


def finish(x, whole):
    x = sosfiltfilt(butter(2, 32, "highpass", fs=RATE, output="sos"), x)
    if not whole:
        level = np.abs(x)
        loud = np.flatnonzero(level > 0.006 * level.max())
        x = x[max(0, loud[0] - 40) : loud[-1] + 1]
        n = min(len(x) // 4, 6000)
        x[-n:] *= np.linspace(1, 0, n)
    x = np.tanh(1.5 * x / np.abs(x).max())
    return 0.89 * x / np.abs(x).max()


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for old in OUT.glob("*.mp3"):
        old.unlink()
    for name, takes in RECIPES.items():
        for i, make in enumerate(takes, 1):
            x = finish(make(), name in WHOLE)
            command = ["ffmpeg", "-loglevel", "error", "-y", "-f", "f32le", "-ar", str(RATE), "-ac", "1", "-i", "-"]
            command += ["-c:a", "libmp3lame", "-b:a", "128k", "-map_metadata", "-1", str(OUT / f"{name}-{i}.mp3")]
            subprocess.run(command, input=x.astype("<f4").tobytes(), check=True)
            print(f"{name}-{i}  {len(x) / RATE:.2f} s")


if __name__ == "__main__":
    main()
