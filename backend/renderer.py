"""FFmpeg rendering: 9:16 crop -> burned-in subtitles -> outro -> H.264/AAC MP4.

The crop is a pluggable "strategy". Part 1 only implements "static"; Part 2 can
add a "tracked" strategy that turns tracking data into an animated crop path
without touching the rest of the pipeline.
"""

import json
import math
import os
import re
import subprocess
import threading
import time
from dataclasses import dataclass
from fractions import Fraction
from pathlib import Path
from typing import Callable

from .models import (FONTS_DIR, OWN_TEMPLATES, REPLACE_TRIES, REPLACE_WAIT, CropWindow, MusicSettings, Output,
                     Track, VideoInfo, Watermark)

ProgressCallback = Callable[[float, str], None]


def ffmpeg_message(stderr: str) -> str:
    """Turn FFmpeg output into something a user can act on."""
    text = stderr.strip()
    lowered = text.lower()
    if "no space left" in lowered:
        return "Er is geen ruimte meer op de schijf. Maak ruimte vrij en probeer het opnieuw."
    if "permission denied" in lowered:
        return "De app mag niet naar deze map schrijven. Controleer de rechten van de projectmap."
    if "invalid data found" in lowered or "moov atom not found" in lowered:
        return "Het videobestand lijkt beschadigd of onvolledig. Probeer het opnieuw te exporteren of te uploaden."
    return "Het maken van de video is mislukt: " + text[-600:]


def probe(path: Path) -> VideoInfo:
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-print_format", "json", "-show_format", "-show_streams", str(path)],
        capture_output=True, text=True, check=True,
    ).stdout
    data = json.loads(out)
    video = next((s for s in data["streams"] if s.get("codec_type") == "video"), None)
    if video is None:
        raise ValueError("file contains no video stream")
    audio = next((s for s in data["streams"] if s.get("codec_type") == "audio"), None)

    fps = float(Fraction(video.get("avg_frame_rate") or video.get("r_frame_rate") or "30")) or 30.0
    duration = float(data.get("format", {}).get("duration") or video.get("duration") or 0.0)
    width, height = int(video["width"]), int(video["height"])
    rotation = _rotation(video)
    if rotation in (90, 270):  # phone footage stored sideways is displayed rotated
        width, height = height, width
    return VideoInfo(
        width=width,
        height=height,
        duration=round(duration, 3),
        fps=round(fps, 3),
        videoCodec=video.get("codec_name"),
        hasAudio=audio is not None,
        audioCodec=audio.get("codec_name") if audio else None,
        audioSampleRate=int(audio["sample_rate"]) if audio and audio.get("sample_rate") else None,
        audioChannels=int(audio["channels"]) if audio and audio.get("channels") else None,
    )


def _rotation(stream: dict) -> int:
    for side in stream.get("side_data_list", []):
        if "rotation" in side:
            return abs(int(side["rotation"])) % 360
    return abs(int(stream.get("tags", {}).get("rotate", 0))) % 360


# --- crop strategies ----------------------------------------------------------


def build_crop_filter(info: VideoInfo, output: Output, crop_strategy: str = "static",
                      track: Track | None = None, crop: CropWindow | None = None,
                      commands: Path | None = None, name: str = "track", offset: float = 0.0,
                      length: float | None = None) -> str:
    """Return the FFmpeg filter chain that turns the source frame into output.width x output.height.

    A track without a path, or one asked for without somewhere to write its commands, falls
    back to the static window rather than failing: a clip must always be renderable.

    `offset` and `length` take a piece of the path, for a piece of the clip played on its
    own (the hook). `name` keeps two moving windows in one graph apart: sendcmd talks to
    every filter of the name it is given.
    """
    if crop_strategy == "tracked" and track and track.x and commands is not None:
        return tracked_crop_filter(info, output, crop, track, commands, name, offset, length)
    if crop_strategy in {"static", "tracked"}:
        return static_crop_filter(info, output, crop)
    raise ValueError(f"unknown crop strategy: {crop_strategy}")


