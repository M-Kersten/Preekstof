"""Checks the interface shows so the user knows the app can do its work."""

import os
import shutil
import subprocess
import uuid
from pathlib import Path

from pydantic import BaseModel

from . import discovery, mac, ollama, speed, storage, transcription, version, vision
from .models import DATA_DIR, OWN_TEMPLATES, PROJECTS_DIR, ROOT, SERVICES_DIR
from .transcription import MODEL_SIZE


class Check(BaseModel):
    name: str
    ok: bool
    detail: str


def _ffmpeg() -> Check:
    binary = shutil.which("ffmpeg")
    if not binary:
        tools = ROOT / "tools" / "ffmpeg"
        binary = next((str(p) for p in (tools / "ffmpeg.exe", tools / "ffmpeg") if p.is_file()), None)
    if not binary:
        return Check(name="FFmpeg", ok=False,
                     detail="Niet gevonden. Sluit de app en start opnieuw met start.bat of start.command; FFmpeg wordt dan opgehaald.")
    try:
        first = subprocess.run([binary, "-version"], capture_output=True, text=True, timeout=15).stdout.splitlines()[0]
        version = first.split(" ")[2] if len(first.split(" ")) > 2 else "onbekend"
    except Exception:  # noqa: BLE001
        return Check(name="FFmpeg", ok=False, detail="Gevonden, maar de versie kon niet gelezen worden.")
    return Check(name="FFmpeg", ok=True, detail=f"versie {version}")


def _whisper() -> Check:
    on_gpu = transcription.engine() == transcription.MLX
    downloaded = transcription.model_present(MODEL_SIZE)
    # Worth naming: the Mac's graphics chip is several times the processor at this, and a
    # laptop that could be using it and is not is the sort of thing you want to be told.
    where = "op de grafische chip" if on_gpu else "op de processor"
    fetching = transcription.PREFETCH
    if not downloaded and fetching["busy"] and fetching["message"]:
        return Check(name="Spraakmodel", ok=True, detail=f"{MODEL_SIZE} {where}. {fetching['message']}")
    if not downloaded:
        return Check(name="Spraakmodel", ok=True,
                     detail=f"{MODEL_SIZE} {where}, wordt bij de eerste keer uitschrijven gedownload")
    if not on_gpu and mac.apple_silicon():
        return Check(name="Spraakmodel", ok=True,
                     detail=f"{MODEL_SIZE} op de processor. Deze Mac kan het op de grafische chip, "
                            "wat een stuk sneller is: installeer backend/requirements-mac.txt.")
    return Check(name="Spraakmodel", ok=True, detail=f"{MODEL_SIZE} {where}, klaar voor gebruik")


def _speed() -> Check:
    """How long a service takes on this computer.

    The most common pilot failure is a computer that is too slow and an expectation nobody
    set. A church that reads this before the first upload can decide to use a different
    machine; one that finds out on Sunday afternoon has already stopped using the app.
    """
    said = speed.sentence(transcription.engine(), MODEL_SIZE)
    rate = speed.known(transcription.engine(), MODEL_SIZE)
    # Two hours for one service is not broken, it is unusable, and it should not be green.
    workable = rate is None or rate.minutes_for() <= 120
    return Check(name="Snelheid", ok=workable, detail=said if workable else
                 said + " Dat is te lang om vol te houden. Een computer met een snellere "
                        "processor, of een Mac met mlx-whisper, scheelt hier het meest.")


def _tracking() -> Check:
    """Following the speaker. The face model ships with us; the person model is fetched."""
    if not vision.FACE_MODEL.is_file():
        return Check(name="Spreker volgen", ok=False,
                     detail=f"Het bestand vision/{vision.FACE_MODEL.name} ontbreekt. Haal de app "
                            "opnieuw op; kaderen met de hand werkt intussen gewoon.")
    if vision.PERSON_MODEL.is_file():
        return Check(name="Spreker volgen", ok=True, detail="gezichten en personen, klaar voor gebruik")
    return Check(name="Spreker volgen", ok=True,
                 detail="het personenmodel wordt bij de eerste keer volgen opgehaald (9 MB)")


def _llm() -> Check:
    name = "Momenten zoeken"
    if discovery.local():
        model = discovery.local_model()
        there = ollama.tags()
        where = ollama.elsewhere() or "deze computer"
        if there is None and ollama.elsewhere():
            return Check(name=name, ok=False, detail=f"Ollama antwoordt niet op {ollama.URL}. Zet het aan op die computer.")
        if there is None and ollama.installed() is None:
            return Check(name=name, ok=False, detail="Ollama staat niet op deze computer. Zet het erop onder "
                                                     "Instellingen, bij Momenten zoeken, of kies daar Claude.")
        if there is None:  # it is started by itself when there is something to read
            return Check(name=name, ok=True, detail=f"{model} op deze computer. Ollama gaat aan zodra je zoekt.")
        if not ollama.has(model, there):
            return Check(name=name, ok=False, detail=f"Het model {model} staat niet op {where}. Haal het op "
                                                     "onder Instellingen, bij Momenten zoeken.")
        return Check(name=name, ok=True, detail=f"{model} op {where}, klaar voor gebruik")
    if os.environ.get("ANTHROPIC_API_KEY") or os.environ.get("ANTHROPIC_AUTH_TOKEN"):
        return Check(name=name, ok=True, detail=f"Claude ({discovery.claude_model()})")
    return Check(name=name, ok=False,
                 detail="Er is nog geen sleutel van Claude. Vul hem in onder Instellingen, bij Momenten zoeken.")


def _disk() -> Check:
    # Where the recordings go, which is not where the app is: see places.py.
    free_gb = shutil.disk_usage(DATA_DIR if DATA_DIR.is_dir() else Path.home()).free / 1e9
    if free_gb >= 3:
        return Check(name="Schijfruimte", ok=True, detail=f"{free_gb:.0f} GB vrij")
    try:
        recoverable = storage.survey()["usedMb"] / 1000
    except Exception:  # noqa: BLE001
        recoverable = 0.0
    advice = (f" Onder Opruimen staat {recoverable:.1f} GB aan opnames en werkbestanden klaar om weg te gooien."
              if recoverable >= 0.5 else "")
    return Check(name="Schijfruimte", ok=False,
                 detail=f"Nog maar {free_gb:.1f} GB vrij. Een dienst van anderhalf uur heeft al gauw "
                        f"enkele GB nodig.{advice}")


def _folders() -> Check:
    problems = []
    for directory in (PROJECTS_DIR, SERVICES_DIR, OWN_TEMPLATES):
        try:
            directory.mkdir(parents=True, exist_ok=True)
            # A name of its own per call: the panel and a report can ask at the same moment,
            # and with one shared name the first to finish took the other's file away and
            # the second reported the folder as unwritable.
            probe = directory / f".schrijftest-{os.getpid()}-{uuid.uuid4().hex[:8]}"
            probe.write_text("ok", encoding="utf-8")
            probe.unlink(missing_ok=True)
        except OSError:
            problems.append(directory.name)
    return Check(name="Mappen", ok=not problems, detail="Alles beschrijfbaar" if not problems
                 else f"Kan niet schrijven in: {', '.join(problems)}")


def report() -> dict:
    checks = [_ffmpeg(), _whisper(), _speed(), _tracking(), _llm(), _disk(), _folders()]
    # The version rides along with the checks because this is the panel somebody already
    # opens when something is wrong, and it is the first thing a support call asks for.
    return {"ok": all(c.ok for c in checks), "version": version.full(), "build": version.BUILD,
            "checks": [c.model_dump() for c in checks]}
