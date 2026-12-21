"""A model on the church's own computer: is it up to it, what is missing, and does it get to read everything.

There is no Ollama here. A small server stands in for it, answering the way docs.ollama.com
describes, because what matters is what the app asks and what it says when it goes wrong.
"""

import json
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from backend import brands, discovery, health, machine, main, ollama, room, setup, updates
from backend.jobs import Cancelled
from backend.machine import GIB, LARGE, SMALL, Machine, judge
from backend.models import Segment, Transcript

SCHEMA = {"type": "object", "properties": {"antwoord": {"type": "string"}}, "required": ["antwoord"]}


class Pretend:
    """Stands in for Ollama. What it has, what it is asked, and how it should misbehave."""

    def __init__(self):
        self.models: list[str] = []
        self.asked: list[dict] = []
        self.answer = json.dumps({"antwoord": "ja"})
        self.refuse: tuple[int, str] | None = None
        self.slow = 0.0
        self.hung_up = threading.Event()
        self.pulls = [
            {"status": "pulling manifest"},
            {"status": "pulling a1", "digest": "sha256:a1", "total": 6_000_000_000},
            {"status": "pulling a1", "digest": "sha256:a1", "total": 6_000_000_000, "completed": 3_000_000_000},
            {"status": "pulling a1", "digest": "sha256:a1", "total": 6_000_000_000, "completed": 6_000_000_000},
            {"status": "pulling b2", "digest": "sha256:b2", "total": 600_000_000, "completed": 600_000_000},
            {"status": "verifying sha256 digest"}, {"status": "writing manifest"}, {"status": "success"}]
        outer = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *_):
                pass

            def said(self, status: int, body: dict) -> None:
                raw = json.dumps(body).encode()
                self.send_response(status)
                self.send_header("content-length", str(len(raw)))
                self.end_headers()
                self.wfile.write(raw)

            def do_GET(self):
                self.said(200, {"models": [{"name": m} for m in outer.models]})

            def do_POST(self):
                asked = json.loads(self.rfile.read(int(self.headers["content-length"])))
                if self.path == "/api/pull":
                    self.send_response(200)
                    self.end_headers()
                    for event in outer.pulls:
                        self.wfile.write(json.dumps(event).encode() + b"\n")
                    if outer.pulls[-1].get("status") == "success":
                        outer.models.append(asked["model"])
                    return
                outer.asked.append(asked)
                until = time.monotonic() + outer.slow
                while time.monotonic() < until:
                    self.connection.settimeout(0.05)
                    try:
                        if self.connection.recv(1) == b"":
                            outer.hung_up.set()
                            return
                    except TimeoutError:
                        pass
                self.connection.settimeout(None)
                if asked["model"] not in outer.models:
                    self.said(404, {"error": f"model '{asked['model']}' not found"})
                elif outer.refuse:
                    self.said(outer.refuse[0], {"error": outer.refuse[1]})
                else:
                    self.said(200, {"message": {"role": "assistant", "content": outer.answer}, "done_reason": "stop"})

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.url = f"http://localhost:{self.server.server_port}"
        threading.Thread(target=self.server.serve_forever, kwargs={"poll_interval": 0.02}, daemon=True).start()


@pytest.fixture
def pretend(monkeypatch):
    there = Pretend()
    monkeypatch.setattr(ollama, "URL", there.url)
    yield there
    there.server.shutdown()
    there.server.server_close()


@pytest.fixture
def nobody_home(monkeypatch):
    """Nothing answers, and nothing on the computer running the tests counts as Ollama."""
    monkeypatch.setattr(ollama, "URL", "http://localhost:9")
    monkeypatch.setattr(ollama, "installed", lambda: None)


@pytest.fixture
def client(tmp_path, monkeypatch):
    templates = tmp_path / "templates"
    (templates / "brands").mkdir(parents=True)
    monkeypatch.setattr(brands, "OWN_TEMPLATES", templates)
    monkeypatch.setattr(brands, "BRANDS_DIR", templates / "brands")
    monkeypatch.setattr(brands, "ACTIVE_FILE", templates / "brands" / "actief.json")
    monkeypatch.setattr(setup, "STATE", templates / "setup.json")
    monkeypatch.setattr(setup, "CONFIG", tmp_path / "config.env")
    for name in ("ANTHROPIC_API_KEY", "LLM_PROVIDER", "OLLAMA_MODEL"):
        monkeypatch.setenv(name, "")  # set first, so that what the app writes is put back afterwards
        monkeypatch.delenv(name)
    monkeypatch.delenv("ANTHROPIC_AUTH_TOKEN", raising=False)
    monkeypatch.setattr(discovery, "LLM_PROVIDER", "anthropic")
    monkeypatch.setattr(discovery, "LLM_MODEL", None)
    monkeypatch.setattr(ollama, "MODEL", None)
    monkeypatch.setattr(machine, "look", lambda: Machine("Darwin", 15, True, 16 * GIB))
    monkeypatch.setattr(room, "free_bytes", lambda *_: 200_000_000_000)
    monkeypatch.setattr(main.jobs, "_jobs", {})
    with TestClient(main.app) as running:
        yield running


