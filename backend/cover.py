"""A still to put in front of a clip: the cover.

Every platform shows one picture of a video before it plays, and offers to pick it out of the
video itself. That picture is a frame of a compressed video, caught wherever the slider
happened to stop: mid-word, mid-gesture, eyes half shut, and soft. A volunteer who posts the
clips said exactly that: "zelf een moment kiezen zorgt vaak voor een vage thumbnail".

So the app looks through the clip itself and offers the moments where the speaker is in the
frame and the picture is at its sharpest. The still is cut from the recording, not from the
finished video: one encode away from the camera, without captions over it, through the same
colour correction and the same frame as the clip, with the same logo in the corner. It comes
in every shape the clip comes in.

What is sharp is measured, not guessed: the more a picture changes from one pixel to the
next, the more detail is in it, and a head that moves while the shutter is open has less of
it than the same head a moment later. That is a number per frame, and the best of them are
offered, kept apart so five proposals are not five times the same second.
"""

import hashlib
import json
import subprocess
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Callable, Iterable, Iterator

import numpy as np

from . import clips, formats, look, renderer, vision
from .models import CropWindow, Output, Project, VideoInfo, Watermark, project_dir, write_atomic

LOOKS_PER_SECOND = 2.0  # how often the clip is looked at on the first pass
OFFERED = 5  # how many moments are proposed
APART = 2.0  # seconds between two proposals, at least
APART_SHARE = 1 / 12  # and at least this share of the clip, so a long clip is spread wider
FROM_EDGE = 0.5  # seconds kept clear of where the clip begins and ends
FROM_CUT = 0.6  # seconds kept clear of a change of camera, where frames blend
AROUND = 4  # frames either side of a proposal that are compared with it, at full rate
ROOM = 0.25  # how much of a face's size is looked at around it, for hair and chin
SMALL = 360  # pixels wide: a proposal on screen, not the cover itself
QUALITY = "2"  # JPEG, on FFmpeg's scale from 2 (best) to 31

# How much each thing counts against a moment. No face in the frame at all is the worst:
# the cover of a sermon clip is the preacher.
WITHOUT_FACE = 0.3
NEAR_A_CUT = 0.4
AT_THE_EDGE = 0.5
# Next to the best moment, a proposal has to be at least this good. Five proposals is the
# most, not the aim: a clip with two good moments gets two, not two and three soft ones.
WORTH_OFFERING = 0.35


class NoCover(RuntimeError):
    """There is nothing to make a cover from, said in words for the screen."""


@dataclass
class Moment:
    at: float  # seconds into the clip
    sharp: float  # how much detail the face (or, without one, the frame) holds
    face: float = 0.0  # how sure the model was of the face; 0 is none in the frame
    score: float = 0.0  # what it is ranked on, between 0 and 1


# --- where the frame is at a moment ------------------------------------------------------


def window_at(project: Project, at: float) -> CropWindow:
    """The window the clip looks through at `at` seconds: fixed, or where the path has it."""
    info = project.sourceInfo
    base = project.crop or renderer.default_crop(info, project.output)
    if project.cropStrategy == "tracked" and project.track and project.track.x:
        x = renderer.track_at(project.track, at)
        if x is not None:
            return base.model_copy(update={"x": min(1.0, max(0.0, x))})
    return base


def in_view(info: VideoInfo, output: Output, window: CropWindow) -> tuple[float, float, float, float]:
    """The part of the recording the window shows, in its own pixels: left, top, right, bottom."""
    g = renderer.crop_geometry(info, output, window)
    scale = g.scaled_w / info.width
    return g.left / scale, g.top / scale, (g.left + g.crop_w) / scale, (g.top + g.crop_h) / scale


# --- how sharp --------------------------------------------------------------------------


