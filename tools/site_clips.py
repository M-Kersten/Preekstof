"""Put clips made with Preekstof in the phone at the top of the start page.

The phone swipes from one clip to the next, the way they pass by on Instagram or YouTube
Shorts. It plays a few seconds of each: the start, where the hook is. Give it the clips as
the app made them (9:16, out of Delen en downloaden), two to five of them:

    .venv/bin/python -m tools.site_clips clip1.mp4 clip2.mp4 clip3.mp4
    .venv/bin/python -m tools.site_clips --seconds 6 --start 0 a.mp4 b.mp4 c.mp4

Each becomes site/beeld/feed-<n>.mp4 (432×768, no sound, a few hundred kB) and a still of
its first frame, feed-<n>.webp, which the page shows until the film plays and to visitors who
asked for less motion. The list of clips in site/index.html, between <!-- clips --> and
<!-- /clips -->, is written again to match. Only clips of somebody who agreed to be on the
site belong here: the page is public.
"""

import argparse
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BEELD = ROOT / "site" / "beeld"
PAGE = ROOT / "site" / "index.html"
WIDTH, HEIGHT = 432, 768  # twice the phone on the page, so it stays sharp on a phone's screen
HEAVY = 2_000_000  # all clips together; the page is opened on phones, often not on wifi


def probe(path: Path) -> tuple[int, int, float]:
    out = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
                          "stream=width,height:format=duration", "-of", "json", str(path)],
                         check=True, capture_output=True, text=True).stdout
    info = json.loads(out)
    stream = info["streams"][0]
    return int(stream["width"]), int(stream["height"]), float(info["format"]["duration"])


def convert(source: Path, n: int, start: float, seconds: float) -> tuple[Path, Path]:
    width, height, duration = probe(source)
    if start >= duration:
        raise SystemExit(f"{source.name} duurt {duration:.1f} s; --start {start} valt erbuiten.")
    # A clip that is not upright is cut to 9:16 from its middle rather than squeezed.
    crop = "" if abs(width / height - 9 / 16) < 0.01 else "crop=ih*9/16:ih,"
    video, still = BEELD / f"feed-{n}.mp4", BEELD / f"feed-{n}.webp"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", f"{start}", "-t", f"{seconds}", "-i", str(source),
                    "-an", "-vf", f"{crop}scale={WIDTH}:{HEIGHT}:flags=lanczos,fps=30,format=yuv420p",
                    "-c:v", "libx264", "-profile:v", "high", "-preset", "slow", "-crf", "27",
                    "-movflags", "+faststart", str(video)], check=True)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(video), "-frames:v", "1",
                    "-c:v", "libwebp", "-quality", "78", str(still)], check=True)
    return video, still


def slides(count: int) -> str:
    """The clips as the page lists them. Only the first loads with the page; site.js fetches
    each next one while the one before it plays."""
    lines = []
    for n in range(1, count + 1):
        load = f'src="beeld/feed-{n}.mp4" preload="auto"' if n == 1 else f'data-src="beeld/feed-{n}.mp4" preload="none"'
        lines.append(f'            <video class="clip" muted playsinline {load} poster="beeld/feed-{n}.webp" '
                     f'width="{WIDTH}" height="{HEIGHT}"></video>')
    return "\n".join(lines)


def write_page(count: int) -> None:
    page = PAGE.read_text(encoding="utf-8")
    marked = re.compile(r"(<!-- clips -->).*?(\n *<!-- /clips -->)", re.S)
    if not marked.search(page):
        raise SystemExit("In site/index.html staan <!-- clips --> en <!-- /clips --> niet meer.")
    PAGE.write_text(marked.sub(lambda m: m.group(1) + "\n" + slides(count) + m.group(2), page), encoding="utf-8")


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("clips", nargs="+", type=Path, help="twee tot vijf clips uit Preekstof")
    parser.add_argument("--seconds", type=float, default=6.0, help="hoeveel seconden van elke clip (6)")
    parser.add_argument("--start", type=float, default=0.0, help="waar in elke clip dat begint (0)")
    args = parser.parse_args(argv)
    if not 2 <= len(args.clips) <= 5:
        raise SystemExit("Geef twee tot vijf clips: met één valt er niets te swipen.")
    if not shutil.which("ffmpeg"):
        raise SystemExit("FFmpeg staat niet op deze computer.")
    for old in list(BEELD.glob("feed-*.mp4")) + list(BEELD.glob("feed-*.webp")):
        old.unlink()
    total = 0
    for n, clip in enumerate(args.clips, start=1):
        video, still = convert(clip, n, args.start, args.seconds)
        size = video.stat().st_size + still.stat().st_size
        total += size
        print(f"feed-{n}: {clip.name}, {size / 1000:.0f} kB")
    write_page(len(args.clips))
    print(f"Samen {total / 1000:.0f} kB.")
    if total > HEAVY:
        print("Dat is zwaar voor een pagina die vaak op een telefoon opengaat: probeer --seconds lager.",
              file=sys.stderr)


if __name__ == "__main__":
    main()