def finished(client, tries: int = 400) -> dict:
    for _ in range(tries):
        now = client.get("/local").json()
        if now["job"]["status"] != "running":
            return now
        time.sleep(0.02)
    raise AssertionError("het klaarzetten kwam niet klaar")


# --- is this computer up to it ---------------------------------------------------------

@pytest.mark.parametrize("what, level, model", [
    (Machine("Darwin", 15, True, 8 * GIB), "no", SMALL),
    (Machine("Darwin", 15, True, 16 * GIB), "good", SMALL),
    (Machine("Darwin", 15, True, 24 * GIB), "good", LARGE),
    (Machine("Darwin", 14, False, 32 * GIB), "slow", SMALL),
    (Machine("Darwin", 13, True, 64 * GIB), "no", SMALL),
    (Machine("Windows", 26100, memory=int(7.8 * GIB)), "no", SMALL),
    (Machine("Windows", 26100, memory=int(15.7 * GIB)), "slow", SMALL),
    (Machine("Windows", 26100, memory=int(13.9 * GIB)), "slow", SMALL),
    (Machine("Windows", 19044, memory=32 * GIB), "no", SMALL),
    (Machine("Windows", 26100, memory=16 * GIB, card="GTX 1650", card_memory=4 * GIB), "slow", SMALL),
    (Machine("Windows", 26100, memory=16 * GIB, card="RTX 4060", card_memory=8188 * 1024 ** 2), "good", SMALL),
    (Machine("Windows", 26100, memory=32 * GIB, card="RTX 4070", card_memory=12282 * 1024 ** 2), "good", LARGE),
    (Machine("Linux"), "slow", SMALL),
])
def test_it_says_what_this_computer_can_do(what, level, model):
    said = judge(what)
    assert said.level == level, said.says
    if level != "no":
        assert said.model == model


def test_a_refusal_says_what_to_do_instead():
    for too_little in (Machine("Windows", 26100, memory=8 * GIB), Machine("Darwin", 13, True, 16 * GIB)):
        assert "Claude" in judge(too_little).says


def test_memory_reads_the_way_it_says_on_the_box():
    assert "16 GB" in judge(Machine("Darwin", 15, True, int(15.7 * GIB))).says


def test_the_heaviest_card_counts():
    said = "NVIDIA T400 4GB, 4096\nNVIDIA GeForce RTX 4070, 12282\nrare regel\n"
    assert machine.read_cards(said) == ("NVIDIA GeForce RTX 4070", 12282 * 1024 ** 2)
    assert machine.read_cards("") == ("", 0)


def test_looking_at_this_very_computer_works():
    assert machine.look().memory > 0


# --- does it get to read everything ------------------------------------------------------

def sermon(minutes: float = 40) -> Transcript:
    line = "God vraagt niet dat je perfect bent, hij vraagt of je bij hem wilt komen zoals je bent."
    return Transcript(segments=[Segment(id=str(i), start=i * 6.0, end=i * 6.0 + 5.5, text=line)
                                for i in range(int(minutes * 10))])


def test_a_whole_sermon_fits_in_what_is_asked_for(pretend):
    """Left to itself Ollama has room for four thousand tokens and refuses anything longer."""
    pretend.models = [SMALL]
    said = discovery.say(sermon().segments)
    ollama.chat(SMALL, "systeem", said, SCHEMA)
    room_asked = pretend.asked[0]["options"]["num_ctx"]
    assert room_asked >= ollama.tokens(said) + ollama.ANSWER_TOKENS
    assert room_asked >= 16_000, "this is the whole reason the setting is sent"


def test_time_stamps_are_counted_a_digit_at_a_time():
    """Gemma's tokenizer made 13199 tokens of six hundred lines like this; four per token says 4650."""
    lines = "\n".join(f"[{4000 + i * 2.5:.1f}-{4002.4 + i * 2.5:.1f}] Ja, dat is zo." for i in range(600))
    assert 13_199 < ollama.tokens(lines) < 13_199 * 1.3