def cover_scale(info: VideoInfo, output: Output) -> float:
    return max(output.width / info.width, output.height / info.height)


def min_zoom(info: VideoInfo, output: Output) -> float:
    """Zoom at which the whole source fits inside the frame (letterboxed)."""
    return min(output.width / info.width, output.height / info.height) / cover_scale(info, output)


def default_crop(info: VideoInfo, output: Output) -> CropWindow:
    """Landscape: fill the frame and centre. Portrait: keep the whole frame, padded."""
    if info.height > info.width:
        return CropWindow(zoom=round(min_zoom(info, output), 4))
    return CropWindow()


@dataclass
class CropGeometry:
    scaled_w: int  # source size after scaling
    scaled_h: int
    crop_w: int  # part of the scaled source that ends up in the frame
    crop_h: int
    left: int
    top: int


def half_up(value: float) -> int:
    """Round .5 upwards, the way JavaScript's Math.round does.

    Python's round() sends .5 to the nearest even number, so the two languages disagree
    by a pixel on exact halves. The preview and the render have to land on the same one.
    """
    return math.floor(value + 0.5)


def crop_geometry(info: VideoInfo, output: Output, crop: CropWindow | None) -> CropGeometry:
    """Pixel geometry for a crop window (mirrored in frontend/src/crop.ts)."""
    crop = crop or default_crop(info, output)
    zoom = max(min_zoom(info, output), min(4.0, crop.zoom))
    scale = cover_scale(info, output) * zoom
    scaled_w = max(2, half_up(info.width * scale / 2) * 2)
    scaled_h = max(2, half_up(info.height * scale / 2) * 2)
    crop_w = min(scaled_w, output.width)
    crop_h = min(scaled_h, output.height)
    return CropGeometry(scaled_w, scaled_h, crop_w, crop_h,
                        edge_for(crop.x, scaled_w, crop_w), edge_for(crop.y, scaled_h, crop_h))


def edge_for(centre: float, scaled: int, window: int) -> int:
    """Where a window of `window` pixels starts when it is centred on `centre`, kept inside."""
    return half_up(min(max(centre * scaled - window / 2, 0), scaled - window))


# --- enlarging -------------------------------------------------------------------

# A 9:16 frame cut out of a wide recording is an enlargement before anybody zooms in: from a
# 720p recording every pixel of the source becomes 2.7 pixels of the clip, from 1080p 1.8.
# Nothing brings back detail the camera never sent, but the way the pixels are stretched
# still shows. Measured on a real 720p stream at 1 Mbit/s: Lanczos keeps edges that the
# default bicubic softens, a light clean-up of the compression noise first keeps the
# sharpening from turning that noise into grain, and a little sharpening afterwards gives
# back some of the crispness the stretching took. Together about 7% more render time.
CLEAN_FROM = 1.5  # enlarged more than this, the compression noise is worth taking out first
CLEAN = "hqdn3d=1.5:1.5:2.5:2.5"
SHARPEN_PER = 0.45  # unsharp amount for every step of enlargement above 1
SHARPEN_MAX = 0.9  # past this, edges get halos


def enlargement(info: VideoInfo, output: Output, crop: CropWindow | None) -> float:
    """How many pixels of the clip one pixel of the recording becomes."""
    g = crop_geometry(info, output, crop)
    return g.scaled_w / info.width if info.width else 1.0


def before_scaling(enlarged: float) -> str:
    return f"{CLEAN}," if enlarged > CLEAN_FROM else ""


def after_cropping(enlarged: float) -> str:
    """Sharpening in proportion to the stretch, on the picture itself and not on the bars."""
    amount = min(SHARPEN_MAX, SHARPEN_PER * (enlarged - 1))
    if amount < 0.05:
        return ""
    size = 7 if enlarged >= 2 else 5
    return f",unsharp={size}:{size}:{amount:.2f}:{size}:{size}:0"


