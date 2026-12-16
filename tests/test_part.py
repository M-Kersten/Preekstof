"""Writing out only the part of the recording where the sermon sits.

Writing out is the long wait: a service of an hour and a half takes the computer a quarter of
an hour or more, and nothing outside the sermon ever becomes a clip. Somebody who knows where
the sermon begins and ends can say so, and only that part is listened to. A volunteer tried
this the hard way, by cutting the sermon out in another program first.

The text of a part still lives in the seconds of the whole recording: the player, the timeline
and the cutting of clips all point into the recording, not into the part.
"""

import json
import time

import pytest
from fastapi.testclient import TestClient

from backend import main, models, transcription
from backend.models import Segment, Service, Spoken, TimeRange, Transcript, VideoInfo

HOUR_AND_A_HALF = 5400.0
SERMON = {"start": 1500.0, "end": 3600.0}  # from minute 25 to the hour: 35 minutes


# --- which part ------------------------------------------------------------------------


def test_a_part_is_kept_inside_the_recording():
    part = main.part_within(-5.0, 9000.0, HOUR_AND_A_HALF)
    assert part is None, "from before the start to past the end is simply all of it"
    part = main.part_within(1500.0, 9000.0, HOUR_AND_A_HALF)
    assert (part.start, part.end) == (1500.0, HOUR_AND_A_HALF)


def test_all_of_it_is_no_part():
    assert main.part_within(0.4, HOUR_AND_A_HALF - 0.4, HOUR_AND_A_HALF) is None


@pytest.mark.parametrize("start,end", [(600.0, 630.0), (600.0, 600.0), (900.0, 300.0)])
def test_two_clicks_on_the_same_spot_are_no_sermon(start, end):
    with pytest.raises(ValueError, match="korter dan een minuut"):
        main.part_within(start, end, HOUR_AND_A_HALF)


# --- the text goes back to the seconds of the recording ----------------------------------


def test_moving_a_text_moves_its_words_with_it():
    heard = Transcript(language="nl", segments=[
        Segment(start=1.0, end=3.5, text="Genade zij u",
                words=[Spoken(start=1.0, end=1.8, word="Genade"), Spoken(start=1.9, end=3.5, word="zij u")]),
    ])
    there = transcription.moved(heard, 1500.0)
    assert (there.segments[0].start, there.segments[0].end) == (1501.0, 1503.5)
    assert [(w.start, w.end) for w in there.segments[0].words] == [(1501.0, 1501.8), (1501.9, 1503.5)]
    assert heard.segments[0].start == 1.0, "the text it was given is left as it was"


def test_moving_by_nothing_is_the_same_text():
    heard = Transcript(language="nl", segments=[Segment(start=1.0, end=2.0, text="Amen")])
    assert transcription.moved(heard, 0.0) is heard


# --- half a run belongs to where it began --------------------------------------------------


def half_done(work, start):
    transcription.save_partial(work, 283.0, [transcription.Word(1.0, 1.5, "Genade")],
                               [Segment(start=1.0, end=1.5, text="Genade")], start)


def test_half_a_run_is_picked_up_where_it_began(tmp_path):
    half_done(tmp_path, 1500.0)
    up_to, words, _ = transcription.load_partial(tmp_path, 1500.0)
    assert up_to == 283.0 and [w.word for w in words] == ["Genade"]


def test_half_a_run_from_elsewhere_is_no_use(tmp_path):
    """Its seconds count from another place: the sermon would land on top of the welcome."""
    half_done(tmp_path, 0.0)
    assert transcription.load_partial(tmp_path, 1500.0) == (0.0, [], [])
    half_done(tmp_path, 1500.0)
    assert transcription.load_partial(tmp_path) == (0.0, [], [])
    assert transcription.load_partial(tmp_path, 1620.0) == (0.0, [], [])


def test_half_a_run_from_before_the_start_was_written_down_began_at_nought(tmp_path):
    (tmp_path / transcription.PARTIAL_FILE).write_text(json.dumps({
        "upTo": 283.0, "words": [{"start": 1.0, "end": 1.5, "word": "Genade"}], "segments": [],
    }), encoding="utf-8")
    assert transcription.load_partial(tmp_path)[0] == 283.0
    assert transcription.load_partial(tmp_path, 1500.0) == (0.0, [], [])