def test_questions_of_about_the_same_size_do_not_make_it_load_the_model_again():
    assert ollama.room_for("een korte vraag") == ollama.room_for("een iets langere vraag " * 20)


def test_the_answer_is_not_preceded_by_thinking_out_loud(pretend):
    pretend.models = [SMALL]
    ollama.chat(SMALL, "s", "u", SCHEMA)
    assert pretend.asked[0]["think"] is False


def test_a_model_without_a_say_in_thinking_still_answers(pretend):
    pretend.models = ["own"]
    pretend.refuse = (400, '"own" does not support think')
    with pytest.raises(ollama.Trouble):
        ollama.chat("own", "s", "u", SCHEMA)
    assert "think" not in pretend.asked[-1] and len(pretend.asked) == 2


# --- what it points at --------------------------------------------------------------------

def pointed_at(*spans) -> str:
    return json.dumps({"candidates": [{"start": a, "end": b, "title": "Rust is geen zwakte", "summary": "s",
                                       "reason": "Het onderwerp staat voorop.", "confidence": 0.9} for a, b in spans]})


def test_a_sentence_it_points_at_becomes_a_moment(pretend, monkeypatch):
    """qwen3.5:4b read a sermon for fourteen minutes and pointed at single sentences. Nothing came out."""
    monkeypatch.setattr(discovery, "LLM_PROVIDER", "ollama")
    monkeypatch.setattr(ollama, "MODEL", SMALL)
    pretend.models = [SMALL]
    pretend.answer = pointed_at((600.0, 605.5), (1200.0, 1211.5))
    found = discovery.discover(sermon(), sermon_alone=True).candidates
    assert len(found) == 2
    for moment, (start, end) in zip(sorted(found, key=lambda c: c.start), [(600, 605.5), (1200, 1211.5)]):
        assert moment.start < start and moment.end > end
        assert discovery.PREFERRED[0] <= moment.end - moment.start <= discovery.PREFERRED[1]
        assert moment.start % 6 == 0 and (moment.end - 5.5) % 6 == 0, "still whole sentences"
        assert "de zinnen eromheen" in moment.reason


def test_what_claude_proposes_is_not_stretched(monkeypatch):
    monkeypatch.setattr(discovery, "check_provider", lambda: None)
    monkeypatch.setattr(discovery, "LLM_PROVIDER", "anthropic")
    monkeypatch.setattr(discovery, "ask", lambda *a, **k: discovery.LlmAnalysis.model_validate_json(
        pointed_at((600.0, 605.5))))
    result = discovery.discover(sermon(), sermon_alone=True)
    assert result.candidates == [] and "geen bruikbaar moment" in result.warning


def lines(*said: str, every: float = 6.0) -> list[Segment]:
    return [Segment(id=str(i), start=i * every, end=i * every + 5.5, text=t) for i, t in enumerate(said)]


def test_a_stretch_does_not_open_on_a_back_reference():
    said = ["God zoekt je op."] * 10 + ["Daarom rust je."] * 3 + ["Rust is geen zwakte."] * 10
    start, _ = discovery.widen(96.0, 101.5, lines(*said))  # four in front would open on "Daarom"
    assert start == 54.0


@pytest.mark.parametrize("at", [0, 11])
def test_at_the_edge_of_the_sermon_it_grows_the_other_way(at):
    text = lines(*["Rust is geen zwakte."] * 12)
    start, end = discovery.widen(text[at].start, text[at].end, text)
    assert end - start >= discovery.PREFERRED[0] and text[0].start <= start and end <= text[-1].end


def test_a_long_silence_is_not_taken_in():
    assert discovery.widen(300.0, 305.5, lines("Een.", "Twee.", "Drie.", every=300.0)) == (300.0, 305.5)


# --- what it says when it goes wrong -------------------------------------------------------

def test_a_missing_model_says_where_to_get_it(pretend):
    with pytest.raises(ollama.Trouble) as wrong:
        ollama.chat(SMALL, "s", "u", SCHEMA)
    assert SMALL in str(wrong.value) and "Momenten zoeken" in str(wrong.value) and not wrong.value.again