def static_crop_filter(info: VideoInfo, output: Output, crop: CropWindow | None = None) -> str:
    g = crop_geometry(info, output, crop)
    enlarged = enlargement(info, output, crop)
    return (f"{before_scaling(enlarged)}scale={g.scaled_w}:{g.scaled_h}:flags=lanczos,"
            f"crop={g.crop_w}:{g.crop_h}:{g.left}:{g.top}{after_cropping(enlarged)},"
            f"pad={output.width}:{output.height}:(ow-iw)/2:(oh-ih)/2:color=black")


COMMAND_FPS = 50.0  # how finely the path is handed to FFmpeg, whatever rate it was stored at


def track_at(track: Track, seconds: float) -> float | None:
    """Where the frame sits at `seconds`. Mirrored in frontend/src/track.ts.

    The path is evenly spaced from the start of the clip, so the sample is found by dividing
    rather than searching, and the two nearest are mixed. Before the first and after the last
    it holds still.
    """
    if not track.x:
        return None
    place = max(0.0, seconds) * track.fps
    first = int(math.floor(place))
    if first >= len(track.x) - 1:
        return track.x[-1]
    if first + 1 in set(track.jumps):
        return track.x[first]  # the frame jumped here; sliding into it would undo the cut
    return track.x[first] + (track.x[first + 1] - track.x[first]) * (place - first)


def track_commands(info: VideoInfo, output: Output, crop: CropWindow | None, track: Track,
                   name: str = "track", offset: float = 0.0, length: float | None = None) -> str:
    """The script that walks the crop window along the path, one line per move.

    Read finer than it was stored: sendcmd sets a value and leaves it there, so a path
    handed over at its own twelve-and-a-half samples a second would step visibly on a fast
    pan. Fifty a second is below what a pixel of movement can show. A line is only written
    when the window would actually land on a different pixel, so a speaker standing still
    still costs a handful of lines rather than one per frame.
    """
    g = crop_geometry(info, output, crop)
    span = max(0.0, (len(track.x) - 1) / max(1e-6, track.fps) - offset)
    if length is not None:
        span = min(span, length)
    lines, before = [], None
    for step in range(int(span * COMMAND_FPS) + 1):
        moment = step / COMMAND_FPS
        x = track_at(track, offset + moment)
        if x is None:
            break
        edge = edge_for(x, g.scaled_w, g.crop_w)
        if edge == before:
            continue
        lines.append(f"{moment:.4f} crop@{name} x {edge};")
        before = edge
    return "\n".join(lines) + "\n"


def tracked_crop_filter(info: VideoInfo, output: Output, crop: CropWindow | None,
                        track: Track, commands: Path, name: str = "track", offset: float = 0.0,
                        length: float | None = None) -> str:
    """The same window as a static crop, told where to be as the clip plays.

    sendcmd hands the crop a new x at each moment the path calls for one. Everything about
    how that path was arrived at (dead zone, easing, cuts) lives in tracking.py; by the time
    it gets here it is a list of positions and nothing else.
    """
    g = crop_geometry(info, output, crop)
    commands.parent.mkdir(parents=True, exist_ok=True)
    commands.write_text(track_commands(info, output, crop, track, name, offset, length), encoding="utf-8")
    first = track_at(track, offset)
    start = edge_for(first, g.scaled_w, g.crop_w) if first is not None else g.left
    enlarged = enlargement(info, output, crop)
    return (f"{before_scaling(enlarged)}scale={g.scaled_w}:{g.scaled_h}:flags=lanczos,"
            f"sendcmd=f='{_ffpath(commands)}',"
            f"crop@{name}={g.crop_w}:{g.crop_h}:{start}:{g.top}{after_cropping(enlarged)},"
            f"pad={output.width}:{output.height}:(ow-iw)/2:(oh-ih)/2:color=black")


# --- rendering ----------------------------------------------------------------


