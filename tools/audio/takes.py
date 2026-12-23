#!/usr/bin/env python3
"""Turns the recordings made with Qwen3-TTS into the game's voice files.

    npx tsx tools/audio/lines.ts > /tmp/lines.json
    python3 tools/audio/takes.py /tmp/lines.json <folder of recordings>

The folder holds <name>/<the line>-take<n>.wav, several takes a line; takes.json,
beside this file, says which one the game uses. Each is trimmed, brought to the
same loudness and, where cast.json says `lower`, lowered by that many semitones
without getting slower.

Needs numpy, scipy and ffmpeg.
"""

import json
import subprocess
import sys
from pathlib import Path

import numpy as np

from voices import HERE, OUT, RATE, finish, save


def read(path, lower):
    # Played slower it is lower, and a bigger man's; atempo then gives the pace back.
    slow = 2 ** (-lower / 12)
    filters = f"aresample={RATE},asetrate={round(RATE * slow)},aresample={RATE},atempo={1 / slow}"
    command = ["ffmpeg", "-loglevel", "error", "-i", str(path), "-ac", "1"]
    command += ["-af", filters if lower else f"aresample={RATE}", "-f", "f32le", "-"]
    raw = subprocess.run(command, capture_output=True, check=True).stdout
    return np.frombuffer(raw, "<f4")


def main():
    lines_file, folder = sys.argv[1:3]
    cast = json.loads((HERE / "cast.json").read_text())
    takes = json.loads((HERE / "takes.json").read_text())
    for line in json.loads(Path(lines_file).read_text()):
        name = line["file"].removeprefix("voices/").removesuffix(".mp3")
        recording = Path(folder) / f"{name}-take{takes[name]}.wav"
        save(OUT / line["file"], finish(read(recording, cast[line["speaker"]].get("lower", 0))))


if __name__ == "__main__":
    main()
