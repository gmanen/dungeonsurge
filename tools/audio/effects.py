#!/usr/bin/env python3
"""Builds the fight's sound effects.

    python3 tools/audio/effects.py <folder of SFX Kit sounds>

Writes apps/client/public/audio/effects/*.mp3: layers of SFX Kit by Wyzowl
(https://github.com/wyzowl/sfx-kit, CC0) and sounds computed here (metal,
bow strings, fire, horn). `RECIPES` says what each is made of; which moves
play it is in packages/content/data/sounds.json.

Needs numpy, scipy and ffmpeg.
"""

import subprocess
import sys
from pathlib import Path

import numpy as np
from scipy.signal import butter, resample_poly, sosfilt

OUT = Path(__file__).parent.parent.parent / "apps/client/public/audio/effects"
RATE = 44100
KIT = Path(sys.argv[1]) if len(sys.argv) > 1 else Path()
rng = np.random.default_rng(7)


def times(seconds):
    return np.arange(int(seconds * RATE)) / RATE


def band(x, low, high):
    return sosfilt(butter(2, [low, high], "bandpass", fs=RATE, output="sos"), x)


def low(x, cut):
    return sosfilt(butter(2, cut, fs=RATE, output="sos"), x)


def kit(name, rate=1.0):
    """A sound of the kit, played `rate` times as fast."""
    (path,) = KIT.glob(f"**/{name}.flac")
    command = ["ffmpeg", "-loglevel", "error", "-i", str(path), "-f", "f32le"]
    command += ["-ac", "1", "-ar", str(RATE), "-"]
    raw = subprocess.run(command, capture_output=True, check=True).stdout
    x = np.frombuffer(raw, "<f4").astype(np.float64)
    if rate != 1:
        x = resample_poly(x, 100, round(100 * rate))
    return x / np.abs(x).max()


def metal(pitch, seconds, bright=1.0):
    """Struck iron: partials that do not line up, the high ones gone first."""
    t = times(seconds)
    x = np.zeros_like(t)
    for i, ratio in enumerate([1, 1.51, 2.32, 2.98, 4.21, 5.43, 6.79, 8.21]):
        f = pitch * ratio * rng.uniform(0.985, 1.015)
        fade = seconds / (3 + i * 1.6)
        x += np.sin(2 * np.pi * f * t + rng.uniform(0, 6)) * np.exp(-t / fade) * bright**i / (1 + i * 0.35)
    x += band(rng.standard_normal(len(t)), 2500, 9000) * np.exp(-t / 0.008) * 1.5
    return x / np.abs(x).max()


def thud(pitch, seconds):
    t = times(seconds)
    f = pitch * (1 + 1.4 * np.exp(-t / 0.018))
    x = np.sin(2 * np.pi * np.cumsum(f) / RATE) * np.exp(-t / (seconds / 4))
    x += low(rng.standard_normal(len(t)), 900) * np.exp(-t / 0.02) * 1.6
    return x / np.abs(x).max()


def string(pitch):
    """A bow let go."""
    t = times(0.28)
    x = np.sin(2 * np.pi * pitch * t * (1 + 0.25 * np.exp(-t / 0.02))) * np.exp(-t / 0.045)
    x += 0.5 * np.sin(2 * np.pi * pitch * 2.02 * t) * np.exp(-t / 0.03)
    x += band(rng.standard_normal(len(t)), 1200, 5000) * np.exp(-t / 0.012)
    return x / np.abs(x).max()


def creak():
    """A bow drawn: small slips of wood, closer and closer."""
    x = np.zeros(int(0.42 * RATE))
    at = 0.0
    while at < 0.38:
        i = int(at * RATE)
        n = min(500, len(x) - i)
        x[i : i + n] += np.exp(-np.arange(n) / 70) * np.sin(np.arange(n) * 0.09) * (0.3 + at)
        at += 0.03 - at * 0.045 + rng.uniform(0, 0.004)
    return x / np.abs(x).max()


def fire(seconds, rise):
    """A roar with crackle in it, swelling when `rise`."""
    t = times(seconds)
    roar = band(rng.standard_normal(len(t)), 70, 700)
    roar *= 1 + 0.5 * low(rng.standard_normal(len(t)), 9) * 60
    crackle = band(rng.standard_normal(len(t)), 1800, 7000) * (rng.random(len(t)) > 0.9994)
    crackle = sosfilt(butter(1, [900, 6000], "bandpass", fs=RATE, output="sos"), crackle * 40)
    x = roar / np.abs(roar).max() + 0.5 * crackle / max(1e-9, np.abs(crackle).max())
    if rise:
        x *= 0.25 + 0.75 * (t / seconds) ** 1.5
    return x / np.abs(x).max()