def _ffpath(path: Path) -> str:
    """Escape a path for use inside a quoted filter option value: '...{here}...'.

    FFmpeg reads a filter twice, and unescapes each time. The option level wants `\\:` and
    `\\'`. The quotes around the value belong to the graph level, and inside them nothing
    can be escaped, a quote included: an apostrophe in a path (C:\\Users\\O'Brien, a folder
    called Programma's) has to step out of the quotes, as '\\'', or every clip and end screen
    on that computer fails with "Error parsing filterchain".
    """
    said = str(path).replace("\\", "/").replace(":", "\\:").replace("'", "\\'")
    return said.replace("'", "'\\''")


def build_command(
    source: Path,
    source_info: VideoInfo,
    subtitles: Path,
    outro: Path | None,
    outro_info: VideoInfo | None,
    output: Output,
    destination: Path,
    crop_strategy: str = "static",
    track: Track | None = None,
    crop: CropWindow | None = None,
    music: MusicSettings | None = None,
    watermark: Watermark | None = None,
    source_start: float | None = None,
    commands: Path | None = None,
    look: str = "",
    hook: tuple[float, float] | None = None,
    hook_subtitles: Path | None = None,
    hook_commands: Path | None = None,
) -> tuple[list[str], float]:
    """Build the ffmpeg command line. Returns (argv, total output duration).

    `source_start` set means the clip is a range of a longer recording: seek there and take
    source_info.duration seconds, instead of reading a separately cut copy. Input-side -ss
    rebases the timestamps to zero, so the subtitles still line up with the clip.

    `commands` is where the moving crop writes its script. Each shape of a clip walks its own
    window, so each gets its own file; left out, it sits next to the subtitles.

    `look` is the colour correction (look.chain), done first, on the recording's own pixels.

    `hook` is (start, end) in seconds into the clip: that piece is played first, with its own
    captions (`hook_subtitles`), and then the clip from its beginning, with a short flash to
    white between the two (models.Hook). The recording is opened a second time for it,
    seeking straight to those seconds, so the clip itself is built exactly as without one.
    """
    w, h, fps = output.width, output.height, output.fps
    cmd = ["ffmpeg", "-y", "-hide_banner", "-loglevel", "warning", "-nostats", "-progress", "pipe:1"]
    inputs = [source]
    # Per-input options, by input index. Only the clip itself is ever trimmed.
    trim = {0: ["-ss", f"{source_start:.3f}", "-t", f"{source_info.duration:.3f}"]} if source_start is not None else {}
    filters: list[str] = []
    # Speech is levelled to what social platforms expect, so clips from different services
    # sound equally loud next to each other.
    audio_norm = "loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo"
    music_path = music_file(music)
    speech = "aall" if music_path else "a"
    logo_path = watermark_file(watermark)

    if logo_path is not None:
        inputs.append(logo_path)  # a still image; overlay repeats its single frame

    hook_length = 0.0
    hook_index = -1
    if hook is not None and hook_subtitles is not None:
        hook_length = round(hook[1] - hook[0], 3)
        inputs.append(source)
        hook_index = len(inputs) - 1
        trim[hook_index] = ["-ss", f"{(source_start or 0.0) + hook[0]:.3f}", "-t", f"{hook_length:.3f}"]

    crop_chain = build_crop_filter(source_info, output, crop_strategy, track, crop,
                                   commands=commands or subtitles.with_name('track.cmd'))
    clip_label = "v0raw" if logo_path is not None else "v0"
    captions = f"ass=filename='{_ffpath(subtitles)}':fontsdir='{_ffpath(FONTS_DIR)}'"
    if hook_index < 0:
        filters.append(f"[0:v]{look}{crop_chain},fps={fps},setsar=1,format=yuv420p,{captions}[{clip_label}]")
    else:
        hook_chain = build_crop_filter(source_info, output, crop_strategy, track, crop,
                                       commands=hook_commands or subtitles.with_name('hook.cmd'),
                                       name="hook", offset=hook[0], length=hook_length)
        filters.append(
            f"[{hook_index}:v]{look}{hook_chain},fps={fps},setsar=1,format=yuv420p,"
            f"ass=filename='{_ffpath(hook_subtitles)}':fontsdir='{_ffpath(FONTS_DIR)}',"
            f"fade=t=out:st={max(0.0, hook_length - FLASH_OUT):.3f}:d={FLASH_OUT}:color=white[hookv]"
        )
        filters.append(f"[0:v]{look}{crop_chain},fps={fps},setsar=1,format=yuv420p,{captions},"
                       f"fade=t=in:st=0:d={FLASH_IN}:color=white[mainv]")
        filters.append(f"[hookv][mainv]concat=n=2:v=1:a=0[{clip_label}]")
    if logo_path is not None and watermark is not None:
        filters.append(
            f"[1:v]format=rgba,colorchannelmixer=aa={watermark.opacity:.2f},"
            f"scale={max(16, int(w * watermark.width))}:-1[wm]"
        )
        filters.append(f"[{clip_label}][wm]overlay={overlay_position(watermark)}:format=auto[v0]")
    if hook_index < 0:
        filters.append(_audio_filter(0, source_info, audio_norm, inputs, filters, "a0"))
    elif source_info.hasAudio:
        # Levelled together, after joining, so the hook and the clip come out equally loud.
        filters.append(f"[{hook_index}:a]afade=t=out:st={max(0.0, hook_length - SOUND_OUT):.3f}:d={SOUND_OUT}[hooka]")
        filters.append(f"[0:a]afade=t=in:st=0:d={SOUND_IN}[maina]")
        filters.append(f"[hooka][maina]concat=n=2:v=0:a=1,{IN_SAMPLES},{audio_norm}[a0]")
    else:
        filters.append(f"anullsrc=r=48000:cl=stereo,atrim=duration={source_info.duration + hook_length:.3f}[a0]")

    clip_length = source_info.duration + hook_length
    total = clip_length
    if outro is not None and outro_info is not None:
        inputs.append(outro)
        idx = len(inputs) - 1
        blend, end = ending(clip_length, outro_info.duration)
        total = clip_length + outro_info.duration - blend
        filters.append(
            f"[{idx}:v]scale={w}:{h}:force_original_aspect_ratio=decrease,"
            f"pad={w}:{h}:(ow-iw)/2:(oh-ih)/2:color=black,fps={fps},setsar=1,format=yuv420p,settb=AVTB[v1]"
        )
        filters.append(_audio_filter(idx, outro_info, audio_norm, inputs, filters, "a1"))
        # Both made exactly as long as the clip is, so the end screen starts melting in where
        # it is meant to, whatever the recording's own streams say about their length.
        filters.append(f"[v0]tpad=stop_mode=clone:stop_duration={blend + 1:.3f},trim=duration={clip_length:.3f},"
                       f"setpts=PTS-STARTPTS,fps={fps},settb=AVTB[v0x]")
        filters.append(f"[a0]apad,atrim=duration={clip_length:.3f},asetpts=N/SR/TB[a0x]")
        darken = f",fade=t=out:st={total - end:.3f}:d={end:.3f}" if end else ""
        quieten = f",afade=t=out:st={total - end:.3f}:d={end:.3f}" if end else ""
        filters.append(f"[v0x][v1]xfade=transition=fade:duration={blend:.3f}:"
                       f"offset={clip_length - blend:.3f}{darken}[v]")
        filters.append(f"[a0x][a1]acrossfade=d={blend:.3f}:c1=qsin:c2=qsin{quieten}[{speech}]")
    else:
        filters.append("[v0]null[v]")
        tail = min(TAIL, clip_length / 4)
        filters.append(f"[a0]afade=t=out:st={clip_length - tail:.3f}:d={tail:.3f}[{speech}]")

    if music_path is not None and music is not None:
        index = len(inputs)  # the music is the last input
        filters.append(music_filter(music, total, index))
        if music.duck:
            # The speech is needed twice: once to mix, once to tell the music when to step back.
            filters.append(f"[{speech}]asplit=2[sp_mix][sp_key]")
            filters.append("[mus][sp_key]sidechaincompress=threshold=0.045:ratio=6:attack=15:release=350[bed]")
            speech_mix = "sp_mix"
        else:
            filters.append("[mus]anull[bed]")
            speech_mix = speech
        filters.append(f"[{speech_mix}][bed]amix=inputs=2:normalize=0:duration=first,alimiter=limit=0.95[a]")

    for index, path in enumerate(inputs):
        cmd += trim.get(index, []) + ["-i", str(path)]
    if music_path is not None:
        cmd += ["-stream_loop", "-1", "-i", str(music_path)]
    cmd += ["-filter_complex", ";".join(filters), "-map", "[v]", "-map", "[a]"]
    cmd += [
        "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-profile:v", "high", "-level", "4.1",
        "-pix_fmt", "yuv420p", "-r", str(fps), "-g", str(fps * 2),
        "-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-ac", "2",
        "-movflags", "+faststart", str(destination),
    ]
    return cmd, total