def sharpness(grey: np.ndarray) -> float:
    """How much a patch changes from pixel to pixel: the variance of its Laplacian.

    The standard measure for focus and motion blur. It says nothing in itself, only next to
    the same patch at another moment, which is all it is used for.
    """
    if grey.shape[0] < 3 or grey.shape[1] < 3:
        return 0.0
    g = grey.astype(np.float32)
    edges = 4 * g[1:-1, 1:-1] - g[:-2, 1:-1] - g[2:, 1:-1] - g[1:-1, :-2] - g[1:-1, 2:]
    return float(edges.var())


def patch(frame: np.ndarray, fit: vision.Fit, left: float, top: float, right: float, bottom: float) -> np.ndarray:
    """The grey of one rectangle of the recording, cut out of the square the models look at."""
    x0 = int(max(0, min(vision.SIDE, left * fit.scale + fit.pad_x)))
    x1 = int(max(0, min(vision.SIDE, right * fit.scale + fit.pad_x)))
    y0 = int(max(0, min(vision.SIDE, top * fit.scale + fit.pad_y)))
    y1 = int(max(0, min(vision.SIDE, bottom * fit.scale + fit.pad_y)))
    return frame[y0:y1, x0:x1].astype(np.float32) @ np.array([0.299, 0.587, 0.114], np.float32)


def measure(frame: np.ndarray, fit: vision.Fit, faces: list[vision.Box],
            view: tuple[float, float, float, float]) -> tuple[float, float]:
    """(sharpness, face score) of one frame, as the clip's window sees it.

    The face that counts is the largest one inside the window: the speaker the clip is
    framed on, not somebody in the front row. Without one the whole window is measured, so
    a clip of hands on a keyboard still gets its sharpest frames.
    """
    left, top, right, bottom = view
    seen = [f for f in faces if left <= f.x <= right and top <= f.y <= bottom]
    if not seen:
        return sharpness(patch(frame, fit, left, top, right, bottom)), 0.0
    face = max(seen, key=lambda f: f.w * f.h)
    grow_w, grow_h = face.w * (0.5 + ROOM), face.h * (0.5 + ROOM)
    return (sharpness(patch(frame, fit, face.x - grow_w, face.y - grow_h, face.x + grow_w, face.y + grow_h)),
            face.score)


def frames(source: Path, info: VideoInfo, start: float, length: float, every: int = 1) -> Iterator[np.ndarray]:
    """Every `every`-th frame of a stretch of the recording, in the square the face model takes.

    Counted, not timed. The n-th picture that comes out is frame n × every after the seek,
    so it is known to within one frame which moment was measured. Asking FFmpeg for "two
    frames a second" instead rounds each to the nearest half second, and a head that was
    measured sharp could be a quarter of a second away from the frame that was then taken.
    """
    fit = vision.fit_for(info.width, info.height)
    pick = f"select='not(mod(n\\,{every}))'," if every > 1 else ""
    command = ["ffmpeg", "-v", "error", "-ss", f"{max(0.0, start):.3f}", "-t", f"{length:.3f}", "-i", str(source),
               # Renumbered one after the other, so nothing is doubled or dropped to keep time.
               "-vf", (f"{pick}setpts=N/(25*TB),scale={fit.width}:{fit.height},"
                       f"pad={vision.SIDE}:{vision.SIDE}:{fit.pad_x}:{fit.pad_y}:color=black"),
               "-r", "25", "-pix_fmt", "rgb24", "-f", "rawvideo", "-"]
    size = vision.SIDE * vision.SIDE * 3
    with subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL) as reading:
        while True:
            raw = reading.stdout.read(size)
            if len(raw) < size:
                break
            yield np.frombuffer(raw, np.uint8).reshape(vision.SIDE, vision.SIDE, 3)
        reading.stdout.close()
        reading.wait()


Finder = Callable[[np.ndarray], list[vision.Box]]


def face_finder(fit: vision.Fit) -> Finder:
    """The face model, or a stand-in that sees nobody when it cannot be loaded.

    A cover without the model is still the sharpest frame of the clip, which is most of
    what was asked for, so a missing model is no reason to offer nothing.
    """
    try:
        eyes = vision.Eyes(fit, with_person=False)
    except Exception:  # noqa: BLE001  no model file, no onnxruntime
        return lambda _frame: []
    return lambda frame: eyes.look(frame, with_people=False)[0]