# --- through the app -------------------------------------------------------------------


@pytest.fixture
def client(tmp_path, monkeypatch):
    folder = tmp_path / "services"
    folder.mkdir()
    monkeypatch.setattr(models, "SERVICES_DIR", folder)
    monkeypatch.setattr(main, "SERVICES_DIR", folder)
    monkeypatch.setattr(main.room, "check", lambda needed, what: asked_room.append(needed))
    monkeypatch.setattr(main.speed, "remember", lambda *a, **k: timed.append(a))
    asked_room.clear()
    timed.clear()
    with TestClient(main.app) as running:
        yield running


asked_room: list[int] = []
timed: list[tuple] = []


def a_service(minutes: float = 90, sid: str = "service-1") -> Service:
    (models.service_dir(sid) / "work").mkdir(parents=True, exist_ok=True)
    service = Service(id=sid, createdAt="2026-12-13T10:00:00+00:00", title="Kerkdienst",
                      status="uploaded", sourceVideo="source.mp4")
    service.sourceInfo = VideoInfo(width=1280, height=720, duration=minutes * 60, fps=25, videoCodec="h264",
                                   hasAudio=True, audioCodec="aac", audioSampleRate=48000, audioChannels=2)
    (models.service_dir(sid) / "source.mp4").write_bytes(b"x")
    models.save_service(service)
    return service


def listening(monkeypatch) -> dict:
    """The speech model replaced by one that says where it was asked to listen."""
    asked: dict = {}

    def transcribe(source, work_dir, on_progress=None, duration=None, should_stop=None, start=0.0, how=None):
        asked.update(start=start, duration=duration)
        # Counted from the start of the part, the way the real one hands it back.
        return Transcript(language="nl", segments=[
            Segment(start=2.0, end=6.0, text="Gemeente van Christus",
                    words=[Spoken(start=2.0, end=6.0, word="Gemeente van Christus")]),
            Segment(start=60.0, end=64.0, text="Daar gaat het vandaag over"),
        ])

    monkeypatch.setattr(main.transcription, "transcribe", transcribe)
    return asked


def wait(sid: str = "service-1") -> None:
    for _ in range(250):
        if main.jobs.get(sid).status != "running":
            return
        time.sleep(0.02)


def test_pointing_out_the_sermon_is_kept(client):
    a_service()
    said = client.put("/services/service-1/part", json={"part": SERMON}).json()
    assert said["part"] == SERMON and said["heard"] is None
    assert models.load_service("service-1").part == TimeRange(**SERMON)


def test_taking_it_back_is_all_of_it_again(client):
    a_service()
    client.put("/services/service-1/part", json={"part": SERMON})
    assert client.put("/services/service-1/part", json={"part": None}).json()["part"] is None
    client.put("/services/service-1/part", json={"part": SERMON})
    whole = {"start": 0.0, "end": HOUR_AND_A_HALF}
    assert client.put("/services/service-1/part", json={"part": whole}).json()["part"] is None


def test_a_part_of_half_a_minute_is_refused_in_words(client):
    a_service()
    answer = client.put("/services/service-1/part", json={"part": {"start": 600, "end": 630}})
    assert answer.status_code == 400
    assert "korter dan een minuut" in answer.json()["detail"]
    assert models.load_service("service-1").part is None


def test_no_recording_no_part(client):
    created = client.post("/services").json()
    assert client.put(f"/services/{created['id']}/part", json={"part": SERMON}).status_code == 400


def test_only_the_part_is_listened_to(client, monkeypatch):
    a_service()
    asked = listening(monkeypatch)
    client.put("/services/service-1/part", json={"part": SERMON})
    assert client.post("/services/service-1/transcribe").status_code == 200
    wait()
    assert asked == {"start": 1500.0, "duration": 2100.0}
    assert asked_room == [main.room.for_transcribing(2100.0)], "room for the part, not for the service"
    assert timed[0][0] == 2100.0, "and the speed of this computer is measured over what it heard"


