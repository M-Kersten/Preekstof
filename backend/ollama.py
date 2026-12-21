"""A model on the church's own computer, through Ollama.

For the church that wants no sermon to leave the building. Setting that up used to be a line
in config.env and a program from somewhere else, which meant it was only there for people
who did not need help. So the app does the steps: it says whether this computer is up to it
(machine.py), fetches Ollama's own installer and starts it, fetches the model, tries it once
and only then hands it the work.

What this deliberately is not: something that installs itself in silence. Ollama is another
company's program, it takes gigabytes and it starts along with the computer from then on.
Somebody presses for that, and on Windows sees the installer's own window.

Two things about talking to it are not obvious.

It makes room for four thousand tokens unless told otherwise, on any computer without a very
heavy graphics card (docs.ollama.com/context-length), and refuses a question that is longer. A
sermon is around twenty thousand. So every question says how much room it needs (room_for).

And it answers when it is finished, which on a processor takes half an hour. The wait looks
up every half second whether somebody pressed stop; hanging up is how Ollama is told to quit.
"""

import http.client
import json
import os
import platform
import select
import shutil
import subprocess
import threading
import time
import urllib.error
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from pathlib import Path
from urllib.parse import urlsplit

from . import machine, places, room, settings, updates
from .jobs import Estimator

URL = settings.text("OLLAMA_URL", "http://localhost:11434").rstrip("/")
MODEL = settings.text("OLLAMA_MODEL") or None  # what somebody chose; otherwise what suits the machine

# Ollama's own addresses for the newest version. They lead to its releases on GitHub.
WINDOWS_SETUP = "https://ollama.com/download/OllamaSetup.exe"
MAC_APP = "https://ollama.com/download/Ollama-darwin.zip"
BY_HAND = "https://ollama.com/download"
LINUX_COMMAND = "curl -fsSL https://ollama.com/install.sh | sh"

# What Ollama takes on the disk besides the models. Their Windows page asks for four
# gigabytes; the others get the same number rather than a guess of their own.
PROGRAM_BYTES = 4_000_000_000

ANSWER_TOKENS = 4096  # what an answer may take; the longest here is a few hundred words
STEP = 8192  # room is asked for in steps, since every other amount makes Ollama load the model anew
SERMON_ROOM = 4 * STEP  # what a whole sermon comes to, so the trial finds out whether that fits

LONGEST_WAIT = 3600.0  # one question, on a processor; after an hour this computer is not going to do it
INSTALL_WAIT = 1800.0  # somebody has to click through the installer, and may be getting coffee
WAKE_WAIT = 60.0

Tell = Callable[[float, str], None]
Stop = Callable[[], None]


class Trouble(RuntimeError):
    """Why it did not work, in words for whoever is looking at the screen."""

    def __init__(self, said: str, again: bool = False):
        super().__init__(said)
        self.again = again  # worth trying once more: it was busy, or fell over


# --- talking to it ---------------------------------------------------------------------


def _connect(timeout: float) -> tuple[http.client.HTTPConnection, str]:
    """A connection of our own rather than urlopen, because the wait has to be able to look up.

    localhost is tried as 127.0.0.1, which is where Ollama listens. Windows tries the other
    localhost first and takes two seconds to give up on it.
    """
    at = urlsplit(URL if "//" in URL else f"//{URL}")
    host = "127.0.0.1" if at.hostname in (None, "localhost") else at.hostname
    secure = at.scheme == "https"
    kind = http.client.HTTPSConnection if secure else http.client.HTTPConnection
    return kind(host, at.port or (443 if secure else 11434), timeout=timeout), at.path.rstrip("/")


def _refused(status: int, body: bytes, model: str) -> Trouble:
    try:
        said = str(json.loads(body).get("error") or "")
    except (ValueError, AttributeError):
        said = ""
    said = said or body.decode("utf-8", "replace").strip()[:200]
    if status == 404 and "model" in said:
        return Trouble(f"Het model {model} staat niet op deze computer. Haal het op onder Instellingen, "
                       "bij Momenten zoeken.")
    if "context length" in said:  # a model of their own choice, with less room than a sermon takes
        return Trouble(f"De preek is langer dan {model} in één keer kan lezen. Kies een ander model, of zet "
                       "LLM_PASSAGE_MINUTES in config.env lager.")
    if "memory" in said:
        return Trouble(f"Er is te weinig geheugen vrij voor {model}. Sluit andere programma's en probeer het "
                       f"opnieuw. Ollama zegt: {said}")
    return Trouble(f"Ollama gaf een fout ({status}): {said}", again=status >= 500)


