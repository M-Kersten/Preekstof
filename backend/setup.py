"""The first five minutes: what a church fills in before the app can do anything.

Until now the API key went into config.env with Notepad and the church details were behind a
menu nobody knew to open. That is the wall most willing churches would fail at, and they
would fail at it quietly: nobody hears about the volunteer who closed the window again.

So the app asks. This module holds what it needs to know to decide whether it still has to,
writes the answers where the rest of the app already looks for them, and remembers that the
question has been dealt with.

Two things are deliberate. The key is written to config.env *and* put into the running
process, so it works without restarting. And it is never read back out over the API: the
interface is told whether there is one, never which.

Who does the reading is asked here as well: Claude, or a model on this computer (ollama.py).
That answer goes the same way as the key, so neither of them needs Notepad or a restart.
"""

import os
import re
from pathlib import Path

from pydantic import BaseModel

from . import brands, discovery, ollama
from . import places
from .models import OWN_TEMPLATES, write_atomic

CONFIG = places.CONFIG
STATE = OWN_TEMPLATES / "setup.json"

# A church that does not publish on kerkdienstgemist uploads its files by hand, which is a
# perfectly ordinary way to use this. Saying so once is the difference between a setting
# left empty and a step somebody is stuck on.
class Setup(BaseModel):
    done: bool = False  # the volunteer walked through the steps, whatever they filled in
    skippedStation: bool = False


class SetupState(BaseModel):
    """What the interface needs to decide whether to show the welcome or the app."""

    done: bool
    version: str
    provider: str
    hasKey: bool  # there is something to talk to; always so with a model on this computer
    claudeKey: bool  # a key of Claude is on this computer, whoever does the reading
    churchName: str
    station: str
    skippedStation: bool


def load() -> Setup:
    if not STATE.is_file():
        return Setup()
    try:
        return Setup.model_validate_json(STATE.read_text(encoding="utf-8"))
    except Exception:  # noqa: BLE001  a damaged file means the welcome shows again, which is safe
        return Setup()


def save(setup: Setup) -> Setup:
    STATE.parent.mkdir(parents=True, exist_ok=True)
    write_atomic(STATE, setup.model_dump_json(indent=2))
    return setup


def has_key() -> bool:
    """Is there something to talk to? Ollama runs on this machine and needs no key at all."""
    if discovery.local():
        return True
    return claude_key()


def claude_key() -> bool:
    return bool(os.environ.get("ANTHROPIC_API_KEY") or os.environ.get("ANTHROPIC_AUTH_TOKEN"))


def state() -> SetupState:
    from .version import full

    church = brands.active().church
    setup = load()
    return SetupState(
        done=setup.done, version=full(), provider=discovery.LLM_PROVIDER, hasKey=has_key(),
        claudeKey=claude_key(),
        churchName=church.churchName.strip(), station=church.kerkdienstgemistStation.strip(),
        skippedStation=setup.skippedStation,
    )


# The name a brand carries before anybody has answered. It is the value the app ships
# with, so it means "nobody has filled this in", not "this church is called that". Without
# this, a fresh install would count as answered and put Example Church on the end screen of
# every clip the church posts.
UNANSWERED = "example church"


def what_is_missing() -> list[str]:
    """The steps still open, in the order the welcome asks them. Empty means ready."""
    now = state()
    missing = []
    if not now.hasKey:
        missing.append("key")
    if not now.churchName or now.churchName.lower() == UNANSWERED:
        missing.append("church")
    if not now.station and not now.skippedStation:
        missing.append("station")
    return missing


# --- the key --------------------------------------------------------------------------

# Anthropic's keys start like this. Checked only to catch the obvious paste of the wrong
# thing; the real answer comes from asking the API, which is what the welcome does next.
KEY_SHAPE = re.compile(r"^sk-ant-[A-Za-z0-9_\-]{20,}$")


def looks_like_a_key(key: str) -> bool:
    return bool(KEY_SHAPE.match(key.strip()))


def remember_line(name: str, value: str) -> None:
    """Put one setting in config.env and in this process, so it counts straight away.

    Everything else in config.env is left exactly as it was, comments and all: a church that
    has been tuning settings should not lose them to the welcome screen.
    """
    line = f"{name}={value}"
    if CONFIG.is_file():
        text = CONFIG.read_text(encoding="utf-8")
        there = re.compile(rf"^[ \t]*{re.escape(name)}[ \t]*=.*$", re.MULTILINE)
        updated = there.sub(lambda _: line, text) if there.search(text) else \
            text.rstrip("\n") + f"\n\n# Ingevuld in de app.\n{line}\n"
    else:
        updated = f"# Preekstof settings.\n{line}\n"
    write_atomic(CONFIG, updated)
    if value:
        os.environ[name] = value
    else:
        os.environ.pop(name, None)


def remember_key(key: str) -> None:
    key = key.strip()
    if not key or "\n" in key or "\r" in key:
        raise ValueError("Dat is geen sleutel.")
    # The app reads this at the moment it calls the API, so it takes effect without a restart.
    remember_line("ANTHROPIC_API_KEY", key)


def forget_key() -> None:
    """Take the key back out of config.env and out of this process."""
    if CONFIG.is_file():
        remember_line("ANTHROPIC_API_KEY", "")
    os.environ.pop("ANTHROPIC_API_KEY", None)


# --- who does the reading ----------------------------------------------------------------

def read_with(provider: str, model: str = "") -> None:
    """Claude or a model on this computer, from the next question on.

    The key stays where it is when a church goes local, and the model stays on the disk when
    it goes back, so changing your mind costs a click.
    """
    if provider not in discovery.PROVIDERS:
        raise ValueError("Kies Claude of een model op deze computer.")
    if provider == "ollama" and model:
        remember_line("OLLAMA_MODEL", model)
        ollama.MODEL = model
    remember_line("LLM_PROVIDER", provider)
    discovery.LLM_PROVIDER = provider


# --- the church ------------------------------------------------------------------------

def remember_church(name: str | None = None, station: str | None = None,
                    times: list[str] | None = None, instagram: str | None = None) -> None:
    """Put what the welcome asked into the active brand, where the rest of the app reads it."""
    brand = brands.active()
    if name is not None:
        brand.church.churchName = name.strip()
    if station is not None:
        brand.church.kerkdienstgemistStation = station.strip()
    if times is not None:
        brand.church.serviceTimes = [t.strip() for t in times if t.strip()]
    if instagram is not None:
        brand.church.instagram = instagram.strip()
    brands.save(brand)


def finish(skipped_station: bool | None = None) -> Setup:
    setup = load()
    setup.done = True
    if skipped_station is not None:
        setup.skippedStation = skipped_station
    return save(setup)


def reopen() -> Setup:
    """Show the welcome again. The church details already filled in are left alone."""
    return save(Setup(done=False, skippedStation=load().skippedStation))