# Joining the hook to the clip changes how the sound is timed, and the levelling after it
# does not notice. concat hands its timestamps on in millionths of a second. loudnorm holds
# three seconds back before it lets anything through, and stamps those three seconds itself
# by counting samples, whatever unit it was handed. So the first three seconds of sound
# were stamped into the first 0.6, with a hole of 2.4 seconds behind them. A player on a
# computer plays the samples in the order they come and nobody hears it; YouTube believes
# the timestamps and squeezes three seconds of voice into one, which is the robot at the
# start of every clip with a hook (0.14.0 to 0.15.1). Measured on FFmpeg 6.1 and on a build
# of December 2026: 117 packets of sound out of place without this, none with it, and the
# samples themselves the same to the byte. So loudnorm is handed timestamps in the unit it
# counts in. Nothing is counted afresh afterwards: a recording with a real gap in its sound
# keeps that gap, and with it the picture and the sound stay together.
IN_SAMPLES = "asettb=1/sr"

# The jump from the hook to the start of the clip. A cut alone reads as a mistake in the
# edit; a quick flash to white and back is how a short video says "and now from the top".
FLASH_OUT = 0.18  # seconds the hook takes to go white
FLASH_IN = 0.22  # and the clip to come out of it
SOUND_OUT = 0.12  # the voice is faded, not cut, so the jump does not click
SOUND_IN = 0.04