def look_through(project: Project, source: Path, start: float, length: float,
                 finder: Finder | None = None, on_progress: Callable[[float], None] | None = None,
                 should_stop: Callable[[], None] | None = None) -> list[Moment]:
    """Every moment of the first pass, measured. Two looks a second is plenty to find the
    stretches where the speaker holds still; the exact frame is settled afterwards."""
    info = project.sourceInfo
    fit = vision.fit_for(info.width, info.height)
    finder = finder or face_finder(fit)
    rate = info.fps or 25.0
    every = max(1, int(rate / LOOKS_PER_SECOND + 0.5))
    seen: list[Moment] = []
    expected = max(1, int(length * rate / every))
    for n, frame in enumerate(frames(source, info, start, length, every)):
        if should_stop:
            should_stop()
        at = n * every / rate
        view = in_view(info, project.output, window_at(project, at))
        sharp, face = measure(frame, fit, finder(frame), view)
        seen.append(Moment(at=round(at, 3), sharp=sharp, face=face))
        if on_progress:
            on_progress(min(1.0, (n + 1) / expected))
    return seen


# --- which ones to offer ------------------------------------------------------------------


def rank(seen: Iterable[Moment], length: float, cuts: Iterable[float] = (), count: int = OFFERED) -> list[Moment]:
    """The moments worth offering, best first, kept apart from each other.

    Sharpness is compared within the clip: the sharpest frame with a face in it is 1 and the
    rest are a share of that. A frame without a face, one right on a change of camera and
    one at the very edge of the clip can each still be chosen, when the clip has nothing
    better, but lose to an ordinary frame that has none of those against it.
    """
    seen = list(seen)
    if not seen:
        return []
    with_face = [m.sharp for m in seen if m.face > 0]
    top = max(with_face) if with_face else max(m.sharp for m in seen)
    cuts = list(cuts)
    for m in seen:
        score = (m.sharp / top) if top > 0 else 0.0
        # A face the model is sure of is one that looks at the camera, more or less.
        score *= (0.6 + 0.4 * min(1.0, m.face)) if m.face > 0 else WITHOUT_FACE
        if any(abs(m.at - cut) < FROM_CUT for cut in cuts):
            score *= NEAR_A_CUT
        if m.at < FROM_EDGE or m.at > length - FROM_EDGE:
            score *= AT_THE_EDGE
        m.score = round(min(1.0, score), 4)
    apart = max(APART, length * APART_SHARE)
    chosen: list[Moment] = []
    for m in sorted(seen, key=lambda m: (-m.score, m.at)):
        if chosen and m.score < chosen[0].score * WORTH_OFFERING:
            break
        if all(abs(m.at - other.at) >= apart for other in chosen):
            chosen.append(m)
        if len(chosen) == count:
            break
    return chosen


def settle(project: Project, source: Path, start: float, length: float, moment: Moment,
           finder: Finder | None = None) -> Moment:
    """The exact frame around a proposal: the middle of the sharpest three in a row.

    The first pass looks twice a second, and between two looks a head turns and comes back.
    Here the frames around the proposal are read at the recording's own rate. A frame is
    judged by the dullest of itself and its two neighbours, because a seek lands on a frame
    or the one beside it: in the middle of three sharp ones, either is a good cover.
    """
    info = project.sourceInfo
    rate = info.fps or 25.0
    first = max(0.0, moment.at - (AROUND + 1) / rate)
    last = min(max(0.0, length - 1 / rate), moment.at + (AROUND + 1) / rate)
    if last <= first:
        return moment
    fit = vision.fit_for(info.width, info.height)
    finder = finder or face_finder(fit)
    read: list[tuple[float, float]] = []  # (sharpness, face) per frame
    for k, frame in enumerate(frames(source, info, start + first, last - first + 1 / rate)):
        at = first + k / rate
        read.append(measure(frame, fit, finder(frame), in_view(info, project.output, window_at(project, at))))
    if len(read) < 3:
        return moment
    best, best_key = moment, None
    for k in range(1, len(read) - 1):
        three = read[k - 1:k + 2]
        # A face that is there beats one that is not, whatever the detail around it.
        key = (all(face > 0 for _sharp, face in three), min(sharp for sharp, _face in three))
        if best_key is None or key > best_key:
            best_key = key
            best = Moment(at=round(first + k / rate, 3), sharp=read[k][0], face=read[k][1], score=moment.score)
    return best