def test_its_text_stands_in_the_seconds_of_the_recording(client, monkeypatch):
    a_service()
    listening(monkeypatch)
    client.put("/services/service-1/part", json={"part": SERMON})
    client.post("/services/service-1/transcribe")
    wait()
    said = client.get("/services/service-1").json()
    assert said["status"] == "transcribed"
    assert said["heard"] == SERMON
    first, second = said["transcriptData"]["segments"]
    assert (first["start"], first["end"]) == (1502.0, 1506.0)
    assert first["words"][0]["start"] == 1502.0
    assert second["start"] == 1560.0


def test_without_a_part_all_of_it_is_listened_to(client, monkeypatch):
    a_service()
    asked = listening(monkeypatch)
    client.post("/services/service-1/transcribe")
    wait()
    assert asked == {"start": 0.0, "duration": HOUR_AND_A_HALF}
    said = client.get("/services/service-1").json()
    assert said["heard"] is None
    assert said["transcriptData"]["segments"][0]["start"] == 2.0


def test_writing_all_of_it_out_again_forgets_the_part_it_covered(client, monkeypatch):
    a_service()
    listening(monkeypatch)
    client.put("/services/service-1/part", json={"part": SERMON})
    client.post("/services/service-1/transcribe")
    wait()
    client.put("/services/service-1/part", json={"part": None})
    assert client.get("/services/service-1").json()["heard"] == SERMON, "the text there is still the sermon's"
    client.post("/services/service-1/transcribe")
    wait()
    assert client.get("/services/service-1").json()["heard"] is None


def test_a_part_that_was_pointed_out_is_read_as_the_sermon_alone(client, monkeypatch):
    """An hour and a half is a whole service, unless only its sermon was written out."""
    a_service()
    assert client.get("/services/service-1").json()["sermonAlone"] is False
    chosen = client.put("/services/service-1/part", json={"part": SERMON}).json()
    assert chosen["sermonAlone"] is True, "said before the writing out, so the switch does not flip after it"
    listening(monkeypatch)
    client.post("/services/service-1/transcribe")
    wait()
    said = client.get("/services/service-1").json()
    assert said["sermonAlone"] is True and said["sermonOnly"] is None
    assert said["analysis"]["skippedMinutes"] == 0


def test_somebody_who_says_it_is_more_than_the_sermon_is_believed(client, monkeypatch):
    a_service()
    listening(monkeypatch)
    client.put("/services/service-1/part", json={"part": SERMON})
    client.post("/services/service-1/transcribe")
    wait()
    said = client.put("/services/service-1/sermon-only", json={"sermonOnly": False}).json()
    assert said["sermonAlone"] is False


def test_the_text_on_disk_decides_not_the_part_for_next_time(client, monkeypatch):
    """A whole service was written out; pointing out a part afterwards changes nothing yet."""
    a_service()
    listening(monkeypatch)
    client.post("/services/service-1/transcribe")
    wait()
    said = client.put("/services/service-1/part", json={"part": SERMON}).json()
    assert said["heard"] is None and said["sermonAlone"] is False


def test_the_part_cannot_change_under_a_run_that_is_busy(client, monkeypatch):
    a_service()
    monkeypatch.setattr(main.jobs, "is_running", lambda sid: True)
    answer = client.put("/services/service-1/part", json={"part": SERMON})
    assert answer.status_code == 409


def test_another_recording_has_its_sermon_somewhere_else(client, monkeypatch):
    service = a_service()
    listening(monkeypatch)
    client.put("/services/service-1/part", json={"part": SERMON})
    client.post("/services/service-1/transcribe")
    wait()
    kept = models.load_service(service.id)
    assert kept.part and kept.heard
    monkeypatch.setattr(main.renderer, "probe", lambda _p: kept.sourceInfo)
    main.adopt_recording(kept, models.service_dir(service.id) / "source.mp4", "Nieuwe opname")
    again = models.load_service(service.id)
    assert again.part is None and again.heard is None


def test_a_part_that_no_longer_fits_the_recording_is_all_of_it(client, monkeypatch):
    """Checked again when the run starts, rather than trusted from the file."""
    service = a_service(minutes=20)
    service.part = TimeRange(**SERMON)  # past the end of twenty minutes
    models.save_service(service)
    asked = listening(monkeypatch)
    client.post("/services/service-1/transcribe")
    wait()
    assert asked == {"start": 0.0, "duration": 1200.0}
    assert client.get("/services/service-1").json()["heard"] is None