# The end of the clip. A cut straight from the speaker to the end screen, with the voice
# stopping in the middle of the room's echo, was the one hard moment left in a clip; and the
# end screen just stopped, on a still background, with the music falling away in the last
# half second. So the clip melts into the end screen, the voice dies away with it, and the
# whole picture goes to black at the end together with the sound.
DISSOLVE = 0.4  # seconds the speaker and the end screen are seen through each other
END_FADE = 1.0  # seconds the end screen takes to go to black
TAIL = 0.12  # without an end screen the voice is still faded, so it does not stop with a click
MUSIC_CURVE = "qua"  # the music's fade-out: as loud a step down every moment, not a cliff at the end


def ending(clip_length: float, outro_length: float) -> tuple[float, float]:
    """How long the dissolve into the end screen and the fade to black at its end last.

    Both shrink on an end screen too short to hold them, so neither eats the other: the
    end screen is seen whole at least for a moment between the two.
    """
    blend = max(0.04, min(DISSOLVE, clip_length / 2, outro_length / 3))  # a frame at least
    end = max(0.0, min(END_FADE, (outro_length - blend) / 2))
    return round(blend, 3), (round(end, 3) if end >= 0.1 else 0.0)


def watermark_file(watermark: Watermark | None) -> Path | None:
    """The logo to put in the corner, when one is chosen and still on disk."""
    if watermark is None or not watermark.file:
        return None
    path = OWN_TEMPLATES / "logos" / watermark.file
    return path if path.is_file() else None