# --- making the picture ---------------------------------------------------------------------


def still_command(source: Path, seek: float, info: VideoInfo, output: Output, window: CropWindow,
                  colour: str, watermark: Watermark | None, target: Path | None,
                  width: int | None = None) -> list[str]:
    """The FFmpeg call for one frame of the recording, framed and coloured as the clip is.

    `target` left out sends the picture to stdout, for a look at a moment that is not kept.
    `width` makes a small one: a proposal on screen rather than the cover.
    """
    chain = f"{colour}{renderer.static_crop_filter(info, output, window)},setsar=1"
    cmd = ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-ss", f"{max(0.0, seek):.3f}", "-i", str(source)]
    logo = renderer.watermark_file(watermark)
    if logo is not None and watermark is not None:
        cmd += ["-i", str(logo)]
        graph = (f"[0:v]{chain}[v0];"
                 f"[1:v]format=rgba,colorchannelmixer=aa={watermark.opacity:.2f},"
                 f"scale={max(16, int(output.width * watermark.width))}:-1[wm];"
                 f"[v0][wm]overlay={renderer.overlay_position(watermark)}:format=auto[v1]")
    else:
        graph = f"[0:v]{chain}[v1]"
    graph += f";[v1]scale={width}:-2:flags=lanczos,format=yuvj420p[out]" if width else ";[v1]format=yuvj420p[out]"
    cmd += ["-filter_complex", graph, "-map", "[out]", "-frames:v", "1", "-q:v", QUALITY]
    cmd += ["-f", "image2", "-c:v", "mjpeg", "-update", "1", str(target)] if target else \
           ["-f", "image2pipe", "-c:v", "mjpeg", "pipe:1"]
    return cmd


def colour_of(project: Project, source: Path, start: float, length: float) -> str:
    """The clip's colour correction, as the render applies it."""
    if not project.enhance.on:
        return ""
    levels = look.remembered(project_dir(project.id) / "work", source, start, length)
    return look.chain(look.look_for(levels)) if levels else ""


def picture(project: Project, at: float, shape: formats.Shape = formats.UPRIGHT,
            target: Path | None = None, width: int | None = None) -> bytes:
    """One frame of the clip at `at` seconds, in one shape. Returns the JPEG when not saved."""
    try:
        source, start, length = clips.source_of(project)
    except clips.MissingFootage as exc:
        raise NoCover(str(exc)) from exc
    info = project.sourceInfo
    at = max(0.0, min(at, max(0.0, length - 0.04)))
    output = formats.output_for(shape, project.output)
    if target is not None:
        target.parent.mkdir(parents=True, exist_ok=True)
    cmd = still_command(source, start + at, info, output, window_at(project, at),
                        colour_of(project, source, start, length), project.watermark, target, width)
    done = subprocess.run(cmd, capture_output=True)
    if done.returncode != 0 or (target is None and not done.stdout) or (target is not None and not target.is_file()):
        raise NoCover(renderer.ffmpeg_message(done.stderr.decode("utf-8", "replace"))
                      .replace("Het maken van de video", "Het maken van de omslag"))
    return done.stdout


# --- what is kept ----------------------------------------------------------------------------

# Everything about a clip that ends up in a still of it. The captions, the music, the hook and
# the end screen are not: a cover made before a word was fixed is still the right cover.
IN_THE_PICTURE = {"origin", "output", "watermark", "enhance", "cropStrategy", "crop", "track"}


