"""A recording that is only the sermon, with no service around it.

Somebody who cuts the sermon out beforehand, or a church that publishes it on its own, gives
the app thirty minutes of preaching. The shape of a service is partly read off where in the
recording a sentence falls, so the opening of the sermon was read as the welcome and its
close as the blessing, and neither was sent to the model: "toen werd een deel van de preek
maar als preek gezien".
"""

import copy
from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient

from backend import discovery, main, models, structure
from backend.models import Segment, Service, Transcript, VideoInfo

HALF_HOUR = 1800.0


def preaching(sentences: int = 300) -> list[Segment]:
    """Half an hour of ordinary preaching: a sentence every six seconds, no giveaway words."""
    said = "En dat is precies wat hier gebeurt in het leven van gewone mensen zoals wij."
    return [Segment(start=i * 6.0, end=i * 6.0 + 5.5, text=said) for i in range(sentences)]


def set_aside(found) -> float:
    return sum(block.seconds for block in found if block.part in structure.SKIP)


# --- what went wrong -------------------------------------------------------------------


def test_read_as_a_whole_service_a_third_of_a_sermon_is_set_aside():
    """The fault itself, kept so the reason for the switch stays on record."""
    found = structure.blocks(preaching(), HALF_HOUR)
    assert [block.part for block in found] == ["welkom", "preek", "zegen"]
    assert set_aside(found) / HALF_HOUR > 0.3


def test_everyday_sentences_cost_it_more():
    said = copy.deepcopy(preaching())
    said[255].text = "Volgende week gaan we daar verder op in."
    assert set_aside(structure.blocks(said, HALF_HOUR)) / HALF_HOUR > 0.35


# --- read as the sermon alone ---------------------------------------------------------


def test_a_sermon_alone_is_one_block_from_its_first_word_to_its_last():
    said = preaching()
    found = structure.blocks(said, HALF_HOUR, alone=True)
    assert len(found) == 1
    assert found[0].part == "preek"
    assert (found[0].start, found[0].end) == (said[0].start, said[-1].end)
    assert set_aside(found) == 0


def test_no_words_no_block():
    assert structure.blocks([], HALF_HOUR, alone=True) == []


def test_every_sentence_of_it_is_sent():
    said = preaching()
    passages, shape, left_out = discovery.sermon_windows(said, HALF_HOUR, alone=True)
    assert left_out == 0
    assert sum(len(passage.segments) for passage in passages) == len(said)
    assert {passage.part for passage in passages} == {structure.PART_LABEL["preek"]}


def test_the_estimate_counts_all_of_it():
    words = Transcript(language="nl", segments=preaching())
    whole, alone = discovery.estimate(words, HALF_HOUR), discovery.estimate(words, HALF_HOUR, alone=True)
    assert whole["skippedMinutes"] >= 9 and alone["skippedMinutes"] == 0
    assert alone["tokens"] > whole["tokens"]


# --- when it is taken to be one ----------------------------------------------------------


@pytest.mark.parametrize("chosen,duration,part_heard,expected", [
    (None, 30 * 60, False, True),     # too short to be a service
    (None, 90 * 60, False, False),    # a Sunday morning
    (None, 45 * 60, False, False),    # the line itself is a service
    (None, 90 * 60, True, True),      # a part of it was pointed out as the sermon
    (False, 30 * 60, False, False),   # somebody said: a short service all the same
    (False, 90 * 60, True, False),
    (True, 90 * 60, False, True),     # somebody said: only the sermon, whatever its length
    (None, None, False, False),       # nothing known, nothing assumed
    (None, 0.0, False, False),
])
def test_a_choice_stands_and_otherwise_the_recording_decides(chosen, duration, part_heard, expected):
    assert structure.alone(chosen, duration, part_heard) is expected


# --- through the app -------------------------------------------------------------------