def tone(pitches, seconds, step=0.0, fade=3.0):
    """Soft bells, one after the other."""
    x = np.zeros(int((seconds + step * len(pitches)) * RATE))
    t = times(seconds)
    for i, p in enumerate(pitches):
        bell = np.exp(-t * fade) * (1 - np.exp(-t / 0.004))
        bell *= np.sin(2 * np.pi * p * t) + 0.35 * np.sin(4 * np.pi * p * t) + 0.12 * np.sin(6.02 * np.pi * p * t)
        at = int(i * step * RATE)
        x[at : at + len(t)] += bell
    return x / np.abs(x).max()


def horn(pitch, seconds):
    t = times(seconds)
    f = pitch * (1 - 0.06 * np.exp(-t / 0.05)) * (1 + 0.004 * np.sin(2 * np.pi * 5 * t))
    phase = 2 * np.pi * np.cumsum(f) / RATE
    x = sum(np.sin(k * phase) / k**0.9 for k in range(1, 12))
    x = low(x, 1500) * np.minimum(1, t / 0.06) * np.minimum(1, (seconds - t) / 0.25)
    return x / np.abs(x).max()


def growl(seconds):
    """Something big about to come down: a low swell that beats faster and faster."""
    t = times(seconds)
    u = t / seconds
    phase = 2 * np.pi * np.cumsum(48 + 34 * u) / RATE
    x = np.tanh(3 * (np.sin(phase) + 0.5 * np.sin(2.01 * phase)))
    beat = 0.55 + 0.45 * np.sin(2 * np.pi * np.cumsum(3 + 9 * u) / RATE)
    x = low(x, 600) * beat + 0.3 * band(rng.standard_normal(len(t)), 90, 400)
    x *= 0.3 + 0.7 * u
    return x / np.abs(x).max()


def mix(*layers):
    """(sound, volume, start in seconds), laid over each other."""
    layers = [(layer + (0.0,))[:3] for layer in layers]
    x = np.zeros(max(len(s) + int(at * RATE) for s, _, at in layers))
    for sound, volume, at in layers:
        i = int(at * RATE)
        x[i : i + len(sound)] += sound * volume
    return x


def loops(x, seam=0.4):
    """Folds the end over the beginning, so that it can go round without a click."""
    n = int(seam * RATE)
    up = np.sqrt(np.linspace(0, 1, n))
    head, tail = x[:n] * up, x[-n:] * up[::-1]
    return np.concatenate([head + tail, x[n:-n]])