def test_too_little_memory_says_so_and_is_not_tried_again(pretend):
    pretend.models = [SMALL]
    pretend.refuse = (500, "model requires more system memory (11.2 GiB) than is available (6.1 GiB)")
    with pytest.raises(ollama.Trouble) as wrong:
        ollama.chat(SMALL, "s", "u", SCHEMA)
    assert "geheugen" in str(wrong.value) and "11.2 GiB" in str(wrong.value) and not wrong.value.again


def test_a_model_too_small_for_a_sermon_says_so(pretend):
    """The words are those of Ollama 0.40.23. The app used to report them as Ollama not answering."""
    pretend.models = ["klein"]
    pretend.refuse = (400, "the prompt is longer than the context length currently available to the model; "
                           "shorten the prompt, adjust the context length in settings, or use a model with a "
                           "longer context length")
    with pytest.raises(ollama.Trouble, match="langer dan klein") as wrong:
        ollama.chat("klein", "s", "u", SCHEMA)
    assert not wrong.value.again and "antwoordde niet" not in str(wrong.value)


def test_silence_is_worth_a_second_try(nobody_home):
    with pytest.raises(ollama.Trouble) as wrong:
        ollama.chat(SMALL, "s", "u", SCHEMA)
    assert wrong.value.again


def test_stop_does_not_wait_for_the_answer(pretend):
    """On a processor the answer is half an hour away, and hanging up is what makes Ollama quit."""
    pretend.models = [SMALL]
    pretend.slow = 10.0

    def stop():
        raise Cancelled

    began = time.monotonic()
    with pytest.raises(Cancelled), ollama.stoppable(stop):
        ollama.chat(SMALL, "s", "u", SCHEMA)
    assert time.monotonic() - began < 3
    assert pretend.hung_up.wait(3)


def test_a_search_can_be_stopped_while_the_model_reads(pretend, monkeypatch):
    monkeypatch.setattr(discovery, "LLM_PROVIDER", "ollama")
    monkeypatch.setattr(ollama, "MODEL", SMALL)
    pretend.models = [SMALL]
    pretend.slow = 10.0

    def stop():
        if pretend.asked:
            raise Cancelled

    with pytest.raises(Cancelled):
        discovery.discover(sermon(20), should_stop=stop, sermon_alone=True)


def test_a_search_on_this_computer_comes_back_with_moments(pretend, monkeypatch):
    monkeypatch.setattr(discovery, "LLM_PROVIDER", "ollama")
    monkeypatch.setattr(ollama, "MODEL", SMALL)
    pretend.models = [SMALL]
    pretend.answer = json.dumps({"candidates": [{
        "start": 120.0, "end": 185.0, "title": "Zoals je bent", "summary": "Kom zoals je bent.",
        "reason": "Staat op zichzelf.", "confidence": 0.8}]})
    found = discovery.discover(sermon(20), sermon_alone=True)
    assert [c.title for c in found.candidates] == ["Zoals je bent"]
    assert pretend.asked[0]["model"] == SMALL


# --- fetching the model -----------------------------------------------------------------------

def test_the_bar_only_moves_forward_and_says_how_much(pretend):
    told = []
    ollama.pull(SMALL, lambda share, said: told.append((share, said)))
    shares = [share for share, _ in told]
    assert shares == sorted(shares) and shares[-1] <= 1.0
    assert "3,0 GB van 6,6 GB" in told[1][1]
    assert SMALL in pretend.models


def test_a_name_ollama_does_not_know_is_reported(pretend):
    pretend.pulls = [{"status": "pulling manifest"}, {"error": "pull model manifest: file does not exist"}]
    with pytest.raises(ollama.Trouble, match="file does not exist"):
        ollama.pull("bestaat-niet", lambda *_: None)


def test_a_download_that_breaks_off_is_not_taken_for_a_model(pretend):
    pretend.pulls = pretend.pulls[:3]
    with pytest.raises(ollama.Trouble, match="halverwege"):
        ollama.pull(SMALL, lambda *_: None)


def test_stopping_the_download_stops_it(pretend):
    def stop():
        raise Cancelled

    with pytest.raises(Cancelled):
        ollama.pull(SMALL, lambda *_: None, stop)


def test_latest_is_the_same_model():
    assert ollama.has("llama3.1", ["llama3.1:latest"])
    assert not ollama.has("gemma4:e4b", ["gemma4:12b"])


# --- fetching and starting the program ----------------------------------------------------------

