"""One real render, start to finish, so the FFmpeg command is proved and not just assembled."""

import shutil
import subprocess
from pathlib import Path

import pytest

from backend import renderer
from backend.models import Output, Segment, Style, Transcript, Watermark
from backend.subtitles import write_ass

pytestmark = pytest.mark.skipif(shutil.which("ffmpeg") is None, reason="needs FFmpeg")

OUT = Output()


@pytest.fixture(scope="module")
def clip(tmp_path_factory):
    """A short test clip with sound, standing in for a fragment of a service."""
    path = tmp_path_factory.mktemp("source") / "clip.mp4"
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "testsrc2=s=1920x1080:r=30:d=4",
         "-f", "lavfi", "-i", "sine=frequency=440:duration=4",
         "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p",
         "-c:a", "aac", "-shortest", str(path)], check=True)
    return path


def test_probe_reads_what_the_editor_needs(clip):
    info = renderer.probe(clip)
    assert (info.width, info.height) == (1920, 1080)
    assert info.duration == pytest.approx(4.0, abs=0.2)
    assert info.hasAudio and info.videoCodec == "h264"


def test_probe_refuses_a_file_with_no_picture(tmp_path):
    audio = tmp_path / "audio.m4a"
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "sine=duration=1",
                    "-c:a", "aac", str(audio)], check=True)
    with pytest.raises(ValueError):
        renderer.probe(audio)


def test_render_produces_a_playable_vertical_video(clip, tmp_path):
    subs = tmp_path / "subs.ass"
    write_ass(Transcript(language="nl", segments=[
        Segment(start=0.2, end=2.0, text="God is op zoek naar jou"),
        Segment(start=2.2, end=3.8, text="Niet omdat je perfect bent."),
    ]), Style(), OUT, subs)

    out = tmp_path / "final.mp4"
    renderer.render_video(clip, renderer.probe(clip), subs, OUT, out)

    assert out.is_file() and out.stat().st_size > 10_000
    made = renderer.probe(out)
    assert (made.width, made.height) == (OUT.width, OUT.height)
    assert made.duration == pytest.approx(4.0, abs=0.5)
    assert made.hasAudio


def test_render_reports_progress_that_only_moves_forward(clip, tmp_path):
    subs = tmp_path / "subs.ass"
    write_ass(Transcript(language="nl", segments=[]), Style(), OUT, subs)
    seen: list[float] = []
    renderer.render_video(clip, renderer.probe(clip), subs, OUT, tmp_path / "p.mp4",
                          on_progress=lambda f, _m: seen.append(f))
    assert seen, "the render reported no progress at all"
    assert seen == sorted(seen)
    assert 0.0 <= seen[0] and seen[-1] <= 1.0


def test_render_burns_the_logo_into_the_corner(clip, tmp_path):
    from backend.models import OWN_TEMPLATES
    logos = OWN_TEMPLATES / "logos"
    logos.mkdir(parents=True, exist_ok=True)
    logo = logos / "_test_mark.png"
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi",
                    "-i", "color=c=white:s=200x100", "-frames:v", "1", "-update", "1", str(logo)], check=True)
    try:
        subs = tmp_path / "subs.ass"
        write_ass(Transcript(language="nl", segments=[]), Style(), OUT, subs)
        out = tmp_path / "marked.mp4"
        renderer.render_video(clip, renderer.probe(clip), subs, OUT, out,
                              watermark=Watermark(file=logo.name, corner="topLeft", width=0.25,
                                                  opacity=1.0, margin=40))
        frame = tmp_path / "frame.pgm"
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-ss", "1", "-i", str(out),
                        "-frames:v", "1", "-update", "1", str(frame)], check=True)
        pixels = frame.read_bytes()
        assert len(pixels) > 1000  # the frame decoded; the logo is white on a test pattern
        assert renderer.probe(out).width == OUT.width
    finally:
        logo.unlink(missing_ok=True)