def tags(timeout: float = 1.0) -> list[str] | None:
    """The models that are on this computer, or None when Ollama does not answer."""
    connection, path = _connect(timeout)
    try:
        connection.request("GET", f"{path}/api/tags")
        answer = connection.getresponse()
        if answer.status != 200:
            return None
        return [str(m.get("name") or "") for m in json.loads(answer.read()).get("models") or []]
    except (OSError, ValueError, AttributeError, http.client.HTTPException):
        return None
    finally:
        connection.close()


def has(model: str, there: list[str]) -> bool:
    """gemma4 and gemma4:latest are the same model to Ollama, so they are here."""
    def whole(name: str) -> str:
        return name if ":" in name else f"{name}:latest"

    return whole(model) in {whole(name) for name in there}


def tokens(text: str) -> int:
    """How many tokens this is at most. Counted, not divided by four.

    Every line of a transcript opens with two time stamps, and a model reads those a digit
    at a time: a stretch of short sentences came to one and a half characters per token,
    against almost three for ordinary ones. Set against the tokenizers of Gemma and Qwen
    this came out between thirteen and thirty percent high, which is the right side.
    """
    marks = sum(1 for c in text if not (c.isalpha() or c.isspace()))
    return int((marks + text.count("\n") + (len(text) - marks) / 3) * 1.1)