@pytest.fixture
def on_windows(pretend, monkeypatch, tmp_path):
    """The steps of a Windows computer without Ollama. The installer's window is a stand-in."""
    monkeypatch.setattr(ollama.platform, "system", lambda: "Windows")
    monkeypatch.setattr(ollama.places, "DATA", tmp_path)
    monkeypatch.setattr(ollama, "INSTALL_WAIT", 5.0)
    monkeypatch.setattr(ollama, "_signed", lambda program: True)
    monkeypatch.setattr(ollama, "installed", lambda: None)
    fetched = []

    def fetch(asset, target, *_, **__):
        fetched.append(asset.url)
        target.write_bytes(b"MZ")

    monkeypatch.setattr(ollama.updates, "fetch", fetch)
    url, awake = ollama.URL, threading.Event()
    monkeypatch.setattr(ollama, "tags", lambda timeout=1.0: pretend.models if awake.is_set() else None)

    class Window:
        def __init__(self, command, finishes=True):
            assert Path(command[0]).is_file(), "started before it was in"
            if finishes:
                awake.set()

        def poll(self):
            return 0

    return {"fetched": fetched, "window": Window, "awake": awake, "url": url}


def test_on_windows_the_official_installer_is_fetched_and_started(on_windows, pretend, monkeypatch, tmp_path):
    monkeypatch.setattr(ollama.subprocess, "Popen", on_windows["window"])
    monkeypatch.setattr(room, "free_bytes", lambda *_: 200_000_000_000)
    told = []
    ollama.prepare(SMALL, lambda share, said: told.append((share, said)))
    assert on_windows["fetched"] == ["https://ollama.com/download/OllamaSetup.exe"]
    assert any("Install" in said for _, said in told), "somebody has to be told to look at the other window"
    assert [s for s, _ in told] == sorted(s for s, _ in told)
    assert SMALL in pretend.models and pretend.asked, "tried once before it counts"
    assert not (tmp_path / "ollama-ophalen").exists(), "a gigabyte left behind"


def test_clicking_the_installer_away_is_not_an_error_of_the_app(on_windows, monkeypatch):
    monkeypatch.setattr(ollama.subprocess, "Popen", lambda command: on_windows["window"](command, finishes=False))
    with pytest.raises(ollama.Trouble, match="niet afgemaakt"):
        ollama.install(lambda *_: None)


def test_a_download_whose_signature_does_not_hold_is_not_started(on_windows, monkeypatch):
    monkeypatch.setattr(ollama, "_signed", lambda program: False)
    monkeypatch.setattr(ollama.subprocess, "Popen", lambda *_: pytest.fail("this must never run"))
    with pytest.raises(ollama.Trouble, match="niet gestart"):
        ollama.install(lambda *_: None)


def test_a_failed_download_points_at_the_page(on_windows, monkeypatch):
    def broken(*_, **__):
        raise updates.UpdateError("half")

    monkeypatch.setattr(ollama.updates, "fetch", broken)
    with pytest.raises(ollama.Trouble, match="ollama.com/download"):
        ollama.install(lambda *_: None)


def test_linux_is_left_to_its_owner(nobody_home, monkeypatch):
    monkeypatch.setattr(ollama.platform, "system", lambda: "Linux")
    monkeypatch.setattr(room, "free_bytes", lambda *_: 200_000_000_000)
    assert not ollama.can_install()
    assert "install.sh" in ollama.state(SMALL)["command"]
    with pytest.raises(ollama.Trouble, match="ollama.com"):
        ollama.prepare(SMALL, lambda *_: None)


def test_without_room_nothing_is_fetched(on_windows, monkeypatch):
    monkeypatch.setattr(room, "free_bytes", lambda *_: 5_000_000_000)
    with pytest.raises(room.NotEnoughRoom):
        ollama.prepare(SMALL, lambda *_: None)
    assert on_windows["fetched"] == []


def test_one_that_was_closed_is_started_again(monkeypatch):
    awake = []
    monkeypatch.setattr(ollama, "tags", lambda timeout=1.0: [SMALL] if awake else None)
    monkeypatch.setattr(ollama, "installed", lambda: Path("/ergens/ollama"))
    monkeypatch.setattr(ollama, "_launch", awake.append)
    ollama.awake_or_say_why(SMALL)
    assert awake


def test_an_ollama_on_another_computer_is_not_installed_here(nobody_home, monkeypatch):
    monkeypatch.setattr(ollama, "URL", "http://192.168.1.20:11434")
    monkeypatch.setattr(ollama, "tags", lambda timeout=1.0: None)
    now = ollama.state(SMALL)
    assert now["program"] == "away" and not now["canInstall"] and now["level"] == "good"