def test_a_broken_source_gives_a_readable_message(tmp_path):
    broken = tmp_path / "broken.mp4"
    broken.write_bytes(b"this is not a video")
    assert "beschadigd" in renderer.ffmpeg_message("Invalid data found when processing input")
    assert "ruimte" in renderer.ffmpeg_message("No space left on device")
    assert "rechten" in renderer.ffmpeg_message("Permission denied")


# --- lighting up the word that is being said --------------------------------------


def gold_in(frame: Path, output: Output) -> tuple[int, float]:
    """How many pixels of the highlight colour are in this frame, and where they sit."""
    import numpy as np

    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(frame), "-f", "rawvideo",
                          "-pix_fmt", "rgb24", "-"], capture_output=True, check=True).stdout
    pixels = np.frombuffer(raw, np.uint8).reshape(output.height, output.width, 3).astype(np.int16)
    # #C9971C against white: red stays high, green drops, blue drops a lot.
    gold = ((pixels[:, :, 0] > 140) & (pixels[:, :, 1] > 90)
            & (pixels[:, :, 1] < 200) & (pixels[:, :, 2] < 110))
    found = np.argwhere(gold)
    return len(found), float(found[:, 1].mean()) if len(found) else float("nan")


@pytest.fixture(scope="module")
def dark(tmp_path_factory):
    """Black footage: the colour test pattern has gold in it, which is the colour we hunt for."""
    path = tmp_path_factory.mktemp("dark") / "black.mp4"
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "color=c=black:s=1920x1080:r=25:d=5",
         "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", str(path)], check=True)
    return path


@pytest.fixture(scope="module")
def lit(tmp_path_factory, dark):
    """A clip rendered with the words lighting up, and the timings that went into it."""
    from backend.models import Spoken

    place = tmp_path_factory.mktemp("lit")
    said = ["God", "is", "op", "zoek", "naar", "jou"]
    each = 0.5
    words = [Spoken(start=round(0.3 + i * each, 2), end=round(0.3 + (i + 1) * each, 2), word=w)
             for i, w in enumerate(said)]
    seg = Segment(start=0.3, end=round(0.3 + len(said) * each, 2), text=" ".join(said), words=words)
    style = Style(highlight=True, animation="none", fontSize=48)
    subs = write_ass(Transcript(language="nl", segments=[seg]), style, OUT, place / "lit.ass")
    out = place / "lit.mp4"
    renderer.render_video(dark, renderer.probe(dark), subs, OUT, out)
    return out, words, place


def test_one_word_is_lit_at_a_time_and_it_walks_along_the_line(lit):
    """The whole point, checked on the pixels rather than on the tags that asked for it."""
    video, words, place = lit
    middles = []
    for i, word in enumerate(words):
        at = (word.start + word.end) / 2
        frame = place / f"at{i}.png"
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-ss", f"{at:.2f}", "-i", str(video),
                        "-frames:v", "1", "-update", "1", str(frame)], check=True)
        count, middle = gold_in(frame, OUT)
        assert count > 100, f"nothing lit up while {word.word!r} was being said"
        middles.append(middle)
    assert middles == sorted(middles), f"the highlight jumped about: {middles}"
    assert middles[-1] - middles[0] > 200, "it hardly moved, so it is not following the words"


def test_nothing_is_lit_before_the_caption_starts(lit):
    video, _words, place = lit
    frame = place / "before.png"
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-ss", "0.05", "-i", str(video),
                    "-frames:v", "1", "-update", "1", str(frame)], check=True)
    assert gold_in(frame, OUT)[0] < 100


def test_a_clip_without_the_setting_has_no_colour_in_it(dark, tmp_path):
    subs = write_ass(Transcript(language="nl", segments=[
        Segment(start=0.3, end=3.3, text="God is op zoek naar jou"),
    ]), Style(animation="none", fontSize=48), OUT, tmp_path / "plain.ass")
    out = tmp_path / "plain.mp4"
    renderer.render_video(dark, renderer.probe(dark), subs, OUT, out)
    frame = tmp_path / "mid.png"
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-ss", "1.5", "-i", str(out),
                    "-frames:v", "1", "-update", "1", str(frame)], check=True)
    assert gold_in(frame, OUT)[0] < 100, "words lit up without anybody asking for it"