RECIPES = {
    "blade-swing": [lambda r=r: kit("swish-hard", r) for r in (1.0, 0.9, 1.12)],
    "blade-hit": [
        lambda p=p, k=k: mix((kit(k), 1.0), (metal(p, 0.16, 0.8), 0.35), (thud(120, 0.14), 0.7))
        for p, k in ((1500, "impact-light-hard"), (1720, "impact-medium-firm"), (1320, "impact-light-firm"))
    ],
    "heavy-swing": [lambda r=r: kit("whoosh-fast-hard", r) for r in (0.85, 0.75)],
    "heavy-hit": [
        lambda k=k, p=p: mix((kit(k), 1.0), (thud(70, 0.3), 1.0), (metal(p, 0.3, 0.8), 0.3))
        for k, p in (("impact-heavy-hard", 900), ("impact-deep-hard", 780))
    ],
    "rush": [lambda: mix((kit("whoosh-medium-hard"), 1.0), (thud(80, 0.15), 0.5))],
    "war-cry": [lambda: mix((thud(75, 0.4), 1.0), (thud(75, 0.5), 1.0, 0.16), (metal(520, 0.7, 0.8), 0.5, 0.16))],
    "shield-up": [lambda: mix((metal(340, 0.9, 0.85), 1.0), (kit("impact-heavy-firm"), 0.8), (thud(90, 0.3), 0.6))],
    "shield-hit": [
        lambda p=p: mix((metal(p, 0.55, 0.85), 1.0), (kit("impact-heavy-hard"), 0.7)) for p in (430, 490)
    ],
    "bow-draw": [creak],
    "bow-shot": [
        lambda p=p, r=r: mix((string(p), 1.0), (kit("swish-medium", r), 0.6, 0.02))
        for p, r in ((190, 1.1), (210, 1.25))
    ],
    "arrow-hit": [
        lambda k=k: mix((kit(k), 1.0), (thud(180, 0.08), 0.8)) for k in ("impact-light-firm", "impact-light-soft")
    ],
    "magic-shot": [
        lambda r=r: mix((fire(0.35, False) * np.exp(-times(0.35) / 0.12), 1.0), (kit("whoosh-fast-medium", r), 0.8))
        for r in (0.9, 1.05)
    ],
    "magic-hit": [lambda: mix((fire(0.3, False) * np.exp(-times(0.3) / 0.07), 1.0), (thud(110, 0.15), 0.6))],
    "holy-shot": [lambda: mix((tone([1175, 1760], 0.5, 0.04, 8), 0.8), (kit("whoosh-fast-soft"), 0.6))],
    "heal": [lambda: mix((tone([659, 880, 1109, 1319], 0.9, 0.08, 4), 0.8), (kit("shimmer-medium-soft"), 0.5))],
    "fire-gathering": [lambda: loops(mix((fire(6.4, False), 0.8), (tone([110, 165], 6.4, 0, 0.0), 0.25)))],
    "fire-fall": [
        lambda: mix(
            (kit("cinematic-slam-massive"), 1.0),
            (fire(2.6, False) * np.exp(-times(2.6) / 0.8), 0.9),
            (thud(45, 0.9), 0.9),
        )
    ],
    "club-hit": [
        lambda k=k: mix((kit(k), 1.0), (thud(95, 0.2), 0.8)) for k in ("impact-medium-hard", "impact-heavy-soft")
    ],
    "bite": [
        lambda r=r: mix((kit("mechanical-latch-light", r), 0.8), (kit("impact-light-soft", r), 1.0)) for r in (1.3, 1.5)
    ],
    "quake-warning": [lambda: mix((growl(3.4), 1.0), (kit("riser-2s-strong"), 0.35, 1.2))[: int(3.4 * RATE)]],
    "quake": [lambda: mix((kit("cinematic-slam-big"), 1.0), (thud(40, 1.0), 1.0), (kit("bass-rumble-short"), 0.6))],
    "hurt": [
        lambda p=p: mix((thud(p, 0.22), 1.0), (kit("impact-medium-soft"), 0.8)) for p in (62, 70)
    ],
    "dodge": [lambda r=r: kit("whoosh-fast-soft", r) for r in (0.95, 1.1)],
    "refused": [lambda: mix((thud(150, 0.07), 1.0), (thud(120, 0.07), 1.0, 0.09))],
    "opening": [lambda: mix((tone([988, 1480], 0.6, 0.09, 5), 1.0), (metal(1976, 0.4, 0.7), 0.15))],
    "payoff": [lambda: mix((kit("cinematic-metal-big"), 0.9), (thud(55, 0.5), 1.0), (tone([1480], 0.5, 0, 6), 0.2))],
    "horn": [lambda: mix((horn(147, 0.5), 0.8), (horn(196, 1.2), 1.0, 0.42))],
    "monster-down": [lambda p=p: mix((thud(p, 0.3), 1.0), (kit("foley-fabric-touch"), 0.7, 0.05)) for p in (85, 74)],
    "ally-down": [lambda: mix((thud(60, 0.5), 1.0), (tone([392, 311, 233], 0.9, 0.16, 3), 0.8, 0.05))],
    "won": [lambda: tone([523, 659, 784, 1047], 1.6, 0.13, 2)],
    "lost": [lambda: tone([392, 370, 311, 196], 1.8, 0.24, 1.8)],
}

# Sounds that go round, or are cut to a length, keep their ends as they are.
WHOLE = {"fire-gathering", "quake-warning"}


def finish(x, whole):
    x = x - x.mean()
    if not whole:
        loud = np.flatnonzero(np.abs(x) > 0.02 * np.abs(x).max())
        x = x[max(0, loud[0] - 40) : loud[-1] + 1]
        n = min(len(x) // 4, 1500)
        x[-n:] *= np.linspace(1, 0, n)
    x = np.tanh(1.3 * x / np.abs(x).max())
    return 0.89 * x / np.abs(x).max()


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for old in OUT.glob("*.mp3"):
        old.unlink()
    for name, takes in RECIPES.items():
        for i, make in enumerate(takes, 1):
            x = finish(make(), name in WHOLE)
            command = ["ffmpeg", "-loglevel", "error", "-y", "-f", "f32le", "-ar", str(RATE), "-ac", "1", "-i", "-"]
            command += ["-c:a", "libmp3lame", "-b:a", "96k", "-map_metadata", "-1", str(OUT / f"{name}-{i}.mp3")]
            subprocess.run(command, input=x.astype("<f4").tobytes(), check=True)
            print(f"{name}-{i}  {len(x) / RATE:.2f} s")


if __name__ == "__main__":
    main()