def overlay_position(watermark: Watermark) -> str:
    """Where the logo sits, expressed the way the overlay filter wants it."""
    m = watermark.margin
    return {
        "topLeft": f"{m}:{m}",
        "topRight": f"main_w-overlay_w-{m}:{m}",
        "bottomLeft": f"{m}:main_h-overlay_h-{m}",
        "bottomRight": f"main_w-overlay_w-{m}:main_h-overlay_h-{m}",
    }[watermark.corner]


def music_file(music: MusicSettings | None) -> Path | None:
    """The music file to mix in, when one is chosen and still on disk: the church's own or the library's."""
    from . import music as tracks

    if music is None or not music.file:
        return None
    return tracks.path_for(music.file)


def music_filter(music: MusicSettings, total: float, index: int) -> str:
    """Cut the (looping) music to length, fade it in and out, and set its level.

    The fade-out falls along a curve (MUSIC_CURVE). Straight down in loudness sounds right;
    straight down in level, what a plain fade does, keeps the music nearly as loud until the
    last moment and then drops it all at once.
    """
    fade_out = min(music.fadeOut, max(0.5, total / 3))
    start_out = max(0.0, total - fade_out)
    return (f"[{index}:a]atrim=0:{total:.3f},asetpts=N/SR/TB,volume={music.volume:.3f},"
            f"afade=t=in:st=0:d=1.2,afade=t=out:st={start_out:.3f}:d={fade_out:.3f}:curve={MUSIC_CURVE},"
            f"aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo[mus]")


def _audio_filter(idx: int, info: VideoInfo, norm: str, inputs: list, filters: list, label: str) -> str:
    if info.hasAudio:
        return f"[{idx}:a]{norm}[{label}]"
    # Silent clip: synthesise silence of the same length so concat has an audio stream.
    return f"anullsrc=r=48000:cl=stereo,atrim=duration={info.duration:.3f}[{label}]"


def render_video(
    source: Path,
    source_info: VideoInfo,
    subtitles: Path,
    output: Output,
    destination: Path,
    outro: Path | None = None,
    crop_strategy: str = "static",
    track: Track | None = None,
    crop: CropWindow | None = None,
    music: MusicSettings | None = None,
    watermark: Watermark | None = None,
    source_start: float | None = None,
    on_progress: ProgressCallback | None = None,
    should_stop: Callable[[], None] | None = None,
    commands: Path | None = None,
    look: str = "",
    hook: tuple[float, float] | None = None,
    hook_subtitles: Path | None = None,
    hook_commands: Path | None = None,
) -> Path:
    outro_info = probe(outro) if outro is not None and outro.is_file() else None
    if outro_info is None:
        outro = None
    cmd, total = build_command(
        source, source_info, subtitles, outro, outro_info, output, destination, crop_strategy, track, crop, music,
        watermark, source_start, commands, look, hook, hook_subtitles, hook_commands
    )
    tmp = destination.with_suffix(".part.mp4")
    cmd[-1] = str(tmp)

    try:
        proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
                                encoding="utf-8", errors="replace")
    except FileNotFoundError as exc:
        raise RuntimeError("FFmpeg is niet gevonden. Sluit de app en start opnieuw met start.bat of start.command.") from exc
    assert proc.stdout is not None
    # Read while it runs: FFmpeg stops dead once nobody takes what it says off its hands,
    # and at this level it can say a good deal.
    said = Complaints(proc.stderr)
    for line in proc.stdout:
        if should_stop:
            try:
                should_stop()
            except BaseException:
                proc.terminate()
                proc.wait(timeout=10)
                tmp.unlink(missing_ok=True)
                raise
        key, _, value = line.strip().partition("=")
        if key in ("out_time_us", "out_time_ms") and value.lstrip("-").isdigit() and on_progress:
            done = int(value) / 1_000_000
            on_progress(min(0.99, done / total) if total else 0.0, f"Video wordt gemaakt · {done:.0f} van {total:.0f} seconden")
    code = proc.wait()
    stderr = said.text()
    if code != 0:
        tmp.unlink(missing_ok=True)
        raise RuntimeError(ffmpeg_message(stderr))
    for line in warnings_worth_keeping(stderr):
        print(f"[ffmpeg] {line}")
    put_in_place(tmp, destination)
    return destination


