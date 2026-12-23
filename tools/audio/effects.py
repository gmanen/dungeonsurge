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
SLOTS = {"sword-clash": 0.9, "shield-block": 0.6, "arrow": 0.8, "whoosh-cuts": 0.6, "impact-hits": 0.7}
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


def ring(take, semitones=0.0, seconds=0.6):
    """What a blade goes on singing after it was struck: the blow itself is left out."""
    return swell(above(recorded("sword-clash", take, 0.05, seconds, semitones), 1800), 0.03)


def slash(whoosh, blade, semitones):
    return hall(
        mix(
            (air(0.3, 0.075, 6200, 700), 1.0),
            (above(recorded("whoosh-cuts", whoosh, 0, 0.2, semitones), 250), 0.3, 0.02),
            (ring(blade, 1, 0.45), 0.5, 0.05),
        ),
        0.7,
        0.35,
    )


def cut(body, blade, start=0.0):
    return hall(
        mix(
            (above(recorded("impact-hits", body, start, 0.3), 110), 0.6),
            (above(air(0.14, 0.012, 7000, 1500), 1200), 1.0),
            (above(recorded("sword-clash", blade, 0, 0.35, -2), 1500), 0.6),
        ),
        0.6,
        0.3,
    )


def great_slash(whoosh, blade):
    return hall(
        mix(
            (air(0.52, 0.2, 4200, 260), 1.0),
            (recorded("whoosh-cuts", whoosh, 0, 0.4, -6), 0.45, 0.1),
            (ring(blade, -4, 0.8), 0.5, 0.14),
        ),
        1.1,
        0.45,
    )


def great_cut(blade):
    return hall(
        mix(
            (recorded("impact-hits", 3, 0.045, 0.45, -3), 0.7),
            (recorded("drum-edge-loud", 0, 0, 0.7), 0.45),
            (above(air(0.25, 0.015, 6000, 700), 800), 0.9),
            (recorded("lightning-1", 0, 0.12, 0.4, 5), 0.5),
            (above(recorded("sword-clash", blade, 0, 0.6, -5), 900), 0.7),
            (recorded("Rubble-Debris-Crash", 0, 0.1, 0.7), 0.4, 0.05),
        ),
        1.3,
        0.45,
    )


def shield_raise():
    return hall(
        mix(
            (recorded("shield-block", 4, 0, 0.5, -7), 0.8),
            (recorded("sword-clash", 7, 0, 0.8, -12), 0.5),
            (recorded("drum-center-loud", 0, 0, 0.6), 0.9),
            (swell(recorded("Bell-Tibetan-Bowl", 0, 0, 1.3, 5), 0.12), 0.5, 0.05),
            (air(0.7, 0.2, 2600, 300), 0.35, 0.03),
        ),
        1.4,
        0.5,
    )


def arrow_loose():
    return hall(
        mix(
            (above(recorded("arrow", 1), 90), 0.8),
            (recorded("arrow", 0, 0, 0.28), 0.8),
            (air(0.3, 0.05, 5200, 900), 0.8, 0.02),
        ),
        0.7,
        0.3,
    )


def mend():
    notes = [("hp-c5", 0.0), ("hp-e5", 0.07), ("hp-g5", 0.14), ("hp-b5", 0.22)]
    harp = mix(*[(recorded(name, 0, 0, 1.6), 0.6 + 0.12 * i, at) for i, (name, at) in enumerate(notes)])
    strings = mix((recorded("str-vn-c5", 0, 0.4, 1.7), 0.5), (recorded("str-vn-e5", 0, 0.4, 1.7), 0.5))
    return hall(mix((harp, 1.0), (swell(strings, 0.5), 0.5), (shimmer(1.5), 0.3, 0.05)), 2.0, 0.6)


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
    burst = roar(2.4) * np.exp(-np.arange(int(2.4 * RATE)) / RATE / 0.7)
    crackle = above(recorded("Detail-Fire-Crackles", 0, 14, 2.6), 400)
    return hall(
        mix(
            (recorded("lightning-1", 0, 0.05, 2.0, -3), 1.0),
            (recorded("Boom-Low-Distant", 0, 0, 1.2), 0.6),
            (recorded("drum-center-loud", 0, 0, 1.5, -5), 0.5),
            (burst, 1.0),
            (air(1.6, 0.12, 3200, 250), 0.9),
            (recorded("Rubble-Debris-Crash", 0, 0, 1.8, -2), 0.4, 0.1),
            (crackle, 0.6, 0.2),
        ),
        2.2,
        0.5,
    )


RECIPES = {
    "slash": [lambda: slash(3, 1, 5), lambda: slash(5, 3, 3), lambda: slash(2, 6, 6)],
    "slash-hit": [lambda: cut(3, 1, 0.045), lambda: cut(7, 4), lambda: cut(6, 6)],
    "great-slash": [lambda: great_slash(3, 7), lambda: great_slash(7, 6)],
    "great-hit": [lambda: great_cut(7), lambda: great_cut(2)],
    "shield-raise": [shield_raise],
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