@pytest.fixture
def client(tmp_path, monkeypatch):
    folder = tmp_path / "services"
    folder.mkdir()
    monkeypatch.setattr(models, "SERVICES_DIR", folder)
    monkeypatch.setattr(main, "SERVICES_DIR", folder)
    with TestClient(main.app) as running:
        yield running


def a_service(minutes: float, sid: str = "service-1") -> Service:
    models.service_dir(sid).mkdir(parents=True, exist_ok=True)
    service = Service(id=sid, createdAt=datetime.now(timezone.utc).isoformat(timespec="seconds"),
                      status="transcribed", sourceVideo="source.mp4")
    service.sourceInfo = VideoInfo(width=1280, height=720, duration=minutes * 60, fps=25, videoCodec="h264",
                                   hasAudio=True, audioCodec="aac", audioSampleRate=48000, audioChannels=2)
    (models.service_dir(sid) / "source.mp4").write_bytes(b"x")
    models.save_service(service)
    models.save_service_transcript(service, Transcript(language="nl", segments=preaching()))
    return service


def test_a_short_recording_opens_as_the_sermon_alone(client):
    service = a_service(30)
    said = client.get(f"/services/{service.id}").json()
    assert said["sermonOnly"] is None and said["sermonAlone"] is True
    assert said["analysis"]["skippedMinutes"] == 0


def test_a_long_recording_opens_as_a_service(client):
    service = a_service(90)
    said = client.get(f"/services/{service.id}").json()
    assert said["sermonOnly"] is None and said["sermonAlone"] is False


def test_saying_so_changes_how_it_is_read_and_is_kept(client):
    service = a_service(30)
    off = client.put(f"/services/{service.id}/sermon-only", json={"sermonOnly": False}).json()
    assert off["sermonOnly"] is False and off["sermonAlone"] is False
    assert off["analysis"]["skippedMinutes"] >= 9
    assert models.load_service(service.id).sermonOnly is False

    on = client.put(f"/services/{service.id}/sermon-only", json={"sermonOnly": True}).json()
    assert on["sermonAlone"] is True and on["analysis"]["skippedMinutes"] == 0


def test_the_search_is_told_and_tells_the_model(client, monkeypatch):
    service = a_service(30)
    asked = {}

    def discover(transcript, on_progress=None, **how):
        asked.update(how)
        return discovery.Result()

    monkeypatch.setattr(discovery, "discover", discover)
    assert client.post(f"/services/{service.id}/analyze").status_code == 200
    for _ in range(250):
        if main.jobs.get(service.id).status in ("done", "error", "cancelled"):
            break
        import time
        time.sleep(0.02)
    assert asked["sermon_alone"] is True


def test_the_model_reads_that_there_is_no_service_around_it(monkeypatch):
    sent = []
    monkeypatch.setattr(discovery, "check_provider", lambda: None)
    monkeypatch.setattr(discovery, "cached_window", lambda *a, **k: None)
    monkeypatch.setattr(discovery, "remember_window", lambda *a, **k: None)

    def analyze_window(window, context, **how):
        sent.append(context)
        return []

    monkeypatch.setattr(discovery, "analyze_window", analyze_window)
    words = Transcript(language="nl", segments=preaching())
    discovery.discover(words, duration=HALF_HOUR, sermon_alone=True)
    assert sent and all(discovery.ALONE_SETTING in context for context in sent)
    assert not any("opgebouwd als" in context for context in sent)


def test_another_recording_is_another_question(client, tmp_path, monkeypatch):
    """What was said about the last recording does not carry over to the next one."""
    service = a_service(30)
    client.put(f"/services/{service.id}/sermon-only", json={"sermonOnly": False})
    kept = models.load_service(service.id)
    monkeypatch.setattr(main.renderer, "probe", lambda _p: kept.sourceInfo)
    main.adopt_recording(kept, models.service_dir(service.id) / "source.mp4", "Nieuwe opname")
    assert models.load_service(service.id).sermonOnly is None