class Complaints:
    """What FFmpeg says on stderr, taken in as it comes and kept within bounds."""

    KEEP = 400  # lines; a render that goes wrong says the same thing a thousand times

    def __init__(self, pipe) -> None:
        self.lines: list[str] = []
        self.thread = threading.Thread(target=self.read, args=(pipe,), daemon=True) if pipe else None
        if self.thread:
            self.thread.start()

    def read(self, pipe) -> None:
        for line in pipe:
            self.lines.append(line.rstrip())
            if len(self.lines) > self.KEEP * 2:
                del self.lines[:self.KEEP]

    def text(self) -> str:
        if self.thread:
            self.thread.join(timeout=10)
        return "\n".join(self.lines[-self.KEEP:])


# Said on every render and meaning nothing: libass tries each file in the fonts folder as a
# font, and the licences that have to sit beside the fonts are not fonts.
NOT_NEWS = ("Error opening memory font",)


def warnings_worth_keeping(stderr: str, most: int = 12) -> list[str]:
    """FFmpeg's warnings after a render that worked, each once, with how often it came.

    The render was asked for errors only, and so the one thing that would have told of the
    hook's broken sound, thirty times a clip, went unread for three versions. They go into
    the log now, where a report picks them up. The same line with other numbers in it is the
    same line.
    """
    seen: dict[str, list] = {}
    for line in stderr.splitlines():
        line = line.strip()
        if not line or any(known in line for known in NOT_NEWS):
            continue
        kind = re.sub(r"0x[0-9a-f]+|\d+", "#", line)
        seen.setdefault(kind, [line, 0])[1] += 1
    return [f"{line} ({count}×)" if count > 1 else line for line, count in list(seen.values())[:most]]


def sound_drift(path: Path) -> float:
    """How far, in seconds, the timestamps of the sound stray from the sound that is there.

    Every packet of sound holds the same number of samples, so where the tenth one belongs
    is no secret. A file whose timestamps say otherwise plays fine on a computer and wrong
    wherever the timestamps are believed (see IN_SAMPLES). Nothing to compare is no drift.
    """
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "a:0", "-show_entries",
         "stream=sample_rate:packet=pts,duration", "-of", "json", str(path)],
        capture_output=True, text=True, check=True).stdout
    data = json.loads(out)
    rate = int((data.get("streams") or [{}])[0].get("sample_rate") or 0)
    packets = [p for p in data.get("packets", []) if "pts" in p and "duration" in p]
    if not rate or len(packets) < 3:
        return 0.0
    lengths = sorted(int(p["duration"]) for p in packets)
    usual = lengths[len(lengths) // 2]
    first = int(packets[0]["pts"])
    return max(abs(int(p["pts"]) - (first + n * usual)) for n, p in enumerate(packets)) / rate


def put_in_place(made: Path, destination: Path) -> None:
    """Swap the finished video in for the one before it.

    Windows refuses while anything still has the old file open, and the window that shows a
    finished clip plays it straight from disk. A player lets go within a moment, so this
    waits a little rather than throw away a render that took a minute.
    """
    for attempt in range(REPLACE_TRIES):
        try:
            os.replace(made, destination)
            return
        except PermissionError:
            if attempt == REPLACE_TRIES - 1:
                made.unlink(missing_ok=True)
                raise RuntimeError("De vorige versie van deze video is nog geopend in een ander "
                                   "programma. Sluit dat en maak de video opnieuw.") from None
            time.sleep(REPLACE_WAIT * (attempt + 1))