# --- choosing, in the app --------------------------------------------------------------------------

def test_the_window_says_what_there_is(client, nobody_home):
    now = client.get("/local").json()
    assert now["level"] == "good" and now["program"] == "missing" and not now["present"] and not now["using"]
    assert now["model"] == SMALL and now["modelGb"] == "6,6 GB" and now["job"] is None


def test_it_only_gets_the_work_once_it_has_answered(client, pretend):
    setup.CONFIG.write_text("# van ons\nLLM_PROVIDER=anthropic\nKEEP_WEEKS=8\n", encoding="utf-8")
    assert client.post("/local").status_code == 200
    now = finished(client)
    assert now["job"]["status"] == "done" and now["using"] and now["present"]
    assert client.get("/setup").json()["provider"] == "ollama"
    kept = setup.CONFIG.read_text(encoding="utf-8")
    assert "LLM_PROVIDER=ollama" in kept and f"OLLAMA_MODEL={SMALL}" in kept
    assert kept.count("LLM_PROVIDER=") == 1 and "KEEP_WEEKS=8" in kept and "# van ons" in kept


def test_a_trial_that_fails_leaves_claude_in_place(client, pretend):
    pretend.refuse = (500, "model requires more system memory (11 GiB) than is available (6 GiB)")
    client.post("/local")
    now = finished(client)
    assert now["job"]["status"] == "error" and "geheugen" in now["job"]["error"]
    assert not now["using"] and discovery.LLM_PROVIDER == "anthropic"


def test_a_computer_that_is_too_light_is_not_put_to_work(client, nobody_home, monkeypatch):
    monkeypatch.setattr(machine, "look", lambda: Machine("Windows", 26100, memory=8 * GIB))
    answer = client.post("/local")
    assert answer.status_code == 400 and "8 GB" in answer.json()["detail"]


def test_going_back_to_claude_is_one_click(client, pretend, monkeypatch):
    monkeypatch.setenv("ANTHROPIC_API_KEY", "sk-ant-api03-" + "k" * 40)
    client.post("/local")
    finished(client)
    now = client.put("/setup/reader", json={"provider": "anthropic"}).json()
    assert now["provider"] == "anthropic" and now["hasKey"], "the key was never taken away"
    assert discovery.model_in_use() == "claude-opus-5"
    assert discovery.local_model() == SMALL, "and the choice is remembered for next time"


def test_a_model_is_not_put_to_work_untried(client):
    assert client.put("/setup/reader", json={"provider": "ollama"}).status_code == 400
    assert discovery.LLM_PROVIDER == "anthropic"


def test_a_key_stops_a_model_that_was_on_its_way(client, pretend, monkeypatch):
    monkeypatch.setattr(discovery, "try_key", lambda: "claude-opus-5")
    pretend.models = [SMALL]
    pretend.slow = 5.0
    client.post("/local")
    assert client.get("/setup").json()["preparing"]
    client.put("/setup/key", json={"key": "sk-ant-api03-" + "a" * 40})
    assert finished(client)["job"]["status"] == "cancelled"
    assert discovery.LLM_PROVIDER == "anthropic"


def test_a_local_name_never_reaches_claude(monkeypatch):
    """LLM_MODEL held either kind, so a church that came back would have asked Claude for a llama."""
    monkeypatch.setattr(ollama, "MODEL", None)
    monkeypatch.setattr(discovery, "LLM_MODEL", "llama3.1")
    assert discovery.claude_model() == "claude-opus-5" and discovery.local_model() == "llama3.1"
    monkeypatch.setattr(discovery, "LLM_MODEL", "claude-sonnet-5")
    assert discovery.claude_model() == "claude-sonnet-5" and "claude" not in discovery.local_model()


# --- the readiness panel -------------------------------------------------------------------------------

def test_the_panel_says_what_is_missing_and_where_to_fix_it(client, pretend, monkeypatch):
    monkeypatch.setattr(discovery, "LLM_PROVIDER", "ollama")
    said = health._llm()
    assert not said.ok and "Momenten zoeken" in said.detail and "config.env" not in said.detail
    pretend.models = [SMALL]
    assert health._llm().ok


def test_an_ollama_that_is_only_closed_is_not_a_problem(client, nobody_home, monkeypatch):
    monkeypatch.setattr(discovery, "LLM_PROVIDER", "ollama")
    assert not health._llm().ok
    monkeypatch.setattr(ollama, "installed", lambda: Path("/ergens/ollama"))
    assert health._llm().ok