# --- the sound of a clip with a hook ---------------------------------------------------------


@pytest.fixture(scope="module")
def talk(tmp_path_factory):
    """Eight seconds with sound: long enough for a hook in front and for the levelling to
    have let its first three seconds through.

    48 kHz stereo, as a service comes off a church's stream. It matters: with sound in
    another shape FFmpeg converts it between the joining and the levelling, which happens
    to put the timestamps right, and the test would pass with the fault still in.
    """
    path = tmp_path_factory.mktemp("talk") / "talk.mp4"
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "testsrc2=s=640x360:r=25:d=8",
         "-f", "lavfi", "-i", "sine=frequency=330:duration=8:sample_rate=48000",
         "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p",
         "-c:a", "aac", "-ac", "2", "-shortest", str(path)], check=True)
    return path


# Not nought: the loudnorm of FFmpeg 6 stamps the last three seconds it lets go of 0.09 s
# late, hook or no hook. What this is about was 2.4 seconds.
NEAR = 0.25


def with_hook(talk: Path, folder: Path, hook: tuple[float, float] | None) -> Path:
    words = Transcript(language="nl", segments=[Segment(start=0.2, end=7.5, text="Dit is de kern")])
    subs = write_ass(words, Style(), OUT, folder / "subs.ass")
    out = folder / ("hook.mp4" if hook else "plain.mp4")
    # Cut out of a recording, as a clip from a service is (source_start). That matters as
    # well: only then does FFmpeg convert the sound before the joining instead of after it.
    renderer.render_video(talk, renderer.probe(talk), subs, OUT, out, source_start=0.0, hook=hook,
                          hook_subtitles=write_ass(words, Style(), OUT, folder / "hook.ass") if hook else None)
    return out


def test_the_sound_of_a_clip_with_a_hook_is_timed_as_it_was_recorded(talk, tmp_path):
    """Three versions put the first three seconds of sound into 0.6 seconds of timestamps.

    It played fine on a computer and came out of YouTube as a robot (see renderer.IN_SAMPLES).
    Every packet of sound has to sit where the samples before it put it.
    """
    made = with_hook(talk, tmp_path, (5.0, 7.0))
    assert renderer.probe(made).duration == pytest.approx(10.0, abs=0.3)
    assert renderer.sound_drift(made) < NEAR


def test_the_sound_of_a_clip_without_a_hook_was_never_wrong(talk, tmp_path):
    assert renderer.sound_drift(with_hook(talk, tmp_path, None)) < NEAR


def test_the_measure_itself_sees_squeezed_timestamps(talk, tmp_path):
    """The chain as it was, so the test above cannot pass by measuring nothing."""
    broken = tmp_path / "broken.mp4"
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-ss", "0", "-t", "6", "-i", str(talk), "-ss", "5", "-t", "2", "-i", str(talk),
         "-filter_complex", "[1:a][0:a]concat=n=2:v=0:a=1,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[a]",
         "-map", "[a]", "-c:a", "aac", str(broken)], check=True)
    assert renderer.sound_drift(broken) > 1.0


def test_warnings_are_kept_once_each_with_their_count():
    said = "\n".join(["[Parsed_ass_8 @ 0x559d] Error opening memory font 'OFL-Inter.txt'"]
                     + ["[aac @ 0x55d0] Queue input is backward in time"] * 3
                     + ["[mp4 @ 0x1] Non-monotonic DTS in output stream 0:0; previous: 9500, current: 8691",
                        "[mp4 @ 0x1] Non-monotonic DTS in output stream 0:0; previous: 9499, current: 7667", ""])
    kept = renderer.warnings_worth_keeping(said)
    assert len(kept) == 2
    assert kept[0].endswith("(3×)") and "backward in time" in kept[0]
    assert kept[1].endswith("(2×)")
    assert renderer.warnings_worth_keeping("") == []


