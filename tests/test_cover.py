"""The cover: one still to put in front of a clip.

A volunteer asked for it: picking a frame of the video on the platform itself "zorgt vaak voor
een vage thumbnail". So the app looks through the clip, measures how sharp each moment is
where the speaker's face is, and offers the best of them, cut from the recording through the
clip's own frame.

The measuring is tested on numbers, and the whole of it on a few seconds of real video in
which one stretch is blurred on purpose.
"""

import json
import subprocess
import time

import numpy as np
import pytest
from fastapi.testclient import TestClient

from backend import cover, formats, main, models, renderer, vision
from backend.cover import Moment
from backend.models import CropWindow, Hook, Output, Track, VideoInfo, Watermark

needs_ffmpeg = pytest.mark.skipif(subprocess.run(["which", "ffmpeg"], capture_output=True).returncode != 0,
                                  reason="ffmpeg is not installed")

WIDE = VideoInfo(width=1280, height=720, duration=30.0, fps=25, videoCodec="h264", hasAudio=True,
                 audioCodec="aac", audioSampleRate=48000, audioChannels=2)


# --- how sharp ----------------------------------------------------------------------------


def checks(size: int = 64) -> np.ndarray:
    """A checkerboard: as much detail as a patch can hold."""
    y, x = np.mgrid[0:size, 0:size]
    return (((x // 4 + y // 4) % 2) * 255).astype(np.float32)


def smeared(grey: np.ndarray, over: int = 9) -> np.ndarray:
    """The same patch as a camera sees it when it moves sideways during the exposure."""
    kernel = np.ones(over, np.float32) / over
    return np.apply_along_axis(lambda row: np.convolve(row, kernel, mode="same"), 1, grey)


def test_a_smeared_picture_holds_less_detail_than_a_still_one():
    assert cover.sharpness(smeared(checks())) < cover.sharpness(checks()) / 4


def test_a_flat_patch_holds_none():
    assert cover.sharpness(np.full((40, 40), 128.0, np.float32)) == 0.0


def test_a_patch_too_small_to_measure_is_nought_rather_than_an_error():
    assert cover.sharpness(np.zeros((2, 40), np.float32)) == 0.0
    assert cover.sharpness(np.zeros((0, 0), np.float32)) == 0.0


def a_frame(sharp_at: tuple[int, int] | None = None) -> np.ndarray:
    """The 640 square the models get, grey, with a patch of detail somewhere in it."""
    frame = np.full((vision.SIDE, vision.SIDE, 3), 120, np.uint8)
    if sharp_at:
        x, y = sharp_at
        frame[y:y + 64, x:x + 64] = checks()[:, :, None].astype(np.uint8)
    return frame


def test_the_face_in_the_window_is_what_gets_measured():
    """Detail elsewhere in the picture says nothing about the speaker."""
    fit = vision.fit_for(1280, 720)  # half size, 140 pixels of black above and below
    face = vision.Box(x=640, y=360, w=120, h=120, score=0.9)
    view = (400.0, 0.0, 880.0, 720.0)
    on_the_face = a_frame((288, 288))     # where the face is, in the square
    beside_it = a_frame((40, 288))        # far left, outside the face
    sharp, sure = cover.measure(on_the_face, fit, [face], view)
    dull, _ = cover.measure(beside_it, fit, [face], view)
    assert sure == 0.9
    assert sharp > 100 and dull < 0.001


def test_a_face_outside_the_window_does_not_count():
    """Somebody in the front row is not who the clip is framed on."""
    fit = vision.fit_for(1280, 720)
    front_row = vision.Box(x=100, y=600, w=80, h=80, score=0.95)
    _sharp, sure = cover.measure(a_frame(), fit, [front_row], (400.0, 0.0, 880.0, 720.0))
    assert sure == 0.0


def test_of_two_faces_in_the_window_the_larger_is_the_speaker():
    fit = vision.fit_for(1280, 720)
    speaker = vision.Box(x=640, y=360, w=120, h=120, score=0.7)
    behind = vision.Box(x=500, y=200, w=30, h=30, score=0.99)
    _sharp, sure = cover.measure(a_frame(), fit, [behind, speaker], (400.0, 0.0, 880.0, 720.0))
    assert sure == 0.7


# --- which moments are offered ------------------------------------------------------------------


def moments(*said: tuple[float, float, float]) -> list[Moment]:
    return [Moment(at=at, sharp=sharp, face=face) for at, sharp, face in said]


def test_the_sharpest_moment_with_a_face_comes_first():
    best = cover.rank(moments((5.0, 50.0, 0.9), (10.0, 90.0, 0.9), (15.0, 60.0, 0.9)), 30.0)
    assert [m.at for m in best] == [10.0, 15.0, 5.0]
    assert best[0].score > best[1].score > best[2].score


def test_a_frame_without_a_face_loses_to_a_duller_one_with():
    best = cover.rank(moments((5.0, 100.0, 0.0), (10.0, 50.0, 0.9)), 30.0)
    assert best[0].at == 10.0


def test_a_soft_moment_is_not_offered_to_make_up_the_number():
    """Five is the most, not the aim."""
    best = cover.rank(moments((5.0, 100.0, 0.9), (10.0, 90.0, 0.9), (15.0, 8.0, 0.9), (20.0, 100.0, 0.0)), 30.0)
    assert [m.at for m in best] == [5.0, 10.0]


def test_the_best_moment_is_offered_however_poor_it_is():
    assert len(cover.rank(moments((5.0, 0.001, 0.0)), 30.0)) == 1


def test_a_clip_without_any_face_still_gets_its_sharpest_frames():
    best = cover.rank(moments((5.0, 40.0, 0.0), (10.0, 80.0, 0.0), (15.0, 50.0, 0.0)), 30.0)
    assert [m.at for m in best] == [10.0, 15.0, 5.0]


def test_five_proposals_are_not_five_times_the_same_second():
    close = moments(*[(10.0 + n * 0.5, 100.0 - n, 0.9) for n in range(8)], (20.0, 50.0, 0.9))
    best = cover.rank(close, 30.0)
    gaps = [abs(a.at - b.at) for i, a in enumerate(best) for b in best[i + 1:]]
    assert min(gaps) >= cover.APART
    assert 20.0 in [m.at for m in best]


def test_a_long_clip_is_spread_wider():
    every_second = moments(*[(float(n), 100.0 - n * 0.1, 0.9) for n in range(120)])
    best = cover.rank(every_second, 120.0)
    gaps = [abs(a.at - b.at) for i, a in enumerate(best) for b in best[i + 1:]]
    assert min(gaps) >= 120.0 * cover.APART_SHARE


def test_never_more_than_were_asked_for():
    plenty = moments(*[(float(n * 3), 50.0, 0.9) for n in range(20)])
    assert len(cover.rank(plenty, 60.0)) == cover.OFFERED
    assert len(cover.rank(plenty, 60.0, count=3)) == 3


def test_a_moment_on_a_change_of_camera_is_passed_over():
    """Two cameras blend into each other there, and the frame is neither."""
    best = cover.rank(moments((10.0, 100.0, 0.9), (20.0, 70.0, 0.9)), 30.0, cuts=[10.2])
    assert best[0].at == 20.0


def test_the_very_first_and_last_moments_are_passed_over():
    best = cover.rank(moments((0.0, 100.0, 0.9), (29.8, 100.0, 0.9), (12.0, 70.0, 0.9)), 30.0)
    assert best[0].at == 12.0


def test_nothing_seen_nothing_offered():
    assert cover.rank([], 30.0) == []


# --- the frame at a moment --------------------------------------------------------------------


def a_project(tmp_path, monkeypatch, **changes) -> models.Project:
    monkeypatch.setattr(models, "PROJECTS_DIR", tmp_path / "projects")
    project = models.new_project()
    project.sourceInfo = WIDE
    project.crop = CropWindow(x=0.5, y=0.5, zoom=1.0)
    for name, value in changes.items():
        setattr(project, name, value)
    models.save_project(project)
    return project


def test_a_fixed_frame_is_the_same_at_every_moment(tmp_path, monkeypatch):
    project = a_project(tmp_path, monkeypatch, crop=CropWindow(x=0.3, y=0.5, zoom=1.2))
    assert cover.window_at(project, 0.0) == cover.window_at(project, 20.0) == project.crop


def test_a_frame_that_follows_is_where_the_path_has_it(tmp_path, monkeypatch):
    path = Track(fps=1.0, x=[0.2, 0.4, 0.6, 0.8])
    project = a_project(tmp_path, monkeypatch, cropStrategy="tracked", track=path,
                        crop=CropWindow(x=0.5, y=0.45, zoom=1.3))
    window = cover.window_at(project, 1.5)
    assert window.x == pytest.approx(0.5)
    assert (window.y, window.zoom) == (0.45, 1.3), "the height and the zoom are the clip's own"


def test_the_window_shows_a_ninth_sixteenth_strip_of_a_wide_recording():
    left, top, right, bottom = cover.in_view(WIDE, Output(), CropWindow())
    assert (top, bottom) == pytest.approx((0.0, 720.0), abs=1.0)
    assert right - left == pytest.approx(720 * 9 / 16, abs=2.0)
    assert (left + right) / 2 == pytest.approx(640, abs=2.0)


# --- what a still is made from ------------------------------------------------------------------


def test_a_cover_is_out_of_date_when_the_frame_moves(tmp_path, monkeypatch):
    project = a_project(tmp_path, monkeypatch)
    before = cover.recipe(project)
    project.crop = CropWindow(x=0.4, y=0.5, zoom=1.0)
    assert cover.recipe(project) != before


def test_a_cover_is_out_of_date_when_the_logo_changes(tmp_path, monkeypatch):
    project = a_project(tmp_path, monkeypatch)
    before = cover.recipe(project)
    project.watermark = Watermark(file="logo.png", corner="topLeft")
    assert cover.recipe(project) != before


def test_a_fixed_word_or_another_hook_leaves_the_cover_alone(tmp_path, monkeypatch):
    """Neither is in the picture."""
    project = a_project(tmp_path, monkeypatch)
    before = cover.recipe(project)
    project.hook = Hook(start=10.0, end=14.0, text="Genade is een geschenk")
    project.style.fontSize = project.style.fontSize + 4
    project.title = "Een andere titel"
    assert cover.recipe(project) == before


def test_the_call_for_a_still_seeks_first_and_takes_one_frame(tmp_path):
    cmd = cover.still_command(tmp_path / "dienst.mp4", 1234.5, WIDE, Output(), CropWindow(), "", None,
                              tmp_path / "cover.jpg")
    assert cmd.index("-ss") < cmd.index("-i"), "seeking before the input is what makes it quick in a long recording"
    assert cmd[cmd.index("-ss") + 1] == "1234.500"
    assert cmd[cmd.index("-frames:v") + 1] == "1"
    graph = cmd[cmd.index("-filter_complex") + 1]
    assert renderer.static_crop_filter(WIDE, Output(), CropWindow()) in graph
    assert "ass=" not in graph, "no captions over a cover"


def test_the_colour_of_the_clip_goes_first_like_in_the_render(tmp_path):
    cmd = cover.still_command(tmp_path / "d.mp4", 0.0, WIDE, Output(), CropWindow(), "eq=saturation=1.1,", None,
                              tmp_path / "c.jpg")
    assert "[0:v]eq=saturation=1.1," in cmd[cmd.index("-filter_complex") + 1]


def test_the_logo_sits_where_it_sits_in_the_clip(tmp_path, monkeypatch):
    logo = tmp_path / "logo.png"
    logo.write_bytes(b"png")
    monkeypatch.setattr(renderer, "watermark_file", lambda mark: logo if mark and mark.file else None)
    mark = Watermark(file="logo.png", corner="bottomRight", width=0.2, opacity=0.5, margin=40)
    cmd = cover.still_command(tmp_path / "d.mp4", 0.0, WIDE, Output(), CropWindow(), "", mark, tmp_path / "c.jpg")
    graph = cmd[cmd.index("-filter_complex") + 1]
    assert str(logo) in cmd
    assert f"overlay={renderer.overlay_position(mark)}" in graph
    assert "scale=216:-1" in graph and "aa=0.50" in graph


def test_a_look_at_a_moment_is_small_and_goes_nowhere_on_disk(tmp_path):
    cmd = cover.still_command(tmp_path / "d.mp4", 3.0, WIDE, Output(), CropWindow(), "", None, None,
                              width=cover.SMALL)
    assert cmd[-1] == "pipe:1"
    assert f"scale={cover.SMALL}:-2" in cmd[cmd.index("-filter_complex") + 1]


def test_each_shape_has_a_file_of_its_own():
    names = {cover.file_for(shape) for shape in formats.SHAPES.values()}
    assert names == {"cover.jpg", "cover-4x5.jpg", "cover-1x1.jpg"}


# --- on real video ----------------------------------------------------------------------------


@needs_ffmpeg
def test_frames_are_counted_not_timed(tmp_path):
    """Frame n of a clip that shows its own frame number is frame n, and every twelfth is every
    twelfth. Asking for "two a second" rounds to the nearest half second instead."""
    path = tmp_path / "numbered.mp4"
    # The picture gets brighter by one step per frame, so a frame says which one it is.
    subprocess.run(
        ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-f", "lavfi",
         "-i", "color=black:size=320x180:rate=25:duration=4,format=gray,geq=lum='32+2*N'",
         "-c:v", "libx264", "-preset", "ultrafast", "-qp", "0", "-pix_fmt", "yuv420p", str(path)], check=True)
    info = renderer.probe(path)

    def brightness(frame: np.ndarray) -> float:
        return float(frame[200:440, 100:540].mean())

    all_of_them = [brightness(f) for f in cover.frames(path, info, 0.0, 4.0)]
    assert len(all_of_them) == 100
    assert all(b > a for a, b in zip(all_of_them, all_of_them[1:])), "each frame once, in order"
    twelfth = [brightness(f) for f in cover.frames(path, info, 0.0, 4.0, every=12)]
    assert twelfth == pytest.approx(all_of_them[::12], abs=0.01), "frames 0, 12, 24 ... 96 and no others"

BLURRED = (4.0, 8.0)  # the stretch of the test clip that is smeared on purpose
CLIP = 12.0


@pytest.fixture(scope="module")
def footage(tmp_path_factory):
    """Twelve seconds of a detailed picture, with the middle four smeared."""
    path = tmp_path_factory.mktemp("cover") / "source.mp4"
    subprocess.run(
        ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
         "-f", "lavfi", "-i", f"testsrc2=size=640x360:rate=25:duration={CLIP}",
         "-f", "lavfi", "-i", f"sine=frequency=220:sample_rate=48000:duration={CLIP}",
         "-vf", f"boxblur=10:enable='between(t,{BLURRED[0]},{BLURRED[1]})'",
         "-c:v", "libx264", "-preset", "ultrafast", "-crf", "20", "-pix_fmt", "yuv420p",
         "-c:a", "aac", "-ac", "2", str(path)], check=True)
    return path


@pytest.fixture
def clip(footage, tmp_path, monkeypatch):
    """A clip that owns those twelve seconds."""
    monkeypatch.setattr(models, "PROJECTS_DIR", tmp_path / "projects")
    project = models.new_project()
    target = models.project_dir(project.id) / "source.mp4"
    target.write_bytes(footage.read_bytes())
    project.sourceVideo = target.name
    project.sourceInfo = renderer.probe(target)
    project.crop = renderer.default_crop(project.sourceInfo, project.output)
    project.title = "Genade is een geschenk"
    models.save_project(project)
    return project


def nobody(_frame):
    return []


def size_of(path) -> tuple[int, int]:
    info = renderer.probe(path)
    return info.width, info.height


@needs_ffmpeg
def test_the_smeared_stretch_is_not_what_gets_offered(clip):
    found = cover.find(clip, finder=nobody)
    assert 1 <= len(found) <= cover.OFFERED
    assert found[0]["score"] >= found[-1]["score"]
    # Whatever number fits in the eight sharp seconds two seconds apart: never one from the blur.
    assert len(found) >= 3
    for moment in found:
        assert not (BLURRED[0] + 0.3 < moment["at"] < BLURRED[1] - 0.3), moment


@needs_ffmpeg
def test_every_proposal_has_a_small_picture_through_the_clips_own_frame(clip):
    found = cover.find(clip, finder=nobody)
    for n in range(len(found)):
        small = cover.options_dir(clip.id) / f"option-{n}.jpg"
        assert small.is_file()
        assert size_of(small) == (cover.SMALL, 640), "9:16, like the clip"
    assert cover.options(clip) == found


@needs_ffmpeg
def test_a_face_that_is_only_there_for_a_moment_is_the_moment(clip):
    """With somebody in the frame from second 9 on, that is where the cover comes from."""
    calls = {"n": 0}

    def somebody_late(_frame):
        calls["n"] += 1
        # The first pass looks at every twelfth frame of 25 a second: look 20 is past second 9.
        return [vision.Box(x=320, y=180, w=80, h=80, score=0.9)] if calls["n"] >= 20 else []

    seen = cover.look_through(clip, models.project_dir(clip.id) / "source.mp4", 0.0, CLIP, somebody_late)
    best = cover.rank(seen, CLIP)
    assert best[0].at >= 9.0 and best[0].face == 0.9


@needs_ffmpeg
def test_the_exact_frame_is_on_the_recordings_own_beat(clip):
    source = models.project_dir(clip.id) / "source.mp4"
    exact = cover.settle(clip, source, 0.0, CLIP, Moment(at=2.0, sharp=1.0, score=0.8), nobody)
    assert abs(exact.at - 2.0) <= cover.AROUND / 25 + 0.001, "close to where the first pass pointed"
    assert (exact.at * 25) == pytest.approx(round(exact.at * 25), abs=0.03), "a frame, not a time between two"
    assert exact.score == 0.8, "where it stood among the proposals is kept"


@needs_ffmpeg
def test_the_cover_is_made_in_every_shape_the_clip_comes_in(clip):
    record = cover.make(clip, 2.0)
    assert record["at"] == 2.0
    folder = cover.output_dir(clip.id)
    assert size_of(folder / "cover.jpg") == (1080, 1920)
    assert size_of(folder / "cover-4x5.jpg") == (1080, 1350)
    assert size_of(folder / "cover-1x1.jpg") == (1080, 1080)
    for name in ("cover.jpg", "cover-4x5.jpg", "cover-1x1.jpg"):
        assert (folder / name).read_bytes()[:2] == b"\xff\xd8", "a JPEG"
        assert (folder / name).stat().st_size < 2_000_000, "under what the platforms take as a thumbnail"


@needs_ffmpeg
def test_a_sharp_moment_makes_a_sharper_cover_than_a_smeared_one(clip):
    """The whole point, measured on the pictures that come out."""
    def detail(at: float) -> float:
        raw = subprocess.run(
            ["ffmpeg", "-v", "error", "-f", "image2pipe", "-i", "pipe:0", "-f", "rawvideo", "-pix_fmt", "gray", "-"],
            input=cover.picture(clip, at, width=cover.SMALL), capture_output=True, check=True).stdout
        return cover.sharpness(np.frombuffer(raw, np.uint8).reshape(640, cover.SMALL))

    assert detail(2.0) > 3 * detail(6.0)


@needs_ffmpeg
def test_what_was_chosen_is_remembered_and_says_when_the_frame_has_moved(clip):
    assert cover.chosen(clip) is None
    cover.make(clip, 2.0)
    kept = cover.chosen(clip)
    assert kept["at"] == 2.0 and kept["stale"] is False
    assert [shape["key"] for shape in kept["shapes"]] == ["9x16", "4x5", "1x1"]
    clip.crop = CropWindow(x=0.3, y=0.5, zoom=1.4)
    assert cover.chosen(clip)["stale"] is True


@needs_ffmpeg
def test_proposals_for_another_frame_are_not_offered(clip):
    cover.find(clip, finder=nobody)
    assert cover.options(clip)
    clip.crop = CropWindow(x=0.3, y=0.5, zoom=1.4)
    assert cover.options(clip) == [], "they show what the clip no longer shows"


@needs_ffmpeg
def test_a_moment_past_the_end_is_the_last_frame_rather_than_an_error(clip):
    assert cover.picture(clip, 999.0, width=cover.SMALL)[:2] == b"\xff\xd8"


def test_no_footage_is_said_in_words(tmp_path, monkeypatch):
    project = a_project(tmp_path, monkeypatch)
    with pytest.raises(cover.NoCover, match="Upload eerst een video"):
        cover.picture(project, 1.0)
    with pytest.raises(cover.NoCover):
        cover.find(project)


# --- through the app --------------------------------------------------------------------------


@pytest.fixture
def client(clip, monkeypatch):
    monkeypatch.setattr(cover, "face_finder", lambda fit: nobody)
    with TestClient(main.app) as running:
        yield running


def until_done(client, project_id: str) -> dict:
    for _ in range(600):
        said = client.get(f"/projects/{project_id}/cover").json()
        if not said["job"] or said["job"]["status"] != "running":
            return said
        time.sleep(0.05)
    raise AssertionError("the search never finished")


@needs_ffmpeg
def test_a_clip_starts_without_a_cover_or_proposals(client, clip):
    said = client.get(f"/projects/{clip.id}/cover").json()
    assert said == {"options": [], "chosen": None, "canMake": True, "duration": CLIP, "job": None}


@needs_ffmpeg
def test_looking_choosing_and_downloading(client, clip):
    started = client.post(f"/projects/{clip.id}/cover/find")
    assert started.status_code == 200
    said = until_done(client, clip.id)
    assert said["job"] is None and len(said["options"]) >= 1

    small = client.get(f"/projects/{clip.id}/cover/option/0")
    assert small.status_code == 200 and small.headers["content-type"] == "image/jpeg"
    assert client.get(f"/projects/{clip.id}/cover/option/99").status_code == 404

    taken = client.put(f"/projects/{clip.id}/cover", json={"at": said["options"][0]["at"]}).json()
    assert taken["chosen"]["at"] == said["options"][0]["at"] and taken["chosen"]["stale"] is False

    for shape, tag in (("9x16", ""), ("4x5", "-4x5"), ("1x1", "-vierkant")):
        got = client.get(f"/projects/{clip.id}/cover/file", params={"shape": shape})
        assert got.status_code == 200 and got.content[:2] == b"\xff\xd8"
        assert f"genade-is-een-geschenk-omslag{tag}.jpg" in got.headers["content-disposition"]


@needs_ffmpeg
def test_any_other_moment_can_be_looked_at_and_taken(client, clip):
    seen = client.get(f"/projects/{clip.id}/cover/look", params={"at": 10.4})
    assert seen.status_code == 200 and seen.content[:2] == b"\xff\xd8"
    taken = client.put(f"/projects/{clip.id}/cover", json={"at": 10.4}).json()
    assert taken["chosen"]["at"] == 10.4


@needs_ffmpeg
def test_no_cover_yet_is_not_found(client, clip):
    assert client.get(f"/projects/{clip.id}/cover/file").status_code == 404
    assert client.get(f"/projects/{clip.id}/cover/file", params={"shape": "16x9"}).status_code == 404


def test_a_clip_whose_recording_is_gone_says_so(tmp_path, monkeypatch):
    project = a_project(tmp_path, monkeypatch)
    with TestClient(main.app) as running:
        assert running.get(f"/projects/{project.id}/cover").json()["canMake"] is False
        refused = running.post(f"/projects/{project.id}/cover/find")
        assert refused.status_code == 400 and "omslag" in refused.json()["detail"]
        assert running.put(f"/projects/{project.id}/cover", json={"at": 1.0}).status_code == 400


def test_what_is_kept_is_plain_json(tmp_path, monkeypatch):
    """The files next to a clip are read by people looking for what went wrong."""
    project = a_project(tmp_path, monkeypatch)
    folder = cover.options_dir(project.id)
    folder.mkdir(parents=True)
    (folder / "options.json").write_text(json.dumps({"recipe": cover.recipe(project),
                                                     "moments": [{"at": 1.0, "score": 0.9, "face": True}]}))
    assert cover.options(project) == [], "a proposal without its picture is no proposal"
    (folder / "option-0.jpg").write_bytes(b"\xff\xd8")
    assert cover.options(project) == [{"at": 1.0, "score": 0.9, "face": True}]