def room_for(text: str) -> int:
    """How much the model has to be able to hold for this question and its answer."""
    needed = tokens(text) + ANSWER_TOKENS
    return -(-needed // STEP) * STEP


_here = threading.local()


@contextmanager
def stoppable(check: Stop | None) -> Iterator[None]:
    """Within this, a question to the model is dropped as soon as `check` raises."""
    before = getattr(_here, "check", None)
    _here.check = check
    try:
        yield
    finally:
        _here.check = before


def _wait(connection: http.client.HTTPConnection, seconds: float) -> None:
    """Until the answer starts coming in, looking up every half second."""
    check = getattr(_here, "check", None)
    until = time.monotonic() + seconds
    while not select.select([connection.sock], [], [], 0.5)[0]:
        if check:
            check()
        if time.monotonic() > until:
            raise TimeoutError


def chat(model: str, system: str, user: str, schema: dict, holds: int | None = None,
         seconds: float = LONGEST_WAIT) -> str:
    """One question, answered in the shape of `schema`. Raises Trouble with a readable reason."""
    question = {
        "model": model,
        "stream": False,
        # Thinking out loud first would double the wait on a computer that is slow already,
        # and the answer is held to the schema either way.
        "think": False,
        "format": schema,
        "options": {"num_ctx": holds or room_for(system + user + json.dumps(schema)),
                    "num_predict": ANSWER_TOKENS},
        "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
    }
    status, body = _post("/api/chat", question, seconds)
    if status == 400 and b"think" in body:  # a model that has no say in it
        question.pop("think")
        status, body = _post("/api/chat", question, seconds)
    if status != 200:
        raise _refused(status, body, model)
    try:
        said = json.loads(body)
        text = str(said["message"]["content"])
    except (ValueError, KeyError, TypeError) as exc:
        raise Trouble("Ollama gaf een antwoord dat niet te lezen was.", again=True) from exc
    if said.get("done_reason") == "length":
        raise Trouble(f"Het antwoord van {model} werd afgekapt voordat het af was.", again=True)
    return text


def _post(where: str, question: dict, seconds: float) -> tuple[int, bytes]:
    connection, path = _connect(30)
    try:
        connection.request("POST", path + where, json.dumps(question).encode("utf-8"),
                           {"content-type": "application/json"})
        _wait(connection, seconds)
        answer = connection.getresponse()
        return answer.status, answer.read()
    except TimeoutError as exc:
        raise Trouble("Het model op deze computer was na een uur nog niet klaar. Deze computer is er te traag "
                      "voor. Kies Claude onder Instellingen, bij Momenten zoeken.") from exc
    except (OSError, http.client.HTTPException) as exc:
        raise Trouble(f"Ollama antwoordde niet op {URL}.", again=True) from exc
    finally:
        connection.close()


# --- the program itself ----------------------------------------------------------------


def elsewhere() -> str:
    """The name of the other computer, when OLLAMA_URL points at one."""
    host = urlsplit(URL if "//" in URL else f"//{URL}").hostname or ""
    return "" if host in ("", "localhost", "127.0.0.1", "::1") else host


def installed() -> Path | None:
    """Where Ollama is on this computer, running or not."""
    system = platform.system()
    if system == "Windows":
        folder = Path(os.environ.get("LOCALAPPDATA") or Path.home() / "AppData" / "Local") / "Programs" / "Ollama"
        places_to_look = [folder / "ollama app.exe", folder / "ollama.exe"]
    elif system == "Darwin":
        places_to_look = [Path("/Applications/Ollama.app"), Path.home() / "Applications" / "Ollama.app"]
    else:
        places_to_look = []
    found = next((p for p in places_to_look if p.exists()), None)
    on_path = shutil.which("ollama")
    return found or (Path(on_path) if on_path else None)


def can_install() -> bool:
    """Linux is left to its owner: the script there asks for root, and this app should not."""
    return platform.system() in ("Windows", "Darwin") and not elsewhere()


def _launch(program: Path) -> None:
    if program.suffix == ".app":
        subprocess.run(["/usr/bin/open", str(program)], check=True, capture_output=True, timeout=60)
        return
    command = [str(program)] if program.name == "ollama app.exe" else [str(program), "serve"]
    subprocess.Popen(command, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                     start_new_session=True)


def _until_awake(seconds: float, should_stop: Stop | None, given_up: Callable[[], bool] = lambda: False) -> bool:
    until = time.monotonic() + seconds
    while time.monotonic() < until:
        if should_stop:
            should_stop()
        if tags() is not None:
            return True
        if given_up():
            return False
        time.sleep(0.5)
    return False


def start(should_stop: Stop | None = None) -> None:
    """Start the Ollama that is already here, and wait until it answers."""
    program = installed()
    if program is None:
        raise Trouble(f"Ollama staat niet op deze computer. Haal het op via {BY_HAND}.")
    try:
        _launch(program)
    except (OSError, subprocess.SubprocessError) as exc:
        raise Trouble("Ollama wilde niet starten. Open het zelf en probeer het opnieuw.") from exc
    if not _until_awake(WAKE_WAIT, should_stop):
        raise Trouble("Ollama is gestart, maar geeft nog geen antwoord. Open het zelf en probeer het opnieuw.")


def _signed(program: Path) -> bool:
    """Does the maker's signature still hold? A half or tampered download is not started.

    It came over https from Ollama's own address, so when the check itself cannot run there
    is no reason to stop.
    """
    if program.suffix == ".app":
        command = ["/usr/bin/codesign", "--verify", "--deep", "--strict", str(program)]
    else:
        quoted = str(program).replace("'", "''")
        command = ["powershell", "-NoProfile", "-NonInteractive", "-Command",
                   f"if ((Get-AuthenticodeSignature -LiteralPath '{quoted}').Status -ne 'Valid') {{ exit 7 }}"]
    try:
        code = subprocess.run(command, capture_output=True, timeout=180).returncode
    except (OSError, subprocess.SubprocessError):
        return True
    return code == 0 if program.suffix == ".app" else code != 7


def install(tell: Tell, should_stop: Stop | None = None) -> None:
    """Fetch Ollama's own installer, start it, and wait until Ollama answers."""
    folder = places.DATA / "ollama-ophalen"
    shutil.rmtree(folder, ignore_errors=True)
    folder.mkdir(parents=True, exist_ok=True)
    windows = platform.system() == "Windows"
    fetched = folder / ("OllamaSetup.exe" if windows else "Ollama.zip")
    try:
        updates.fetch(updates.Asset(name=fetched.name, url=WINDOWS_SETUP if windows else MAC_APP), fetched,
                      tell, should_stop, what="Ollama")
        if windows:
            _install_on_windows(fetched, tell, should_stop)
        else:
            _install_on_mac(fetched, folder, tell, should_stop)
    except (urllib.error.URLError, updates.UpdateError, http.client.HTTPException, TimeoutError) as exc:
        raise Trouble(f"Ollama kon niet opgehaald worden. Probeer het later opnieuw, of haal het zelf op via "
                      f"{BY_HAND}.") from exc
    except (OSError, subprocess.SubprocessError) as exc:
        raise Trouble(f"Ollama kon niet geïnstalleerd worden ({exc}). Doe het zelf via {BY_HAND} en kom hier "
                      "terug.") from exc
    finally:
        shutil.rmtree(folder, ignore_errors=True)


NOT_SIGNED = f"De download van Ollama klopt niet en is niet gestart. Haal het zelf op via {BY_HAND}."


def _install_on_windows(setup: Path, tell: Tell, should_stop: Stop | None) -> None:
    if not _signed(setup):
        raise Trouble(NOT_SIGNED)
    tell(0.95, "Er staat een venster van Ollama open. Klik daar op Install, dan gaat het hier vanzelf verder")
    running = subprocess.Popen([str(setup)])
    if _until_awake(INSTALL_WAIT, should_stop, given_up=lambda: running.poll() is not None):
        return
    # The installer has closed. It starts Ollama itself, which takes a moment; and somebody
    # who clicked it away has not installed anything.
    if installed() is None:
        raise Trouble("Het installeren van Ollama is niet afgemaakt. Probeer het opnieuw wanneer het uitkomt.")
    if not _until_awake(15, should_stop):
        start(should_stop)


def _install_on_mac(archive: Path, folder: Path, tell: Tell, should_stop: Stop | None) -> None:
    tell(0.92, "Ollama wordt in Programma's gezet")
    subprocess.run(["/usr/bin/ditto", "-x", "-k", str(archive), str(folder)], check=True,
                   capture_output=True, timeout=300)
    fresh = folder / "Ollama.app"
    if not fresh.is_dir() or not _signed(fresh):
        raise Trouble(NOT_SIGNED)
    # Programma's is open to whoever manages the Mac. Anybody else has a folder of their own.
    shared = Path("/Applications")
    home = shared if os.access(shared, os.W_OK) else Path.home() / "Applications"
    home.mkdir(parents=True, exist_ok=True)
    target = home / "Ollama.app"
    if not target.exists():
        shutil.move(str(fresh), str(target))
    tell(0.96, "Ollama wordt gestart. Vraagt het om je wachtwoord voor de opdracht ollama, dan mag je dat overslaan")
    start(should_stop)


# --- the model -------------------------------------------------------------------------


def pull(model: str, tell: Tell, should_stop: Stop | None = None) -> None:
    """Fetch the model. What was already in stays, so stopping costs nothing but the rest."""
    expected = machine.SIZES.get(model, 0)
    clock = Estimator()
    sizes: dict[str, tuple[int, int]] = {}
    connection, path = _connect(120)
    try:
        connection.request("POST", f"{path}/api/pull", json.dumps({"model": model}).encode("utf-8"),
                           {"content-type": "application/json"})
        answer = connection.getresponse()
        if answer.status != 200:
            raise _refused(answer.status, answer.read(), model)
        finished = False
        while line := answer.readline():
            if should_stop:
                should_stop()
            said = json.loads(line)
            if said.get("error"):
                raise Trouble(f"Het model {model} kon niet opgehaald worden. Ollama zegt: {said['error']}")
            finished = finished or said.get("status") == "success"
            if said.get("digest") and said.get("total"):
                sizes[said["digest"]] = (int(said.get("completed") or 0), int(said["total"]))
                got = sum(done for done, _ in sizes.values())
                total = max(expected, sum(size for _, size in sizes.values()))
                share = min(1.0, got / total)
                tell(0.98 * share, clock.note(share, f"Het model wordt opgehaald · {room.gb(got)} van {room.gb(total)}"))
            elif not finished and sizes:
                tell(0.99, "Het model wordt gecontroleerd")
        if not finished:
            raise Trouble("Het ophalen van het model stopte halverwege. Probeer het opnieuw; wat er al is, blijft.")
    except (OSError, ValueError, http.client.HTTPException) as exc:
        raise Trouble("Het ophalen van het model stopte halverwege. Staat het internet aan? Probeer het opnieuw; "
                      "wat er al is, blijft.") from exc
    finally:
        connection.close()


# --- all of it, in order ---------------------------------------------------------------


def needs(model: str, there: list[str] | None) -> int:
    """How much disk the steps still ahead will take."""
    model_bytes = 0 if there is not None and has(model, there) else machine.SIZES.get(model, 5_000_000_000)
    return model_bytes + (PROGRAM_BYTES if there is None and installed() is None else 0)


def verdict(model: str) -> machine.Verdict:
    other = elsewhere()
    if other:
        return machine.Verdict("good", f"Het model draait op een andere computer ({other}), dus deze hoeft er "
                                       "niet zwaar voor te zijn.")
    if model not in machine.SIZES:  # their own pick, so the sums made for ours do not hold
        return machine.Verdict("slow", f"In config.env staat {model}. Of deze computer dat aankan, blijkt uit de "
                                       "proef aan het eind.", model)
    return machine.judge(machine.look())


def state(model: str) -> dict:
    """What the window shows: can it, what is here already, and what is still to come."""
    judged = verdict(model)
    there = tags()
    program = "running" if there is not None else ("stopped" if installed() else "missing")
    if elsewhere() and program == "missing":
        program = "away"  # it belongs on the other computer, so nothing to install here
    needed = needs(model, there)
    return {
        "level": judged.level, "says": judged.says, "program": program,
        "model": model, "modelGb": room.gb(machine.SIZES[model]) if model in machine.SIZES else "",
        "present": there is not None and has(model, there),
        "canInstall": can_install(), "command": LINUX_COMMAND if platform.system() == "Linux" else "",
        "link": BY_HAND, "needs": room.gb(needed) if needed else "", "free": room.gb(room.free_bytes(Path.home())),
    }


def prepare(model: str, tell: Tell, should_stop: Stop | None = None,
            new_phase: Callable[[], None] = lambda: None) -> None:
    """Whatever is still missing, in order: the program, the model, and proof that it answers."""
    there = tags()
    needed = needs(model, there)
    if needed:
        room.check(needed, "Een model op deze computer", Path.home())
    begin = 0.0
    if there is None:
        if elsewhere():
            raise Trouble(f"Ollama antwoordt niet op {URL}. Zet het aan op die computer en probeer het opnieuw.")
        if installed():
            tell(0.0, "Ollama wordt gestart")
            start(should_stop)
        elif can_install():
            begin = 0.25
            install(lambda share, said: tell(begin * share, said), should_stop)
        else:
            raise Trouble(f"Ollama staat nog niet op deze computer. Installeer het via {BY_HAND} en kom hier terug.")
        there = tags(timeout=5.0) or []
    if not has(model, there):
        tell(begin, "Het model wordt opgehaald")
        new_phase()
        pull(model, lambda share, said: tell(begin + (0.95 - begin) * share, said), should_stop)
    tell(0.95, "Het model wordt uitgeprobeerd")
    new_phase()
    with stoppable(should_stop):
        try_out(model)


def try_out(model: str) -> None:
    """One small question, with room for a whole sermon: a computer that cannot hold that says so now."""
    schema = {"type": "object", "properties": {"antwoord": {"type": "string"}}, "required": ["antwoord"]}
    said = chat(model, "Antwoord in één woord, in het Nederlands.", "Zeg: ja", schema, holds=SERMON_ROOM)
    try:
        json.loads(said)["antwoord"]
    except (ValueError, KeyError, TypeError) as exc:
        raise Trouble(f"{model} gaf geen bruikbaar antwoord. Probeer het opnieuw.") from exc


def awake_or_say_why(model: str) -> None:
    """Before a search: Ollama answers and the model is there. One that was closed is started."""
    there = tags()
    if there is None:
        if elsewhere():
            raise Trouble(f"Ollama antwoordt niet op {URL}. Zet het aan op die computer en probeer het opnieuw.")
        if installed() is None:
            raise Trouble("Ollama staat niet meer op deze computer. Zet het terug onder Instellingen, bij "
                          "Momenten zoeken, of kies daar Claude.")
        start()
        there = tags(timeout=5.0) or []
    if not has(model, there):
        raise Trouble(f"Het model {model} staat niet op deze computer. Haal het op onder Instellingen, bij "
                      "Momenten zoeken.")