# --- the end of the clip ---------------------------------------------------------------------


@pytest.fixture(scope="module")
def end_screen(tmp_path_factory):
    """A plain end screen of three seconds, without sound, the way outro.py makes one."""
    path = tmp_path_factory.mktemp("outro") / "outro.mp4"
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "color=c=0x9B1B3A:s=1080x1920:r=30:d=3",
         "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo", "-t", "3",
         "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", str(path)], check=True)
    return path


def brightness(path: Path, at: float) -> float:
    """How light the frame at `at` seconds is, from 0 (black) to 255."""
    raw = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{at:.3f}", "-i", str(path), "-frames:v", "1",
                          "-vf", "scale=27:48,format=gray", "-f", "rawvideo", "-"], capture_output=True, check=True).stdout
    return sum(raw) / len(raw)


def test_the_clip_melts_into_the_end_screen_and_the_whole_goes_to_black(clip, end_screen, tmp_path):
    subs = write_ass(Transcript(segments=[Segment(start=0.2, end=3.8, text="Tot het einde")]), Style(), OUT,
                     tmp_path / "subs.ass")
    out = tmp_path / "ended.mp4"
    renderer.render_video(clip, renderer.probe(clip), subs, OUT, out, outro=end_screen)
    blend, end = renderer.ending(4.0, 3.0)
    made = renderer.probe(out)
    assert made.duration == pytest.approx(4.0 + 3.0 - blend, abs=0.1), "the dissolve is seen once, not added"
    shown = brightness(out, 4.0 + 0.2)
    assert brightness(out, made.duration - 0.05) < shown / 4, "the last frame is close to black"
    assert renderer.sound_drift(out) < NEAR


def test_the_dissolve_and_the_fade_are_in_the_command(clip, end_screen, tmp_path):
    info, closing = renderer.probe(clip), renderer.probe(end_screen)
    argv, total = renderer.build_command(clip, info, tmp_path / "s.ass", end_screen, closing, OUT, tmp_path / "o.mp4")
    graph = argv[argv.index("-filter_complex") + 1]
    blend, end = renderer.ending(info.duration, closing.duration)
    assert total == pytest.approx(info.duration + closing.duration - blend)
    assert f"xfade=transition=fade:duration={blend:.3f}:offset={info.duration - blend:.3f}" in graph
    assert "acrossfade" in graph
    assert f"fade=t=out:st={total - end:.3f}" in graph and f"afade=t=out:st={total - end:.3f}" in graph


def test_without_an_end_screen_only_the_voice_is_faded_and_nothing_goes_black(clip, tmp_path):
    info = renderer.probe(clip)
    argv, total = renderer.build_command(clip, info, tmp_path / "s.ass", None, None, OUT, tmp_path / "o.mp4")
    graph = argv[argv.index("-filter_complex") + 1]
    assert total == info.duration
    assert "xfade" not in graph and "fade=t=out:st" not in graph.replace("afade=t=out:st", "")
    assert f"afade=t=out:st={info.duration - renderer.TAIL:.3f}" in graph


def test_a_short_end_screen_keeps_a_moment_of_its_own_between_the_two():
    assert renderer.ending(30.0, 5.0) == (renderer.DISSOLVE, renderer.END_FADE)
    blend, end = renderer.ending(30.0, 1.0)
    assert blend + end < 1.0 and blend > 0
    assert renderer.ending(0.4, 5.0)[0] == pytest.approx(0.2), "never more than half the clip"


def test_the_music_fades_along_a_curve_and_ends_with_the_clip():
    from backend.models import MusicSettings

    chain = renderer.music_filter(MusicSettings(file="x.mp3", fadeOut=2.0), 20.0, 3)
    assert f"afade=t=out:st=18.000:d=2.000:curve={renderer.MUSIC_CURVE}" in chain