def recipe(project: Project) -> str:
    """What a still of this clip is made from right now, boiled down like formats.recipe."""
    said = project.model_dump(mode="json", include=IN_THE_PICTURE)
    if not project.enhance.on:
        said.pop("enhance", None)
    return hashlib.sha256(json.dumps(said, sort_keys=True).encode("utf-8")).hexdigest()[:16]


def file_for(shape: formats.Shape) -> str:
    return "cover.jpg" if shape.key == formats.MAIN else f"cover-{shape.key}.jpg"


def output_dir(project_id: str) -> Path:
    return project_dir(project_id) / "output"


def options_dir(project_id: str) -> Path:
    return project_dir(project_id) / "work" / "covers"


def read(path: Path) -> dict:
    try:
        kept = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return kept if isinstance(kept, dict) else {}


def options(project: Project) -> list[dict]:
    """The proposals on disk, when they were found for the frame the clip has now."""
    kept = read(options_dir(project.id) / "options.json")
    if kept.get("recipe") != recipe(project):
        return []
    return [m for n, m in enumerate(kept.get("moments", []))
            if (options_dir(project.id) / f"option-{n}.jpg").is_file()]


def find(project: Project, on_progress: Callable[[float, str], None] | None = None,
         should_stop: Callable[[], None] | None = None, finder: Finder | None = None) -> list[dict]:
    """Look through the clip, settle on the moments worth offering, and make a small picture
    of each for the screen."""
    try:
        source, start, length = clips.source_of(project)
    except clips.MissingFootage as exc:
        raise NoCover(str(exc)) from exc
    report = on_progress or (lambda _f, _m: None)
    report(0.0, "De clip wordt doorgekeken")
    seen = look_through(project, source, start, length, finder,
                        on_progress=lambda f: report(0.7 * f, "De clip wordt doorgekeken"), should_stop=should_stop)
    cuts = project.track.cuts if project.track else []
    best = rank(seen, length, cuts)
    if not best:
        raise NoCover("In deze clip is geen beeld gevonden om een omslag van te maken.")
    folder = options_dir(project.id)
    folder.mkdir(parents=True, exist_ok=True)
    for old in folder.glob("option-*.jpg"):
        old.unlink(missing_ok=True)
    moments = []
    for n, moment in enumerate(best):
        if should_stop:
            should_stop()
        report(0.7 + 0.3 * n / len(best), "De scherpste beelden worden klaargezet")
        exact = settle(project, source, start, length, moment, finder)
        picture(project, exact.at, target=folder / f"option-{n}.jpg", width=SMALL)
        moments.append({"at": exact.at, "score": exact.score, "face": exact.face > 0})
    write_atomic(folder / "options.json", json.dumps({"recipe": recipe(project), "moments": moments}, indent=2))
    report(1.0, "Klaar")
    return moments


def make(project: Project, at: float) -> dict:
    """Make the cover of this moment, in every shape, and write down what it was made from."""
    folder = output_dir(project.id)
    for shape in formats.SHAPES.values():
        picture(project, at, shape, folder / file_for(shape))
    record = {"at": round(at, 3), "recipe": recipe(project),
              "madeAt": datetime.now(timezone.utc).isoformat(timespec="seconds")}
    write_atomic(folder / "cover.json", json.dumps(record, indent=2))
    return record


def chosen(project: Project) -> dict | None:
    """The cover that was made, and whether the clip has been reframed since."""
    record = read(output_dir(project.id) / "cover.json")
    if "at" not in record or not (output_dir(project.id) / file_for(formats.UPRIGHT)).is_file():
        return None
    return {
        "at": record["at"],
        "madeAt": record.get("madeAt"),
        # Made for another frame, another logo or another colour than the clip has now.
        "stale": record.get("recipe") != recipe(project),
        "shapes": [{"key": shape.key, "ratio": shape.ratio, "name": shape.name,
                    "width": shape.width, "height": shape.height}
                   for shape in formats.SHAPES.values()
                   if (output_dir(project.id) / file_for(shape)).is_file()],
    }
