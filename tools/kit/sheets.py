#!/usr/bin/env python3
"""Picture sheets of a companion, always the same views, so that one can be laid beside another or beside an earlier one.

    python3 tools/kit/sheets.py quill [outfit] [moods] [rest] [run] [film] [--out folder]

`outfit`: standing from five sides, near, running, in the dungeon, and on a phone at the size of play. `moods`: every face from
three sides. `rest`: sitting, on a knee and cross-legged, where long cloth goes wrong first. `run`: walking, running and
stopping, frame by frame from the side. `film`: the same as a moving picture (.gif). Without a name it makes all of them.

Needs Pillow, the packages of `pnpm install`, and Chrome. Look at a sheet before you show it to anybody."""

import argparse
import json
import subprocess
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

CLIENT = Path(__file__).resolve().parent.parent.parent / "apps/client"
DARK, LIGHT = "#1d1b24", "#e8e2d8"
BODY = dict(at=1.0, far=9.2, pitch=0.12)
HEAD = dict(at=1.72, far=3.1, pitch=0.2)
MOODS = (("rest", None, "At rest"), ("pleased", "pleased", "Glad"), ("effort", "effort", "Effort"), ("hurt", "hurt", "Hurt"), ("surprised", "surprised", "Surprised (close-up only)"), ("worried", "worried", "Worried (close-up only)"))
RESTS = (("sit", "Sitting"), ("trace", "On a knee"), ("meditate", "Cross-legged"))
WAY = [["walk", 30], ["run", 40], ["stand", 30]]
FRAMES = (5, 12, 19, 26, 42, 45, 48, 51, 54, 57, 60, 63, 71, 73, 75, 78, 82, 88)


def plan(who, sheet):
    if sheet == "outfit":
        there = f"scene=archive&who={who}&fq=1&fr=-2&r=-2.4"
        return [
            dict(who=who, name="stands", turns=[0, -0.7, 0.7, 1.57, 3.14], lens=BODY, size=[2000, 2400]),
            dict(who=who, name="near", turns=[0, -0.66, 1.57], lens=HEAD, size=[1400, 1400]),
            # It runs to the right of the picture: only so do hair and cloth trail the right way.
            dict(who=who, name="runs", turns=[1.1, 1.57], act="run", frames=157, lens=BODY, size=[1400, 1700]),
            dict(page=f"{there}&q=1.4&zoom=8", name="dungeon", size=[1200, 800]),
            dict(page=f"{there}&q=1&zoom=3.2", name="phone", size=[844, 390], scale=2),
        ]
    if sheet == "moods":
        return [dict(who=who, name=name, mood=mood, close=True, turns=[0, -0.45, 0.8], lens=dict(HEAD, pitch=0.16), size=[1000, 1000]) for name, mood, _ in MOODS]
    if sheet == "rest":
        return [dict(who=who, name=act, act=act, turns=[0, 0.7, 1.57, 3.5], frames=260, lens=BODY, size=[1400, 1400]) for act, _ in RESTS]
    turn, acts = (1.57, WAY) if sheet == "run" else (1.2, [["stand", 15], ["walk", 45], ["run", 50], ["stand", 40]])
    return [dict(who=who, name="way", turn=turn, acts=acts, lens=BODY, size=[560, 680])]


class Sheet:
    def __init__(self, w, h):
        self.image = Image.new("RGB", (w, h), DARK)
        self.pen = ImageDraw.Draw(self.image)
        self.font = ImageFont.load_default(32)

    def say(self, x, y, text):
        self.pen.text((x, y), text, font=self.font, fill=LIGHT)

    def lay(self, file, x, y, size, box=None):
        picture = Image.open(file).convert("RGB")
        self.image.paste((picture.crop(box) if box else picture).resize(size, Image.Resampling.LANCZOS), (x, y))


def outfit(who, at):
    s = Sheet(2400, 3060)
    s.say(30, 18, f"{who.capitalize()}: standing, from five sides")
    for k in range(5):
        s.lay(at / f"stands-{k}.png", k * 480, 70, (480, 840), (400, 100, 1600, 2200))
    s.say(30, 934, "Near")
    for k in range(3):
        s.lay(at / f"near-{k}.png", k * 800, 985, (800, 800))
    s.say(30, 1804, "Running")
    for k in range(2):
        s.lay(at / f"runs-{k}.png", k * 600, 1855, (600, 660), (0, 0, 1400, 1540))
    s.say(1230, 1804, "In the dungeon")
    s.lay(at / "dungeon.png", 1220, 1855, (1170, 660), (0, 62, 1200, 739))
    s.say(30, 2534, "On a phone, at the size of play")
    s.lay(at / "phone.png", 30, 2585, (1010, 467))
    return s.image


def moods(who, at):
    s = Sheet(450 * len(MOODS), 1400)
    for x, (name, _, says) in enumerate(MOODS):
        s.say(x * 450 + 14, 10, says)
        for k in range(3):
            s.lay(at / f"{name}-{k}.png", x * 450, 54 + k * 449, (446, 446), (200, 130, 800, 730))
    return s.image


def rest(who, at):
    s = Sheet(2000, 1650)
    for y, (act, says) in enumerate(RESTS):
        s.say(14, y * 550 + 6, says)
        for k in range(4):
            s.lay(at / f"{act}-{k}.png", k * 500, y * 550 + 50, (497, 497), (250, 500, 1150, 1400))
    return s.image


def run(who, at):
    s = Sheet(217 * 9, 530)
    for k, i in enumerate(FRAMES):
        s.lay(at / f"way-{i:03}.jpg", k % 9 * 217, k // 9 * 265, (215, 260), (40, 60, 520, 640))
    return s.image


def film(who, at):
    frames = [Image.open(f).convert("RGB").crop((40, 0, 520, 680)) for f in sorted(at.glob("way-*.jpg"))]
    colours = frames[len(frames) // 2].quantize(200, dither=0)
    return [f.quantize(palette=colours, dither=0) for f in frames]


SHEETS = dict(outfit=outfit, moods=moods, rest=rest, run=run, film=film)


def main():
    asks = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    asks.add_argument("who")
    asks.add_argument("sheets", nargs="*")
    asks.add_argument("--out", type=Path, default=Path.cwd())
    asked = asks.parse_args()
    if unknown := set(asked.sheets) - set(SHEETS):
        asks.error(f"no such sheet: {', '.join(sorted(unknown))}; there are {', '.join(SHEETS)}")
    asked.out.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="dungeonsurge-sheets-") as kept:
        folders = {name: Path(kept) / name for name in asked.sheets or SHEETS}
        shots = []
        for name, folder in folders.items():
            folder.mkdir()
            shots += [dict(shot, name=f"{name}/{shot['name']}") for shot in plan(asked.who, name)]
        subprocess.run(["node", str(CLIENT / "scripts/photograph.mjs"), kept], input=json.dumps(shots), text=True, encoding="utf-8", check=True, cwd=CLIENT)
        for name, folder in folders.items():
            made = SHEETS[name](asked.who, folder)
            file = asked.out / f"{asked.who}-{name}.{'gif' if name == 'film' else 'png'}"
            if name == "film":
                made[0].save(file, save_all=True, append_images=made[1:], duration=30, loop=0)
            else:
                made.save(file)
            print(file)


if __name__ == "__main__":
    main()
