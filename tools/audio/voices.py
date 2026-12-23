#!/usr/bin/env python3
"""Records new lines with Kokoro, a free voice model (Apache 2.0) that needs no graphics card.

A stand-in for a line that has no Qwen3-TTS recording yet (see takes.py).

    npx tsx tools/audio/lines.ts > /tmp/lines.json
    python3 tools/audio/voices.py /tmp/lines.json model.onnx voices.npz [--all]

Writes the lines that have no recording yet to apps/client/public/audio (all
of them with --all). cast.json, beside this file, says who has which voice;
its descriptions are for tools that design a voice from words.

Needs numpy, scipy, kokoro-onnx, ffmpeg, and Kokoro-82M v1.0 as ONNX with its
voices (https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX).
"""

import json
import subprocess
import sys
from pathlib import Path

import numpy as np
from scipy.signal import resample_poly

HERE = Path(__file__).parent
OUT = HERE.parent.parent / "apps/client/public/audio"
RATE = 24000
# Every line as loud as the next, whoever speaks.
LOUDNESS = 0.16
# Said slowly, whatever the voice's own pace.
PACE = {"chant": 0.86, "release": 0.8, "join": 0.92}


def speak(kokoro, cast, line):
    shift = 2 ** (cast["semitones"] / 12)
    # A higher voice is a slower recording played faster: ask for that much slower.
    speed = cast["speed"] * PACE.get(line["kind"], 1) / shift
    # A word in capitals would be spelled out, and Kokoro slurs this one in one piece.
    text = line["text"].strip(".").replace("CINDERFALL", "Cinder fall")
    if text[-1].isalnum():
        text += "."
    audio, _ = kokoro.create(text, cast["voice"], speed, cast["lang"])
    if shift != 1:
        audio = resample_poly(audio, 1000, round(1000 * shift))
    return audio


def finish(audio):
    """No silence before the first word, an even loudness, and no peak above full scale."""
    level = np.abs(audio)
    loud = np.flatnonzero(level > 0.02 * level.max())
    audio = audio[max(0, loud[0] - 120) : loud[-1] + 1200].astype(np.float64)
    spoken = np.abs(audio) > 0.05 * np.abs(audio).max()
    audio *= LOUDNESS / np.sqrt(np.mean(audio[spoken] ** 2))
    audio = np.tanh(audio * 1.1) / 1.1
    audio[-600:] *= np.linspace(1, 0, 600)
    return audio


def save(path, audio):
    path.parent.mkdir(parents=True, exist_ok=True)
    command = ["ffmpeg", "-loglevel", "error", "-y", "-f", "f32le", "-ar", str(RATE), "-ac", "1"]
    command += ["-i", "-", "-c:a", "libmp3lame", "-b:a", "64k", "-map_metadata", "-1", str(path)]
    subprocess.run(command, input=audio.astype("<f4").tobytes(), check=True)


def main():
    from kokoro_onnx import Kokoro

    lines_file, model, voices = sys.argv[1:4]
    cast = json.loads((HERE / "cast.json").read_text())
    kokoro = Kokoro(model, voices)
    for line in json.loads(Path(lines_file).read_text()):
        path = OUT / line["file"]
        if path.exists() and "--all" not in sys.argv:
            continue
        save(path, finish(speak(kokoro, cast[line["speaker"]], line)))
        print(line["file"])


if __name__ == "__main__":
    main()
