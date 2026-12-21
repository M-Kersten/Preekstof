"""Preekstof API. Run from the repository root:

    uvicorn backend.main:app --reload --port 8000
"""

import os
import shutil
import statistics
import time
from pathlib import Path
from typing import Literal

import traceback

from fastapi import Body, FastAPI, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from starlette.background import BackgroundTask
from fastapi.staticfiles import StaticFiles

from contextlib import asynccontextmanager
from datetime import datetime, timezone

from . import certificates

# Before anything opens an https address: on a Mac, macOS checks certificates, as it does
# for Safari (certificates.py).
certificates.make_sure()

from . import brands, clips, cover, diagnose, discovery, fetch, fonts, formats, health, hooks, house, lifecycle, look, journal, kerkdienstgemist, music, ollama, outro, polish, posts, renderer, room, selftest, settings, setup, speed, storage, structure, tracking, transcription, updates, version, wordlearn
from .jobs import Cancelled, Estimator, Job, JobManager
from .models import (DATA_DIR, OWN_TEMPLATES, ROOT, SERVICES_DIR, TEMPLATES_DIR, ChurchInfo, ClipCandidate, ClipOrigin, CropWindow, Enhance, Hook, MusicSettings, ProcessedClip, Project, ShareSettings, Watermark,
                     ProjectDetail, Service, ServiceDetail, Style, TimeRange, Track, Transcript, load_church_info, load_project,
                     load_service, load_service_transcript, load_transcript, new_project, new_service, project_dir,
                     recover_services, save_project, save_service, save_service_transcript, save_transcript, service_dir)
from .subtitles import write_ass

@asynccontextmanager
async def lifespan(app: FastAPI):
    transcription.load_vocabulary()  # writes templates/woordenlijst.json the first time
    stopped = recover_services()
    if stopped:
        print(f"[start] onderbroken diensten hersteld: {', '.join(stopped)}")
    # Working files and long-expired recordings go, so the disk does not fill up quietly.
    try:
        swept = storage.sweep()
        if swept:
            print(f"[start] {swept}")
    except Exception as exc:  # noqa: BLE001  cleaning up must never stop the app from starting
        print(f"[opruimen] {exc}")
    # Rebuild the end screen when templates/outro.json or church.json changed.
    try:
        outro.ensure_outro()
    except Exception as exc:  # noqa: BLE001
        print(f"[outro] {exc}")
    yield


app = FastAPI(title="Preekstof", version=version.VERSION, lifespan=lifespan)


def allowed_origins() -> list[str]:
    """Which pages may talk to this app.

    The interface is served by this same process, so it is same-origin and needs no
    permission at all. The only reason anything is allowed is the Vite dev server on 5173
    while somebody is working on the frontend.

    It used to be "*", which let any website open in the same browser read a service, fetch
    a transcript of the preaching and delete it again, on a machine where nothing asks who
    is calling. ALLOWED_ORIGINS in config.env is the way out for an unusual setup; it is not
    a thing a church ever needs to touch.
    """
    told = settings.text("ALLOWED_ORIGINS")
    if told:
        return [o.strip() for o in told.split(",") if o.strip()]
    port = settings.whole("PORT", 8000, least=1)
    here = ("localhost", "127.0.0.1")
    return [f"http://{host}:{p}" for p in (port, 5173) for host in here]


app.add_middleware(CORSMiddleware, allow_origins=allowed_origins(),
                   allow_methods=["*"], allow_headers=["*"])
jobs = JobManager()


@app.exception_handler(Exception)
async def unexpected_error(request: Request, exc: Exception):
    traceback.print_exc()
    return JSONResponse(status_code=500, content={"detail": f"Er ging iets mis in de app: {exc}"})

ALLOWED_VIDEO_EXTENSIONS = {".mp4", ".mov", ".m4v", ".mkv", ".webm", ".avi"}


def get_project(project_id: str) -> Project:
    project = load_project(project_id)
    if project is None:
        raise HTTPException(404, "Project niet gevonden")
    return project


def detail(project: Project) -> ProjectDetail:
    if project.crop is None and project.sourceInfo is not None:
        project.crop = renderer.default_crop(project.sourceInfo, project.output)
    try:
        _path, start, _length = clips.source_of(project)
        present = True
    except clips.MissingFootage:
        start, present = 0.0, False
    return ProjectDetail(**project.model_dump(), transcriptData=load_transcript(project),
                         sourceStart=start, hasFootage=present)


@app.post("/projects", response_model=ProjectDetail)
def create_project():
    """A new clip starts from the active brand: its subtitle style, logo and music."""
    project = house.dress(new_project())
    save_project(project)
    return detail(project)


@app.get("/projects/{project_id}", response_model=ProjectDetail)
def read_project(project_id: str):
    return detail(get_project(project_id))


@app.post("/projects/{project_id}/upload", response_model=ProjectDetail)
def upload_video(project_id: str, file: UploadFile):
    project = get_project(project_id)
    ext = Path(file.filename or "").suffix.lower() or ".mp4"
    if ext not in ALLOWED_VIDEO_EXTENSIONS:
        raise HTTPException(400, f"Bestandstype {ext} wordt niet ondersteund; gebruik mp4, mov, m4v, mkv of webm")
    if project.sourceVideo:
        (project_dir(project.id) / project.sourceVideo).unlink(missing_ok=True)
    target = project_dir(project.id) / f"source{ext}"
    with target.open("wb") as out:
        shutil.copyfileobj(file.file, out, length=1024 * 1024)
    try:
        info = renderer.probe(target)
    except Exception as exc:  # noqa: BLE001
        target.unlink(missing_ok=True)
        raise HTTPException(400, f"De video kan niet gelezen worden: {exc}") from exc
    project.sourceVideo = target.name
    project.sourceInfo = info
    project.crop = renderer.default_crop(info, project.output)
    save_project(project)
    return detail(project)


@app.get("/projects/{project_id}/source")
def read_source(project_id: str):
    """The footage behind this clip.

    For a clip cut from a service that is the whole recording; the interface skips to
    `sourceStart` and stops at the end of the range. Range requests keep that cheap.
    """
    project = get_project(project_id)
    try:
        path, _start, _length = clips.source_of(project)
    except clips.MissingFootage as exc:
        raise HTTPException(404, str(exc)) from exc
    return FileResponse(path)


# What each phase of writing out the speech is called, for the person watching the bar.
SPEECH_PHASE = {
    transcription.AUDIO: "Geluid wordt uit de video gehaald",
    transcription.MODEL: "Het spraakmodel wordt geladen",
    transcription.TEXT: "Gesproken tekst wordt uitgeschreven",
}


def transcribe_key(project_id: str) -> str:
    """Transcribing and rendering never overlap, but they report progress separately."""
    return f"{project_id}:transcribe"


@app.post("/projects/{project_id}/transcribe")
def transcribe_project(project_id: str):
    """Start writing out the speech. Follow it with GET /projects/{id}/transcribe-status."""
    project = get_project(project_id)
    if not project.sourceInfo:
        raise HTTPException(400, "Upload eerst een video")
    if not project.sourceInfo.hasAudio:
        raise HTTPException(400, "De video heeft geen geluid")
    if jobs.is_running(transcribe_key(project.id)):
        raise HTTPException(409, "De ondertitels worden al gemaakt")

    try:
        source, start, duration = clips.source_of(project)
    except clips.MissingFootage as exc:
        raise HTTPException(400, str(exc)) from exc
    work_dir = project_dir(project.id) / "work"

    def work(job: Job) -> None:
        left = Estimator(after=transcription.EXTRACT_SHARE + transcription.MODEL_SHARE)

        seen = {"phase": ""}

        def on_progress(fraction: float, phase: str) -> None:
            if phase != seen["phase"]:
                seen["phase"] = phase
                job.start_phase()
            job.advance(fraction)
            wording = SPEECH_PHASE.get(phase, phase)
            job.message = left.note(fraction, wording) if phase == transcription.TEXT else wording

        transcript = transcription.transcribe(
            source, work_dir, on_progress=on_progress, duration=duration, should_stop=job.check,
            start=start,
        )
        latest = get_project(project_id)
        if transcript.segments:
            # Read back in its sentence, the same as a clip cut from a service (write_out).
            # A clip uploaded on its own has no service around it and is read on its own.
            job.message = "De ondertitels worden nagelezen"
            first = transcript
            transcript, swapped = polish.polish(transcript, polish.context_for(latest))
            polish.note(work_dir, first, swapped)
        job.message = "Er wordt een hook gezocht"
        offer_hook(latest, transcript)
        save_transcript(latest, transcript)

    return jobs.start(transcribe_key(project.id), work).to_dict()


@app.get("/projects/{project_id}/transcribe-status")
def transcribe_status(project_id: str):
    get_project(project_id)
    return jobs.get(transcribe_key(project_id)).to_dict()


@app.post("/projects/{project_id}/transcribe/stop")
def stop_transcribe(project_id: str):
    get_project(project_id)
    jobs.cancel(transcribe_key(project_id))
    return jobs.get(transcribe_key(project_id)).to_dict()


@app.put("/projects/{project_id}/transcript", response_model=Transcript)
def update_transcript(project_id: str, transcript: Transcript):
    """Save the corrected subtitles, and notice which words the model got wrong."""
    project = get_project(project_id)
    before = load_transcript(project)
    transcript.segments = sorted(transcript.segments, key=lambda s: s.start)
    save_transcript(project, transcript)
    if before:
        # Kept aside rather than learned: the church decides what goes in its word list.
        learned = wordlearn.suggestions(before.segments, transcript.segments)
        known = brands.active().vocabulary.corrections
        pending[project.id] = {k: v for k, v in learned.items() if known.get(k) != v}
    return transcript


# Corrections spotted while someone edited subtitles, waiting to be offered. Per project,
# in memory: a suggestion nobody acted on is not worth keeping over a restart.
pending: dict[str, dict[str, str]] = {}


@app.get("/projects/{project_id}/word-suggestions")
def read_word_suggestions(project_id: str):
    """Words this church says differently, spotted in the corrections just made."""
    get_project(project_id)
    return {"suggestions": pending.get(project_id, {})}


@app.post("/projects/{project_id}/word-suggestions")
def learn_words(project_id: str, corrections: dict[str, str] = Body(embed=True)):
    """Add the chosen corrections to the active church's word list, for next Sunday."""
    get_project(project_id)
    brand = brands.learn_corrections(corrections)
    pending[project_id] = {k: v for k, v in pending.get(project_id, {}).items() if k not in corrections}
    return {"learned": len(corrections), "total": len(brand.vocabulary.corrections)}


@app.put("/projects/{project_id}/style", response_model=ProjectDetail)
def update_style(project_id: str, style: Style):
    """The subtitles of this clip, and of the house unless the clip keeps its own: see house.py."""
    project = get_project(project_id)
    if style.font not in fonts.names():
        raise HTTPException(400, f"onbekend lettertype: {style.font}")
    house.wear(project, "style", style, busy=lambda other: other in rendering_now)
    return detail(project)


@app.put("/house/style", response_model=Style)
def update_house_style(style: Style):
    """The subtitles of the house, set from the settings window: see house.py.

    Clips that still wore the old house style and are not made yet go along, as they do
    when the change comes from a clip.
    """
    if style.font not in fonts.names():
        raise HTTPException(400, f"onbekend lettertype: {style.font}")
    house.set_house("style", style, busy=lambda other: other in rendering_now)
    return brands.active().subtitleStyle


@app.put("/projects/{project_id}/own", response_model=ProjectDetail)
def keep_own(project_id: str, part: Literal["style", "watermark"] = Body(..., embed=True),
             own: bool = Body(..., embed=True)):
    """Keep this clip's subtitles or logo to itself, or let it wear the house style again."""
    return detail(house.keep_own(get_project(project_id), part, own))


def look_of(project: Project) -> look.Look | None:
    """The colour correction this clip gets, or None. Measured the first time, then remembered."""
    if not project.enhance.on:
        return None
    try:
        source, start, length = clips.source_of(project)
    except clips.MissingFootage:
        return None
    levels = look.remembered(project_dir(project.id) / "work", source, start, length)
    return look.look_for(levels) if levels else None


@app.get("/projects/{project_id}/look")
def read_look(project_id: str):
    """What the colour correction does to this clip, for the preview to imitate."""
    project = get_project(project_id)
    found = look_of(project)
    return {"on": project.enhance.on, "look": found.model_dump() if found else None}


@app.put("/projects/{project_id}/enhance", response_model=ProjectDetail)
def update_enhance(project_id: str, enhance: Enhance):
    """Colour correction on or off, for this clip and the house: see house.py."""
    project = get_project(project_id)
    house.wear(project, "enhance", enhance, busy=lambda other: other in rendering_now)
    return detail(project)


@app.put("/projects/{project_id}/crop", response_model=ProjectDetail)
def update_crop(project_id: str, crop: CropWindow):
    project = get_project(project_id)
    project.crop = crop
    save_project(project)
    return detail(project)


def offer_hook(project: Project, transcript: Transcript) -> None:
    """Let hooks be proposed for this clip, unless somebody already chose one by hand."""
    if project.hook is not None and project.hook.by == "hand":
        return
    length = project.sourceInfo.duration if project.sourceInfo else 0.0
    found = hooks.suggest(transcript, length, project.title or "")
    if found:
        project.hook = found[0]
        project.hookOptions = found


@app.put("/projects/{project_id}/hook", response_model=ProjectDetail)
def update_hook(project_id: str, hook: Hook | None = Body(default=None, embed=True)):
    """Switch the hook on or off, take another, or set it by hand. None takes it away."""
    project = get_project(project_id)
    if hook is None:
        project.hook = None
    elif project.hook is not None and (hook.start, hook.end) == (project.hook.start, project.hook.end):
        project.hook = project.hook.model_copy(update={"on": hook.on})  # only switched
    else:
        offered = next((o for o in project.hookOptions if (o.start, o.end) == (hook.start, hook.end)), None)
        if offered is not None:
            project.hook = offered.model_copy(update={"on": True})  # one of the proposals, as it was
        else:
            length = project.sourceInfo.duration if project.sourceInfo else 0.0
            try:
                project.hook = hooks.by_hand(hook, length)
            except ValueError as exc:
                raise HTTPException(400, str(exc)) from exc
    save_project(project)
    return detail(project)


# Proposals kept per clip. Enough to choose from after asking a few times; beyond that the
# list is longer than anybody plays through.
MOST_HOOK_OPTIONS = 9


@app.post("/projects/{project_id}/hook/suggest", response_model=ProjectDetail)
def suggest_hook(project_id: str):
    """Ask for other hooks, for this clip as its subtitles read now.

    What was offered before goes along as not wanted again. New proposals are added to the
    list to choose from; the hook in use only changes when there was none.
    """
    project = get_project(project_id)
    transcript = load_transcript(project)
    if transcript is None or not transcript.segments:
        raise HTTPException(400, "Er zijn nog geen ondertitels om een hook uit te kiezen")
    length = project.sourceInfo.duration if project.sourceInfo else 0.0
    if length < hooks.SHORTEST_CLIP:
        raise HTTPException(400, f"Dit fragment is te kort voor een hook; dat kan vanaf "
                                 f"{hooks.SHORTEST_CLIP:.0f} seconden.")
    try:
        discovery.check_provider()
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(400, str(exc)) from exc
    before = list(project.hookOptions)
    if project.hook is not None and not any(hooks.overlaps(project.hook, o) for o in before):
        before.append(project.hook)
    found = hooks.suggest(transcript, length, project.title or "", besides=before)
    if not found:
        raise HTTPException(422, "Er is geen ander stuk gevonden dat op zichzelf de kern zegt. Zet "
                                 "‘Zelf kiezen’ aan en klik het eerste en het laatste woord van je hook aan.")
    project.hookOptions = (found + project.hookOptions)[:MOST_HOOK_OPTIONS]
    if project.hook is None:
        project.hook = found[0]
    save_project(project)
    return detail(project)


@app.put("/projects/{project_id}/framing", response_model=ProjectDetail)
def update_framing(project_id: str, follow: bool = Body(default=False, embed=True)):
    """Follow the speaker, or go back to the window the user set. Both stay on disk."""
    project = get_project(project_id)
    if follow and not (project.track and project.track.x):
        raise HTTPException(400, "Er is nog geen pad om te volgen voor deze clip")
    project.cropStrategy = "tracked" if follow else "static"
    save_project(project)
    return detail(project)


# Which shape of a clip is being written at this moment, so that one is not handed out
# half-replaced while the others can still be downloaded.
rendering_now: dict[str, str] = {}


def end_screen(project: Project, shape: formats.Shape) -> Path | None:
    """The end screen for this shape, made now if it has to be. Never a reason to fail a render.

    A shape whose own end screen cannot be made gets the upright one, with bars beside it.
    """
    upright = DATA_DIR / project.outro
    try:
        made = outro.ensure_outro(shape)
    except Exception as exc:  # noqa: BLE001  keep the end screen there is and carry on
        print(f"[outro] {exc}")
        made = None
    if shape.key == formats.MAIN or made is None:
        return upright if upright.is_file() else None
    return made


@app.post("/projects/{project_id}/render")
def render_project(project_id: str, shapes: list[str] | None = Body(default=None, embed=True)):
    """Make the clip, in the shapes asked for.

    Asked for nothing in particular, which is the button under the preview, it makes the
    upright clip and whatever shapes this church said it wants every time.
    """
    project = get_project(project_id)
    if not project.sourceInfo:
        raise HTTPException(400, "Upload eerst een video")
    if jobs.is_running(project.id):
        raise HTTPException(409, "De video wordt al gemaakt")
    brand = brands.active()
    try:
        wanted = formats.wanted(shapes, brand.share.shapes)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc

    try:
        source, source_start, _length = clips.source_of(project)
    except clips.MissingFootage as exc:
        raise HTTPException(400, str(exc)) from exc
    info = project.sourceInfo
    transcript = load_transcript(project) or Transcript()
    work = project_dir(project.id) / "work"
    output_dir = project_dir(project.id) / "output"
    hook = project.hook if project.hook and project.hook.on and project.hook.end <= info.duration + 0.05 else None

    def work_fn(job: Job) -> None:
        made_from = formats.recipe(project, transcript, brand)
        if project.enhance.on:
            job.message = "Kleur en contrast worden gemeten"
        colour = look.chain(look_of(project))
        left = Estimator()
        for n, shape in enumerate(wanted):
            job.check()
            # With one shape the message stays what it always was; with more, it says which.
            named = f"{shape.name} {shape.ratio} · " if len(wanted) > 1 else ""
            job.message = f"{named}Afsluiter wordt voorbereid"
            closing = end_screen(project, shape)
            job.message = f"{named}Ondertitels worden voorbereid"
            output = formats.output_for(shape, project.output)
            subtitles = write_ass(transcript, project.style, output, work / formats.work_name(shape, "subtitles.ass"))
            hook_subtitles = (write_ass(hooks.captions(transcript, hook), project.style, output,
                                        work / formats.work_name(shape, "hook.ass")) if hook else None)

            def on_progress(fraction: float, message: str, n=n, named=named) -> None:
                at = (n + fraction) / len(wanted)
                job.advance(at)
                job.message = left.note(at, named + message)

            rendering_now[project.id] = shape.key
            try:
                renderer.render_video(
                    source, info, subtitles, output, output_dir / shape.file,
                    outro=closing,
                    crop_strategy=project.cropStrategy, track=project.track, crop=project.crop,
                    music=project.music, watermark=project.watermark,
                    source_start=None if project.sourceVideo else source_start,
                    on_progress=on_progress, should_stop=job.check,
                    commands=work / formats.work_name(shape, "track.cmd"),
                    look=colour,
                    hook=(hook.start, hook.end) if hook else None,
                    hook_subtitles=hook_subtitles,
                    hook_commands=work / formats.work_name(shape, "hook.cmd"),
                )
            finally:
                rendering_now.pop(project.id, None)
            formats.note_made(project.id, shape, made_from)

    started = jobs.start(project.id, work_fn).to_dict()
    # The text for under the post is written alongside, the first time, so it is there by
    # the time the video is. Afterwards only somebody asking writes it again.
    if posts.load(project.id) is None:
        write_post(project.id)
    return started


@app.post("/projects/{project_id}/render/stop")
def stop_render(project_id: str):
    project = get_project(project_id)
    if not jobs.cancel(project.id):
        raise HTTPException(409, "Er wordt op dit moment niets gemaakt")
    return jobs.get(project.id).to_dict()


@app.get("/projects/{project_id}/render-status")
def render_status(project_id: str):
    project = get_project(project_id)
    job = jobs.get(project.id)
    if job.status == "idle" and (project_dir(project.id) / "output" / "final.mp4").is_file():
        return {"status": "done", "progress": 1.0, "message": "Eerder gemaakt", "error": None}
    return job.to_dict()


@app.get("/projects/{project_id}/output")
def read_output(project_id: str, shape: str = formats.MAIN):
    project = get_project(project_id)
    chosen = formats.SHAPES.get(shape)
    if chosen is None:
        raise HTTPException(404, f"Onbekend formaat: {shape}")
    path = project_dir(project.id) / "output" / chosen.file
    if rendering_now.get(project.id) == chosen.key or not path.is_file():
        raise HTTPException(404, "Er is nog geen video gemaakt")
    name = brands.slug(project.title) if project.title else project.id
    return FileResponse(path, media_type="video/mp4", filename=f"{name}{chosen.tag}.mp4")


@app.get("/projects/{project_id}/delivery")
def read_delivery(project_id: str):
    """What the window after "Video maken" shows: every shape, and whether it is made."""
    project = get_project(project_id)
    brand = brands.active()
    transcript = load_transcript(project) or Transcript()
    return {
        "shapes": formats.overview(project, transcript, brand, busy=rendering_now.get(project.id)),
        "canMake": project.sourceInfo is not None and clips.has_footage(project),
        "share": brand.share.model_dump(),
    }


# --- the cover: one still to put in front of the clip -----------------------------------

def cover_key(project_id: str) -> str:
    """Looking for the sharpest moments has its own progress, apart from making the video."""
    return f"{project_id}:cover"


def cover_state(project: Project) -> dict:
    job = jobs.get(cover_key(project.id))
    return {
        "options": cover.options(project),
        "chosen": cover.chosen(project),
        "canMake": project.sourceInfo is not None and clips.has_footage(project),
        "duration": project.sourceInfo.duration if project.sourceInfo else 0.0,
        "job": job.to_dict() if job.status in ("running", "error") else None,
    }


@app.get("/projects/{project_id}/cover")
def read_cover(project_id: str):
    """The moments on offer for a cover, the one that was taken, and whether a search runs."""
    return cover_state(get_project(project_id))


@app.post("/projects/{project_id}/cover/find")
def find_cover(project_id: str):
    """Look through the clip for the moments where the speaker is sharpest. A few seconds of
    work, done beside whatever else is going on; asking twice does not start it twice."""
    project = get_project(project_id)
    if not project.sourceInfo or not clips.has_footage(project):
        raise HTTPException(400, "De opname van deze clip staat niet meer op de schijf, dus er is "
                                 "geen beeld om een omslag van te maken.")
    key = cover_key(project.id)
    if not jobs.is_running(key):
        def work(job: Job) -> None:
            def on_progress(fraction: float, message: str) -> None:
                job.advance(fraction)
                job.message = message

            cover.find(project, on_progress=on_progress, should_stop=job.check)

        jobs.start(key, work)
    return cover_state(project)


@app.put("/projects/{project_id}/cover")
def choose_cover(project_id: str, at: float = Body(..., embed=True)):
    """Take the moment `at` seconds into the clip as its cover, in every shape."""
    project = get_project(project_id)
    if not project.sourceInfo:
        raise HTTPException(400, "Upload eerst een video")
    try:
        cover.make(project, max(0.0, min(at, project.sourceInfo.duration)))
    except cover.NoCover as exc:
        raise HTTPException(400, str(exc)) from exc
    return cover_state(project)


@app.get("/projects/{project_id}/cover/option/{number}")
def read_cover_option(project_id: str, number: int):
    """The small picture of one proposal."""
    project = get_project(project_id)
    path = cover.options_dir(project.id) / f"option-{number}.jpg"
    if number < 0 or not path.is_file():
        raise HTTPException(404, "Dit voorstel is er niet meer")
    return FileResponse(path, media_type="image/jpeg", headers={"Cache-Control": "no-store"})


@app.get("/projects/{project_id}/cover/look")
def look_at_moment(project_id: str, at: float = 0.0):
    """What the cover would be at another moment, small, for choosing one by hand."""
    project = get_project(project_id)
    if not project.sourceInfo:
        raise HTTPException(400, "Upload eerst een video")
    try:
        small = cover.picture(project, at, width=cover.SMALL)
    except cover.NoCover as exc:
        raise HTTPException(400, str(exc)) from exc
    return Response(content=small, media_type="image/jpeg", headers={"Cache-Control": "no-store"})


@app.get("/projects/{project_id}/cover/file")
def read_cover_file(project_id: str, shape: str = formats.MAIN):
    project = get_project(project_id)
    wanted = formats.SHAPES.get(shape)
    if wanted is None:
        raise HTTPException(404, f"Onbekend formaat: {shape}")
    path = cover.output_dir(project.id) / cover.file_for(wanted)
    if not path.is_file():
        raise HTTPException(404, "Er is nog geen omslag gekozen")
    name = brands.slug(project.title) if project.title else project.id
    return FileResponse(path, media_type="image/jpeg", filename=f"{name}-omslag{wanted.tag}.jpg",
                        headers={"Cache-Control": "no-store"})


# --- the text under the post ----------------------------------------------------------

def post_key(project_id: str) -> str:
    """Writing the text has its own progress, apart from making the video."""
    return f"{project_id}:post"


def write_post(project_id: str) -> dict:
    key = post_key(project_id)
    if jobs.is_running(key):
        return jobs.get(key).to_dict()

    def work(job: Job) -> None:
        job.message = "De tekst wordt geschreven"
        posts.write(project_id)

    return jobs.start(key, work).to_dict()


@app.get("/projects/{project_id}/post")
def read_post(project_id: str):
    project = get_project(project_id)
    return {"job": jobs.get(post_key(project.id)).to_dict(), "post": posts.view(project)}


@app.post("/projects/{project_id}/post")
def rewrite_post(project_id: str):
    """Write the texts again. What somebody changed by hand in them goes."""
    project = get_project(project_id)
    if jobs.is_running(post_key(project.id)):
        raise HTTPException(409, "De tekst wordt al geschreven")
    return {"job": write_post(project.id), "post": posts.view(project)}


@app.put("/projects/{project_id}/post")
def edit_post(project_id: str, platform: str = Body(embed=True), text: str = Body(embed=True)):
    project = get_project(project_id)
    try:
        return {"job": jobs.get(post_key(project.id)).to_dict(), "post": posts.edit(project, platform, text)}
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc


@app.get("/share", response_model=ShareSettings)
def read_share():
    """How this church puts its clips out: the shapes, the tone, the lines under every post."""
    return brands.active().share


@app.put("/share", response_model=ShareSettings)
def save_share(share: ShareSettings):
    """Saved on the brand, so a second church or location keeps its own."""
    brand = brands.active()
    try:
        brand.share = posts.tidy_share(share)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc
    brands.save(brand)
    return brand.share


@app.get("/church", response_model=ChurchInfo)
def read_church():
    """The church of the brand that is active."""
    return brands.active().church


# --- the first five minutes ---------------------------------------------------------
#
# Writing an API key over an unauthenticated local API is only reasonable because nothing
# else can reach it: the app listens on this machine and allowed_origins keeps other pages
# out. The key is written, never read back.


def setup_answer() -> dict:
    """The state of the welcome with what it still has to ask.

    Every setup call answers with both. Reopening the welcome used to answer without the
    list, and the welcome, which starts by reading it, fell over into an empty page.
    """
    return {**setup.state().model_dump(), "missing": setup.what_is_missing(),
            "preparing": jobs.is_running(LOCAL)}


@app.get("/setup")
def read_setup():
    """What the welcome still has to ask, and what it can already fill in."""
    return setup_answer()


@app.put("/setup/key")
def save_key(key: str = Body(embed=True)):
    """Try the key once, and keep it only when it answers."""
    key = key.strip()
    if not setup.looks_like_a_key(key):
        raise HTTPException(400, "Een sleutel van Claude begint met sk-ant- en is een stuk langer. "
                                 "Kopieer hem opnieuw, helemaal.")
    was = os.environ.get("ANTHROPIC_API_KEY")
    os.environ["ANTHROPIC_API_KEY"] = key  # so the trial call uses the new one
    try:
        model = discovery.try_key()
    except Exception as exc:  # noqa: BLE001  the reason is already in Dutch and is the answer
        if was is None:
            os.environ.pop("ANTHROPIC_API_KEY", None)
        else:
            os.environ["ANTHROPIC_API_KEY"] = was
        raise HTTPException(400, str(exc)) from exc
    setup.remember_key(key)
    # Somebody who puts in a key wants Claude to do the reading, also when a model was on its way.
    jobs.cancel(LOCAL)
    if discovery.local():
        setup.read_with("anthropic")
    return {"ok": True, "model": model, **setup_answer()}


@app.delete("/setup/key")
def drop_key():
    setup.forget_key()
    return setup_answer()


# A model on this computer instead of Claude. One job does everything that is still missing,
# and only when the model has answered once does it get the work (ollama.py).
LOCAL = "lokaal"


@app.get("/local")
def read_local():
    """Is this computer up to it, what is here already, and how far is the rest."""
    job = jobs.get(LOCAL)
    return {**ollama.state(discovery.local_model()), "using": discovery.local(),
            "job": job.to_dict() if job.status != "idle" else None}


@app.post("/local")
def start_local():
    if jobs.is_running(LOCAL):
        return jobs.get(LOCAL).to_dict()
    model = discovery.local_model()
    judged = ollama.verdict(model)
    if judged.level == "no":
        raise HTTPException(400, judged.says)

    def work(job: Job) -> None:
        def told(share: float, message: str) -> None:
            job.advance(share)
            job.message = message

        ollama.prepare(model, told, job.check, job.start_phase)
        job.check()
        setup.read_with("ollama", model)

    return jobs.start(LOCAL, work).to_dict()


@app.delete("/local")
def stop_local():
    """Stop fetching. What is in already stays, so going on later starts from there."""
    jobs.cancel(LOCAL)
    return jobs.get(LOCAL).to_dict()


@app.put("/setup/reader")
def choose_reader(provider: str = Body(embed=True)):
    """Back to Claude. The other way round goes through /local, which tries the model first."""
    if provider != "anthropic":
        raise HTTPException(400, "Een model op deze computer wordt eerst klaargezet en uitgeprobeerd.")
    jobs.cancel(LOCAL)
    setup.read_with(provider)
    return setup_answer()


@app.put("/setup/church")
def save_church(churchName: str = Body(default=None, embed=True),
                station: str = Body(default=None, embed=True),
                serviceTimes: list[str] = Body(default=None, embed=True),
                instagram: str = Body(default=None, embed=True)):
    setup.remember_church(churchName, station, serviceTimes, instagram)
    return setup_answer()


@app.post("/setup/done")
def finish_setup(skippedStation: bool = Body(default=False, embed=True)):
    setup.finish(skippedStation)
    return setup_answer()


@app.post("/setup/reopen")
def reopen_setup():
    """Walk through the welcome again, without losing what is already filled in."""
    setup.reopen()
    return setup_answer()


@app.get("/words")
def read_words():
    """The mishearings this church knows about, so the editor can point at one in a line.

    The same map the transcription applies, shared list and brand list together. A word that
    is in here and still in the text means the speech model got it wrong in a way somebody
    has already written down.
    """
    return {"corrections": transcription.all_corrections()}


@app.get("/brands", response_model=list[brands.BrandSummary])
def read_brands():
    return brands.summaries()


@app.get("/brands/{brand_id}", response_model=brands.Brand)
def read_brand(brand_id: str):
    brand = brands.load(brand_id)
    if brand is None:
        raise HTTPException(404, "Merk niet gevonden")
    return brand


@app.put("/brands/{brand_id}", response_model=brands.Brand)
def update_brand(brand_id: str, brand: brands.Brand):
    stored = brands.load(brand_id)
    if stored is None:
        raise HTTPException(404, "Merk niet gevonden")
    # The house style has its own door (/house/style, and the clips through house.py), which
    # also carries a change to the clips that wore it. The copy the brand window loaded before
    # the last change in a clip would otherwise put the old one back.
    brand.subtitleStyle, brand.watermark, brand.enhance = stored.subtitleStyle, stored.watermark, stored.enhance
    if brand.subtitleStyle.font not in fonts.names() or brand.outro.font not in fonts.names():
        raise HTTPException(400, "Onbekend lettertype")
    try:
        brand.share = posts.tidy_share(brand.share)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc
    brand.id = brand_id
    brands.save(brand)
    if brands.active_id() == brand_id and brand.outro.generate:
        try:
            outro.build(brand.outro, brand.church)
        except Exception as exc:  # noqa: BLE001
            raise HTTPException(400, str(exc)) from exc
    return brand


@app.post("/brands", response_model=brands.Brand)
def create_brand(name: str = Body(embed=True), copyFrom: str | None = Body(default=None, embed=True)):
    if not name.strip():
        raise HTTPException(400, "Geef het merk een naam")
    return brands.create(name.strip(), copyFrom)


@app.post("/brands/{brand_id}/activate", response_model=brands.Brand)
def activate_brand(brand_id: str):
    if brands.load(brand_id) is None:
        raise HTTPException(404, "Merk niet gevonden")
    brand = brands.set_active(brand_id)
    try:
        outro.ensure_outro()
    except Exception as exc:  # noqa: BLE001
        print(f"[outro] {exc}")
    return brand


@app.delete("/brands/{brand_id}", response_model=list[brands.BrandSummary])
def delete_brand(brand_id: str):
    if len(brands.all_brands()) <= 1:
        raise HTTPException(400, "Het laatste merk kan niet verwijderd worden")
    brands.delete(brand_id)
    return brands.summaries()


# --- logos ----------------------------------------------------------------------

LOGO_DIR = OWN_TEMPLATES / "logos"
ALLOWED_LOGOS = {".png", ".jpg", ".jpeg", ".webp", ".svg"}


@app.get("/logos")
def read_logos():
    """The logo files that can go in a corner of the clip or on the end screen."""
    LOGO_DIR.mkdir(parents=True, exist_ok=True)
    return [{"file": p.name} for p in sorted(LOGO_DIR.iterdir()) if p.suffix.lower() in ALLOWED_LOGOS]


@app.post("/logos")
def upload_logo(file: UploadFile):
    ext = Path(file.filename or "").suffix.lower()
    if ext not in ALLOWED_LOGOS:
        raise HTTPException(400, "Gebruik een png (met transparantie), jpg of webp")
    LOGO_DIR.mkdir(parents=True, exist_ok=True)
    target = LOGO_DIR / Path(file.filename or f"logo{ext}").name
    with target.open("wb") as out:
        shutil.copyfileobj(file.file, out, length=1024 * 1024)
    return {"file": target.name}


@app.delete("/logos/{name}")
def delete_logo(name: str):
    target = LOGO_DIR / Path(name).name
    if not target.is_file():
        raise HTTPException(404, "Logo niet gevonden")
    target.unlink()
    return {"file": target.name}


# --- background music -----------------------------------------------------------

@app.get("/music", response_model=list[music.Track])
def read_music():
    """The music that can go under a clip: the library that ships with the app, then the church's own."""
    return music.everything()


@app.post("/music")
def upload_music(file: UploadFile):
    ext = Path(file.filename or "").suffix.lower()
    if ext not in music.ALLOWED:
        raise HTTPException(400, "Gebruik een mp3-, m4a-, wav-, aac- of ogg-bestand")
    name = Path(file.filename or f"muziek{ext}").name
    if music.in_library(name):
        raise HTTPException(400, f"Er staat al een nummer met de naam {name} in de standaardbibliotheek. "
                                 "Geef je bestand een andere naam.")
    music.OWN_DIR.mkdir(parents=True, exist_ok=True)
    target = music.OWN_DIR / name
    with target.open("wb") as out:
        shutil.copyfileobj(file.file, out, length=1024 * 1024)
    return {"file": target.name}


@app.delete("/music/{name}")
def delete_music(name: str):
    """Only a church's own upload can go. The library ships with the app and comes back with every update."""
    target = music.OWN_DIR / Path(name).name
    if not target.is_file():
        if music.in_library(name):
            raise HTTPException(400, "Een nummer uit de standaardbibliotheek kan niet weggegooid worden")
        raise HTTPException(404, "Muziekbestand niet gevonden")
    target.unlink()
    return {"file": target.name}


@app.put("/projects/{project_id}/meta", response_model=ProjectDetail)
def update_meta(project_id: str, title: str = Body(default="", embed=True)):
    """The title names the downloaded file. The text under a post has its own place: /post."""
    project = get_project(project_id)
    project.title = title.strip() or None
    save_project(project)
    return detail(project)


@app.put("/projects/{project_id}/watermark", response_model=ProjectDetail)
def update_watermark(project_id: str, watermark: Watermark):
    project = get_project(project_id)
    if watermark.file and not (LOGO_DIR / Path(watermark.file).name).is_file():
        raise HTTPException(400, f"Het logo {watermark.file} staat niet in templates/logos")
    house.wear(project, "watermark", watermark, busy=lambda other: other in rendering_now)
    return detail(project)


@app.put("/projects/{project_id}/music", response_model=ProjectDetail)
def update_music(project_id: str, chosen: MusicSettings):
    project = get_project(project_id)
    if chosen.file and music.path_for(chosen.file) is None:
        raise HTTPException(400, f"Het muziekbestand {chosen.file} staat niet in templates/music of de bibliotheek")
    project.music = chosen
    save_project(project)
    return detail(project)


# --- disk housekeeping ----------------------------------------------------------

@app.get("/storage")
def read_storage():
    """What is taking up room, what cleaning it up would give back, and what stays."""
    return storage.survey()


@app.post("/storage/clean")
def clean_one(kind: str = Body(embed=True), id: str = Body(embed=True)):
    """Clean up one recording or one clip. Clips that still need footage get a copy first."""
    if kind not in ("service", "project"):
        raise HTTPException(400, "Onbekend soort")
    freed = storage.clean(kind, id)
    return {"freedMb": round(freed / 1e6, 1)} | storage.survey()


@app.post("/storage/clean-old")
def clean_expired():
    """Clean up everything past the keep-by date that has nothing waiting on it."""
    count, freed = storage.clean_old()
    return {"cleaned": count, "freedMb": round(freed / 1e6, 1)} | storage.survey()


@app.get("/health")
def read_health():
    """What the app needs to work: FFmpeg, the speech model, the analysis model, disk space, folders."""
    return health.report()


UPDATE = "bijwerken"  # the job key of fetching a new version


@app.get("/update")
def read_update():
    """Is there a newer version, can this install fetch it itself, and how far is it."""
    release = updates.known()
    newer = bool(release and updates.newer(release.version))
    job = jobs.get(UPDATE)
    return {
        "running": version.VERSION,
        "latest": {"version": release.version, "headline": release.headline(), "url": release.url}
                  if release else None,
        "newer": newer,
        "why": updates.why_not(release) if release and newer else "",
        "staged": updates.staged(),
        "canRestart": lifecycle.can_restart(),
        "job": job.to_dict() if job.status != "idle" else None,
    }


@app.post("/update")
def start_update():
    """Fetch the download for this computer and put it ready. Nothing changes until a restart."""
    release = updates.known(max_age=0)
    if release is None or not updates.newer(release.version):
        raise HTTPException(409, "Er is geen nieuwere versie.")
    reason = updates.why_not(release)
    if reason:
        raise HTTPException(400, reason)
    if jobs.is_running(UPDATE):
        return jobs.get(UPDATE).to_dict()

    def work(job: Job) -> None:
        def told(share: float, message: str) -> None:
            job.advance(share)
            job.message = message

        try:
            updates.stage(release, told, job.check)
        except updates.UpdateError as exc:
            raise RuntimeError(str(exc)) from exc

    return jobs.start(UPDATE, work).to_dict()


@app.post("/update/restart")
def restart_for_update():
    """Stop, so start.bat or start.command put the new version in place and start it."""
    if not updates.staged():
        raise HTTPException(409, "Er staat geen nieuwe versie klaar.")
    if not lifecycle.can_restart():
        raise HTTPException(400, "Sluit het zwarte venster en start Preekstof opnieuw; dan gaat de "
                                 "nieuwe versie erin.")
    # After the answer has gone out, or the page would see the connection drop instead.
    return JSONResponse({"restarting": True}, background=BackgroundTask(lifecycle.restart))


SELFTEST = "zelftest"  # the job key; there is only ever one of these running


@app.post("/selftest")
def start_selftest():
    """Run ten seconds through the whole chain and say which parts worked.

    A job rather than a request that waits: on a machine that has never downloaded the
    speech model this takes minutes, and the progress is the point.
    """
    if jobs.is_running(SELFTEST):
        raise HTTPException(409, "De proef loopt al.")
    elsewhere = jobs.busy_with(unless=SELFTEST)
    if elsewhere:
        raise HTTPException(409, "Er is een dienst bezig op deze computer. De proef gebruikt "
                                 "dezelfde onderdelen, dus wacht tot die klaar is.")
    jobs.mark_heavy(SELFTEST)

    def work(job: Job) -> None:
        shutil.rmtree(selftest.WORK, ignore_errors=True)

        def on_progress(fraction: float, message: str) -> None:
            job.advance(fraction)
            job.message = SPEECH_PHASE.get(message, message)

        result = selftest.run(selftest.WORK, on_progress)
        selftest.remember(result)
        journal.note("zelftest", ok=result.ok,
                     **{o.step: round(o.seconds, 1) for o in result.outcomes})
        if not result.ok:
            broke = [o.name for o in result.outcomes if not o.ok and not o.skipped]
            raise RuntimeError(f"Dit werkte niet: {', '.join(broke) or 'onbekend'}. "
                               "Hieronder staat per stap wat er misging.")

    return jobs.start(SELFTEST, work).to_dict()


@app.get("/selftest")
def read_selftest():
    """What the last run said, and whether one is going on now."""
    job = jobs.get(SELFTEST)
    said = selftest.last()
    return {"last": said, "hasClip": selftest.clip_path() is not None,
            "job": job.to_dict() if job.status != "idle" else None}


@app.get("/selftest/clip")
def read_selftest_clip():
    """The clip the proof made, so somebody can see it rather than read that it worked."""
    made = selftest.clip_path()
    if made is None:
        raise HTTPException(404, "Er staat geen proefclip klaar. Draai de proef eerst.")
    return FileResponse(made, media_type="video/mp4", filename="preekstof-proef.mp4")


PRIVACY = ROOT / "PRIVACY.md"


@app.get("/privacy")
def read_privacy():
    """The page a church council reads, served from the file that ships with the app.

    Plain text rather than a rendered page: it is a document to print and hand over, and
    the copy on disk is the one that travels with this version. A church reading it in the
    app and a church reading it in the folder read the same words.
    """
    if not PRIVACY.is_file():
        raise HTTPException(404, "PRIVACY.md staat niet naast de app.")
    return Response(content=PRIVACY.read_text(encoding="utf-8"),
                    media_type="text/plain; charset=utf-8")


@app.get("/diagnose")
def read_diagnosis(trouble: str = "", service: str = ""):
    """One zip to attach to a mail: what went wrong, on which machine, with which settings.

    A download rather than a file dropped on the desktop, because the browser then says
    where it landed and the volunteer already knows how to find it. Nothing is sent
    anywhere by the app; this hands the church a file and stops there.
    """
    sid = service.strip() or None
    if sid and not (SERVICES_DIR / sid / "service.json").is_file():
        sid = None  # a service that is gone is no reason to refuse the report
    return Response(
        content=diagnose.build(trouble, sid),
        media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="{diagnose.name_for(sid)}"'},
    )


@app.get("/fonts", response_model=list[fonts.FontFamily])
def read_fonts():
    """Font families found in templates/fonts, plus the system font."""
    return fonts.catalogue()


@app.get("/outro", response_model=outro.OutroConfig)
def read_outro():
    """The look of the end screen, from templates/outro.json."""
    outro.save_default_config()
    return outro.load_config()


@app.put("/outro", response_model=outro.OutroConfig)
def update_outro(config: outro.OutroConfig):
    """Save the end-screen settings from the interface and rebuild the video."""
    for line in config.lines:
        if line.font and line.font not in fonts.names():
            raise HTTPException(400, f"onbekend lettertype: {line.font}")
    if config.font not in fonts.names():
        raise HTTPException(400, f"onbekend lettertype: {config.font}")
    outro.save_config(config)
    if config.generate:
        try:
            outro.build(config)
        except Exception as exc:  # noqa: BLE001
            raise HTTPException(400, str(exc)) from exc
    return config


@app.post("/outro/background")
def upload_outro_background(file: UploadFile):
    """Store a background image for the end screen and return its file name."""
    ext = Path(file.filename or "").suffix.lower()
    if ext not in {".jpg", ".jpeg", ".png", ".webp"}:
        raise HTTPException(400, "Gebruik een jpg-, png- of webp-afbeelding")
    target = OWN_TEMPLATES / f"outro-achtergrond{ext}"
    for old in OWN_TEMPLATES.glob("outro-achtergrond.*"):
        old.unlink(missing_ok=True)
    with target.open("wb") as out:
        shutil.copyfileobj(file.file, out, length=1024 * 1024)
    return {"image": target.name}


@app.post("/outro/rebuild", response_model=outro.OutroConfig)
def rebuild_outro():
    """Rebuild templates/outro.mp4 from the config after the user edited it."""
    config = outro.load_config()
    if not config.generate:
        raise HTTPException(400, 'In templates/outro.json staat "generate": false, dus de afsluiter blijft zoals hij is.')
    try:
        outro.build(config)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(400, str(exc)) from exc
    return config



# --- full-service clip discovery ------------------------------------------------
#
# Discovery is an input layer for the clip editor above: it finds moments in a
# complete service and hands "source video + start + end" to clips.create_clip.


def get_service(service_id: str) -> Service:
    service = load_service(service_id)
    if service is None:
        raise HTTPException(404, "Dienst niet gevonden")
    return service


def sermon_alone(service: Service) -> bool:
    """Whether this recording is read as the sermon on its own (structure.alone)."""
    # What the text covers once there is one, and until then what it is going to cover, so
    # the switch on screen does not flip the moment the writing out is done.
    covers = service.heard if service.transcript else part_to_hear(service)
    return structure.alone(service.sermonOnly, service.sourceInfo.duration if service.sourceInfo else None,
                           part_heard=covers is not None)


# A part shorter than this is somebody's two clicks landing on the same spot, not a sermon.
SHORTEST_PART = 60.0
WHOLE_WITHIN = 1.0  # a part that begins and ends this close to the edges is the whole recording


def part_within(start: float, end: float, total: float) -> TimeRange | None:
    """The part between two times as it fits in a recording of `total` seconds.

    None is the whole recording. Raises ValueError, in words for the screen, when what is
    left is no part at all.
    """
    start, end = max(0.0, min(start, total)), max(0.0, min(end, total))
    if end - start < SHORTEST_PART:
        raise ValueError("Het deel dat je aanwijst is korter dan een minuut. Zet het begin en "
                         "het einde verder uit elkaar.")
    if start <= WHOLE_WITHIN and end >= total - WHOLE_WITHIN:
        return None
    return TimeRange(start=round(start, 2), end=round(end, 2))


def part_to_hear(service: Service) -> TimeRange | None:
    """The part of this recording the next run writes out, or None for all of it.

    Checked again against the recording rather than trusted: the part was chosen on one
    recording, and one that no longer fits says nothing.
    """
    if service.part is None or not service.sourceInfo:
        return None
    try:
        return part_within(service.part.start, service.part.end, service.sourceInfo.duration)
    except ValueError:
        return None


def service_detail(service: Service) -> ServiceDetail:
    job = jobs.get(service.id)
    transcript = load_service_transcript(service)
    alone = sermon_alone(service)
    return ServiceDetail(
        **service.model_dump(),
        posterUrl=poster_link(service),
        sermonAlone=alone,
        transcriptData=transcript,
        analysis=discovery.estimate(transcript, service.sourceInfo.duration if service.sourceInfo else None, alone)
        if transcript else None,
        job=job.to_dict() if job.status == "running" else None,
    )


def set_status(service: Service, status: str, error: str | None = None) -> None:
    service.status = status  # type: ignore[assignment]
    service.error = error
    if status == "analyzing":
        service.warning = None
    save_service(service)


# Stopping a job puts the service back where it was before that job started.
STOPPED_AT = {"fetching": "created", "transcribing": "uploaded", "analyzing": "transcribed",
              "processing": "ready"}
BUSY_STATUS = set(STOPPED_AT)


def remember(service: Service, status: str, error: str | None = None) -> None:
    """Write the status down, and never let failing at that replace what went wrong.

    set_status saves the service, and saving can fail: on Windows another program holding
    service.json for a moment is enough. Raising from inside a handler would throw away the
    error being handled and leave the service reading as busy for ever.
    """
    try:
        set_status(service, status, error)
    except Exception as exc:  # noqa: BLE001
        print(f"[dienst] {service.id}: status '{status}' kon niet opgeslagen worden: {exc}")


def run_service_job(service: Service, busy_status: str, done_status: str, work) -> ServiceDetail:
    """Run `work(job, service)` in the shared job manager and keep service.status in sync."""
    if jobs.is_running(service.id):
        raise HTTPException(409, "De dienst wordt nog verwerkt, wacht even")
    # One machine, one piece of hard work. Two tabs each starting a service on a computer
    # that manages one makes both crawl, and neither of them says why.
    elsewhere = jobs.busy_with(unless=service.id)
    if elsewhere:
        raise HTTPException(409, "Er is al een dienst bezig op deze computer. Wacht tot die "
                                 "klaar is, of stop hem eerst; twee tegelijk maakt ze allebei "
                                 "traag.")
    jobs.mark_heavy(service.id)
    service.warning = None  # the note about carrying on has served its purpose
    set_status(service, busy_status)

    def wrapped(job: Job) -> None:
        try:
            work(job, service)
        except Cancelled:
            remember(service, STOPPED_AT.get(busy_status, "ready"))
            raise
        except Exception as exc:  # noqa: BLE001
            remember(service, "error", str(exc))
            raise
        # Also through remember: the work is done and the candidates are already saved, so a
        # disk that will not take the last line of bookkeeping is no reason to call the whole
        # run a failure. It gets said in the black window, and the restart puts the status
        # right by itself.
        remember(service, done_status)

    jobs.start(service.id, wrapped)
    return service_detail(service)


@app.post("/services", response_model=ServiceDetail)
def create_service():
    return service_detail(new_service())


@app.get("/services")
def list_services(limit: int = 12):
    """The services that have been worked on, newest first.

    Closing one and picking another should not mean losing it, so this is what the service
    page offers to go back to. A service without a recording never got off the ground and is
    left out; a recording that has since been cleaned up is still listed, because its text
    and its clips are the part worth returning to.
    """
    found: list[dict] = []
    for path in SERVICES_DIR.glob("*/service.json"):
        try:
            service = Service.model_validate_json(path.read_text(encoding="utf-8"))
        except Exception:  # noqa: BLE001  a damaged file should not empty the list
            continue
        if not service.sourceVideo:
            continue
        found.append({
            "id": service.id,
            "title": service.title,
            "status": service.status,
            "createdAt": service.createdAt,
            "duration": service.sourceInfo.duration if service.sourceInfo else None,
            "hasFootage": (service_dir(service.id) / service.sourceVideo).is_file(),
            "clips": len(service.clips),
            "moments": len(service.candidates),
            "preacher": service.preacher,
            "poster": poster_link(service),
            # So the list of the church's services can say which one is already in.
            "link": service.link,
        })
    found.sort(key=lambda s: s["createdAt"], reverse=True)
    return found[:max(1, min(limit, 50))]


@app.get("/services/{service_id}", response_model=ServiceDetail)
def read_service(service_id: str):
    return service_detail(get_service(service_id))


@app.post("/services/{service_id}/upload", response_model=ServiceDetail)
def upload_service_video(service_id: str, file: UploadFile):
    service = get_service(service_id)
    if jobs.is_running(service.id):
        raise HTTPException(409, "De dienst wordt nog verwerkt, wacht even")
    ext = Path(file.filename or "").suffix.lower() or ".mp4"
    if ext not in ALLOWED_VIDEO_EXTENSIONS:
        raise HTTPException(400, f"Bestandstype {ext} wordt niet ondersteund; gebruik mp4, mov, m4v, mkv of webm")
    if service.sourceVideo:
        (service_dir(service.id) / service.sourceVideo).unlink(missing_ok=True)
    target = service_dir(service.id) / f"source{ext}"
    with target.open("wb") as out:
        shutil.copyfileobj(file.file, out, length=1024 * 1024)
    try:
        info = renderer.probe(target)
    except Exception as exc:  # noqa: BLE001
        target.unlink(missing_ok=True)
        raise HTTPException(400, f"De video kan niet gelezen worden: {exc}") from exc
    if not info.hasAudio:
        target.unlink(missing_ok=True)
        raise HTTPException(400, "De video heeft geen geluid")
    adopt_recording(service, target, Path(file.filename or "Service").stem or "Service")
    return service_detail(service)


def adopt_recording(service: Service, target: Path, title: str,
                    preacher: str = "", poster: Path | None = None, link: str = "") -> None:
    """Make `target` the recording of this service, whichever way it arrived.

    A different recording is a different service in everything but its id, so what the
    last one brought with it goes as well. A file dragged in carries neither, and leaving
    the previous preacher standing under it would be worse than an empty line.
    """
    service.sourceVideo = target.name
    service.sourceInfo = renderer.probe(target)
    service.title = title
    service.preacher = preacher
    service.link = link
    if poster is None:
        for old in service_dir(service.id).glob("poster.*"):
            old.unlink(missing_ok=True)
    service.poster = poster.name if poster else None
    service.sermonOnly = None  # a choice about the last recording says nothing about this one
    service.part = service.heard = None  # and neither does where its sermon sat
    service.transcript = None
    service.candidates = []
    set_status(service, "uploaded")


@app.get("/kerkdienstgemist/stations/{station_id}")
def read_station(station_id: str, page: int = 1):
    """The services this church has standing, so nobody has to go and look them up.

    Ten at a time, newest first, the way the platform hands them out; `page` is an older ten.
    """
    try:
        found = kerkdienstgemist.station(station_id, page=max(1, page))
    except kerkdienstgemist.NotFound as exc:
        raise HTTPException(400, str(exc)) from exc
    return {
        "id": found.id,
        "name": found.name,
        "url": found.url,
        "services": [{"id": s.id, "title": s.title, "when": s.when, "url": s.url,
                      "duration": s.duration, "preacher": s.preacher, "poster": s.poster}
                     for s in found.services],
        "page": found.page,
        "more": found.more,
        "total": found.total,
    }


@app.post("/services/{service_id}/link", response_model=ServiceDetail)
def fetch_service_video(service_id: str, url: str = Body(default="", embed=True)):
    """Fetch the recording from where the church already publishes it."""
    service = get_service(service_id)
    try:
        address = fetch.tidy(url)
    except fetch.LinkNotUsable as exc:
        raise HTTPException(400, str(exc)) from exc
    # How big the recording is cannot be known before it starts. What can be known is that
    # a disk with a couple of gigabytes left is not going to hold a service either way.
    try:
        room.check(room.SERVICE_GUESS, "Een dienst ophalen")
    except room.NotEnoughRoom as exc:
        raise HTTPException(507, str(exc)) from exc

    def work(job: Job, service: Service) -> None:
        job.message = "Opname wordt opgehaald"

        def on_progress(fraction: float, message: str) -> None:
            job.advance(fraction)
            job.message = message

        if service.sourceVideo:
            (service_dir(service.id) / service.sourceVideo).unlink(missing_ok=True)
        got = fetch.fetch(address, service_dir(service.id), on_progress, job.check)
        target = got.file
        try:
            info = renderer.probe(target)
        except Exception as exc:  # noqa: BLE001
            target.unlink(missing_ok=True)
            raise RuntimeError(f"Wat er binnenkwam is geen video die de app kan lezen: {exc}") from exc
        if not info.hasAudio:
            target.unlink(missing_ok=True)
            raise RuntimeError("Wat er binnenkwam heeft geen geluid, dus er valt niets uit te schrijven.")
        # The page it came from is where anybody can watch the whole service, which is the
        # link that belongs under a clip of it. A link straight to the file is not a page.
        page = "" if fetch.is_direct_media(address) else address
        adopt_recording(service, target, got.title, got.preacher, got.poster, page)
        save_service(service)

    return run_service_job(service, "fetching", "uploaded", work)


def poster_file(service: Service) -> Path | None:
    """This service's still on disk, or nothing.

    `poster` is a bare filename the app wrote itself, and this is the one place that is
    checked rather than assumed. A service.json that has been edited by hand, or written
    by an older version, must not be able to name a path of its own and have it served.
    """
    name = service.poster
    if not name or name != Path(name).name or name.startswith("."):
        return None
    path = service_dir(service.id) / name
    return path if path.is_file() else None


def poster_link(service: Service) -> str | None:
    """Where the browser can get this service's still, or nothing if there is none."""
    return f"/services/{service.id}/poster" if poster_file(service) else None


@app.get("/services/{service_id}/poster")
def read_service_poster(service_id: str):
    """The still that came with the recording, from our own copy rather than the platform."""
    path = poster_file(get_service(service_id))
    if path is None:
        raise HTTPException(404, "Bij deze dienst hoort geen afbeelding")
    return FileResponse(path)


@app.get("/services/{service_id}/source")
def read_service_source(service_id: str):
    service = get_service(service_id)
    if not service.sourceVideo:
        raise HTTPException(404, "Er is nog geen video geüpload")
    path = service_dir(service.id) / service.sourceVideo
    if not path.is_file():
        raise HTTPException(404, "De opname van deze dienst staat niet meer op de schijf. "
                                 "Upload hem opnieuw als je er nog fragmenten uit wilt halen.")
    return FileResponse(path)


@app.post("/services/{service_id}/transcribe", response_model=ServiceDetail)
def transcribe_service(service_id: str):
    service = get_service(service_id)
    if not service.sourceVideo or not service.sourceInfo:
        raise HTTPException(400, "Upload eerst een video")
    # Only the sermon, when somebody pointed it out. Fixed here, before the work starts, so
    # the run and the note of what it covered are about the same seconds.
    part = part_to_hear(service)
    begin = part.start if part else 0.0
    length = (part.end - part.start) if part else service.sourceInfo.duration
    # Before the first byte, not at eighty percent: a run that fills the disk costs the
    # work done so far and leaves nothing free to clean up with.
    try:
        room.check(room.for_transcribing(length), "Uitschrijven")
    except room.NotEnoughRoom as exc:
        raise HTTPException(507, str(exc)) from exc

    def work(job: Job, service: Service) -> None:
        job.message = SPEECH_PHASE[transcription.AUDIO]
        # The three phases run at different speeds, so the estimate only counts the last one.
        left = Estimator(after=transcription.EXTRACT_SHARE + transcription.MODEL_SHARE)

        seen = {"phase": ""}

        def on_progress(fraction: float, phase: str) -> None:
            if phase != seen["phase"]:
                seen["phase"] = phase
                job.start_phase()
            job.advance(fraction)
            wording = SPEECH_PHASE.get(phase, phase)
            job.message = left.note(fraction, wording) if phase == transcription.TEXT else wording

        # A scan, not the finished article: only a few minutes of an hour and a half ever
        # become clips, and those are written out again in process_selected, properly.
        how = transcription.scanning()
        began = time.monotonic()
        transcript = transcription.transcribe(
            service_dir(service.id) / service.sourceVideo, service_dir(service.id) / "work",
            on_progress=on_progress, duration=length, should_stop=job.check,
            start=begin, how=how,
        )
        # What this really took on this machine, so the readiness panel can stop guessing.
        # A run that resumed after a closed laptop counts the whole recording against the
        # time it took this once; the median over several services washes that out.
        took = time.monotonic() - began
        speed.remember(length, took, transcription.engine(), how.model)
        journal.note("uitschrijven", service=service.id, audio=length,
                     recording=service.sourceInfo.duration,
                     seconds=took, engine=transcription.engine(), model=how.model,
                     accurate=service.accurate)
        # The text came back counted from the start of the part. Everything after this, the
        # player, the timeline and the cutting, works in the seconds of the recording.
        service.heard = part
        save_service_transcript(service, transcription.moved(transcript, begin))
        if transcription.DEVICE_NOTE:
            # The card was asked for and could not be used. Saying so here is the difference
            # between "this is slow today" and "something is broken".
            service.warning = transcription.DEVICE_NOTE

    return run_service_job(service, "transcribing", "transcribed", work)


@app.put("/services/{service_id}/about", response_model=ServiceDetail)
def update_about(service_id: str, sermonTitle: str | None = Body(default=None, embed=True),
                 series: str | None = Body(default=None, embed=True),
                 preacher: str | None = Body(default=None, embed=True)):
    """What the preaching is about and who preached, when the church knows. Helps both passes.

    Only what is sent changes. The preacher is here because plenty of churches leave that
    field empty on Kerkdienstgemist, and a list of services that all read "Kerkdienst
    ochtend" tells one Sunday from the next by date alone.
    """
    service = get_service(service_id)
    if sermonTitle is not None:
        service.sermonTitle = sermonTitle.strip()
    if series is not None:
        service.series = series.strip()
    if preacher is not None:
        service.preacher = preacher.strip()
    save_service(service)
    return service_detail(service)


@app.put("/services/{service_id}/accuracy", response_model=ServiceDetail)
def set_accuracy(service_id: str, accurate: bool = Body(default=False, embed=True)):
    """Choose between the quick model and the one that hears more. Takes effect next run."""
    service = get_service(service_id)
    service.accurate = accurate
    save_service(service)
    return service_detail(service)


@app.put("/services/{service_id}/sermon-only", response_model=ServiceDetail)
def set_sermon_only(service_id: str, sermonOnly: bool = Body(embed=True)):
    """Say whether this recording is the sermon alone or a whole service. Takes effect at the
    next search; what was found before stays until then."""
    service = get_service(service_id)
    service.sermonOnly = sermonOnly
    save_service(service)
    return service_detail(service)


@app.put("/services/{service_id}/part", response_model=ServiceDetail)
def set_part(service_id: str, part: TimeRange | None = Body(default=None, embed=True)):
    """Point out where the sermon sits, so only that is written out. No part is all of it.

    Takes effect at the next run of writing out; the text that is there stays until then.
    """
    service = get_service(service_id)
    if not service.sourceVideo or not service.sourceInfo:
        raise HTTPException(400, "Upload eerst een video")
    if jobs.is_running(service.id):
        # The run that is busy saves the service when it ends, and would put the old part back.
        raise HTTPException(409, "De dienst wordt nog verwerkt, wacht even")
    if part is None:
        service.part = None
    else:
        try:
            service.part = part_within(part.start, part.end, service.sourceInfo.duration)
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc
    save_service(service)
    return service_detail(service)


@app.post("/services/{service_id}/analyze", response_model=ServiceDetail)
def analyze_service(service_id: str):
    service = get_service(service_id)
    transcript = load_service_transcript(service)
    if transcript is None:
        raise HTTPException(400, "Schrijf de dienst eerst uit")

    # Answers already paid for are kept here, so an interrupted or partly failed run does
    # not send the whole service to the model a second time.
    cache = service_dir(service.id) / "analysis"

    def work(job: Job, service: Service) -> None:
        def on_progress(fraction: float, message: str) -> None:
            job.advance(fraction)
            job.message = message

        began = time.monotonic()
        alone = sermon_alone(service)
        result = discovery.discover(transcript, on_progress, should_stop=job.check, cache_dir=cache,
                                    duration=service.sourceInfo.duration if service.sourceInfo else None,
                                    about=discovery.sermon_context(service), sermon_alone=alone)
        told = discovery.estimate(transcript, service.sourceInfo.duration if service.sourceInfo else None, alone)
        journal.note("zoeken", service=service.id, seconds=time.monotonic() - began, alone=alone,
                     windows=result.windows, failed=result.failed,
                     found=len(result.candidates),
                     shortlisted=sum(1 for c in result.candidates if c.shortlisted),
                     tokens=told.get("tokens"), cost=told.get("costEur"),
                     model=told.get("model"))
        # Read back what was cut by hand while this was running, before writing.
        service.candidates = keep_own(service.id, result.candidates)
        service.shape = result.shape
        service.warning = result.warning
        save_service(service)
        if not result.failed:
            # A clean run means the next "opnieuw zoeken" is meant as a fresh look.
            shutil.rmtree(cache, ignore_errors=True)

    return run_service_job(service, "analyzing", "ready", work)


@app.get("/services/{service_id}/status")
def read_service_status(service_id: str):
    """Small payload for polling: the transcript itself would be sent over and over."""
    service = get_service(service_id)
    job = jobs.get(service.id)
    status, error = service.status, service.error
    # The file says busy and the job that was doing it has stopped. That happens when writing
    # the status down failed, and it used to leave the page waiting on work that was over.
    # "idle" is left alone: the job may be a second from starting, and a job from before a
    # restart is put right at startup by recover_services.
    if status in BUSY_STATUS and job.status in ("error", "done", "cancelled"):
        if job.status == "error":
            status, error = "error", job.error or error or "Het werk is gestopt zonder reden."
        else:
            status = STOPPED_AT.get(status, "ready")
    return {
        "status": status,
        "error": error,
        "warning": service.warning,
        "job": job.to_dict() if job.status == "running" else None,
        "candidates": len(service.candidates),
        "clips": len(service.clips),
    }


@app.post("/services/{service_id}/stop", response_model=ServiceDetail)
def stop_service_job(service_id: str):
    """Stop the transcription, the analysis or the clip cutting that is running."""
    service = get_service(service_id)
    if not jobs.cancel(service.id):
        raise HTTPException(409, "Er is niets bezig voor deze dienst")
    return service_detail(service)


@app.delete("/services/{service_id}/clips/{project_id}", response_model=ServiceDetail)
def remove_clip(service_id: str, project_id: str):
    """Throw away one clip made from this service, usually an older version of a fragment.

    Processing a fragment again makes a second clip next to the first, and the first is then
    mostly in the way. Only clips of this service can go this way, and not while anything is
    still working on them.
    """
    service = get_service(service_id)
    if not any(c.projectId == project_id for c in service.clips):
        raise HTTPException(404, "Deze clip hoort niet bij deze dienst")
    if jobs.is_running(service.id):
        raise HTTPException(409, "De dienst wordt nog verwerkt, wacht even")
    keys = (project_id, transcribe_key(project_id), track_key(project_id), post_key(project_id))
    if project_id in rendering_now or any(jobs.is_running(key) for key in keys):
        raise HTTPException(409, "Aan deze clip wordt nog gewerkt. Wacht tot dat klaar is.")
    folder = project_dir(project_id)
    if folder.is_dir():
        shutil.rmtree(folder)
    service.clips = [c for c in service.clips if c.projectId != project_id]
    save_service(service)
    return service_detail(service)


@app.get("/services/{service_id}/candidates", response_model=list[ClipCandidate])
def read_candidates(service_id: str):
    return get_service(service_id).candidates


def name_the_new(candidates: list[ClipCandidate]) -> None:
    """Give every hand-cut moment that arrives without one an id of its own, in place.

    The browser cuts a fragment out of the transcript and has nothing to call it. Numbering
    happens here so two tabs open on the same service cannot both invent "eigen-01".
    """
    taken = {c.id for c in candidates if c.id}
    n = 0
    for cand in candidates:
        if cand.id:
            continue
        while True:
            n += 1
            fresh = f"eigen-{n:02d}"
            if fresh not in taken:
                break
        cand.id, cand.source = fresh, "self"
        taken.add(fresh)


def merged(before: list[ClipCandidate], sent: list[ClipCandidate]) -> list[ClipCandidate]:
    """The browser's list, plus what the search found while the browser was not looking.

    Someone reading the transcript keeps cutting fragments while the search is still
    running, and their browser sends the list as it last knew it, which is the list from
    before the search came back. Writing that down as-is would throw the search away. So a
    moment the browser has not seen is added instead of dropped. Nothing that was meant to
    go comes back: the browser only ever removes its own, and its own it has by definition
    seen.
    """
    known = {c.id for c in sent}
    unseen = [c for c in before if c.id and c.id not in known and c.source != "self"]
    return sent + unseen


def keep_own(service_id: str, found: list[ClipCandidate]) -> list[ClipCandidate]:
    """What a finished search should leave behind: the hand-cut moments, then its own.

    The search holds the service as it was when it started, which can be a minute or more
    ago. Anything cut by hand since then is on disk and nowhere else, so it is read back
    rather than overwritten. Hand-cut ones go first: somebody chose those on purpose, and
    a ranking they were never part of should not push them down the page.
    """
    current = load_service(service_id)
    own = [c for c in current.candidates if c.source == "self"] if current else []
    taken = {c.id for c in own}
    return own + [c for c in found if c.id not in taken]


@app.put("/services/{service_id}/candidates", response_model=list[ClipCandidate])
def update_candidates(service_id: str, candidates: list[ClipCandidate]):
    """Save user adjustments: selection, boundary changes, and moments cut by hand.

    This is allowed to run while the search is running. Reading the transcript and cutting
    your own moments is the thing to do with those minutes, and it would be a poor reward
    to refuse to save them.
    """
    service = get_service(service_id)
    if service.status == "processing":
        raise HTTPException(409, "De clips worden gemaakt, wacht even")
    duration = service.sourceInfo.duration if service.sourceInfo else None
    name_the_new(candidates)
    seen: set[str] = set()
    for cand in candidates:
        if cand.end <= cand.start or cand.start < 0 or (duration and cand.end > duration + 0.5):
            raise HTTPException(400, f"Ongeldig begin of einde bij fragment {cand.title or cand.id}")
        if cand.id in seen:
            raise HTTPException(400, f"Twee fragmenten met hetzelfde kenmerk: {cand.id}")
        seen.add(cand.id)
    service.candidates = merged(service.candidates, candidates)
    save_service(service)
    return service.candidates


def write_out(project: Project, accurate: bool = False, on_progress=None, should_stop=None,
              quiet: bool = True) -> Project:
    """Listen to this clip again, carefully, and replace the scan's words with what it hears.

    The service was read once, quickly, to find the moments. Those words are good enough to
    choose by and too rough to put on screen, so the half-minute that became a clip is heard
    again at the careful setting. Over a clip that costs seconds; over the whole service it
    would have cost the best part of an hour.

    The rough words are already on the clip, sliced out of the service transcript, so a pass
    that fails leaves something readable behind rather than an empty editor.

    `on_progress(fraction, message)` is the same shape as follow_speaker's, so the step that
    runs both can hand them the same function.
    """
    try:
        source, start, length = clips.source_of(project)
        if project.sourceInfo is None or not project.sourceInfo.hasAudio:
            return project
        said = (lambda f, phase: on_progress(f, SPEECH_PHASE.get(phase, phase))) if on_progress else None
        heard = transcription.transcribe(
            source, project_dir(project.id) / "work", on_progress=said,
            duration=length, should_stop=should_stop, start=start,
            how=transcription.writing(accurate),
        )
        if heard.segments:
            # And read back in its sentence, with a little of the service around it. A
            # speech model hears sounds; only something reading the line knows that one word
            # can follow "de brief aan de". It may swap misheard words and nothing else, and
            # what it swapped is not marked: the text just reads as it was said.
            first = heard
            heard, swapped = polish.polish(heard, polish.context_for(project))
            polish.note(project_dir(project.id) / "work", first, swapped)
            offer_hook(project, heard)
            save_transcript(project, heard)
    except Cancelled:
        raise
    except Exception as exc:  # noqa: BLE001  the rough text stands; the clip is still usable
        print(f"[uitschrijven] {project.id}: {exc}")
        if not quiet:
            raise
    return project


def framing_from(project: Project, found: Track) -> CropWindow:
    """The window a found path asks for: its zoom, its height, and a sensible fallback x.

    Only x moves while the clip plays, so zoom and y are set once, here. x is set to where
    the speaker mostly was, which does nothing while the frame is following and puts the
    window in a useful place the moment somebody switches to framing it themselves.
    """
    base = project.crop or renderer.default_crop(project.sourceInfo, project.output)
    middle = statistics.median(found.x) if found.x else base.x
    return CropWindow(x=round(middle, 4),
                      y=found.y if found.y is not None else base.y,
                      zoom=found.zoom if found.zoom else base.zoom)


def follow_speaker(project: Project, on_progress=None, should_stop=None, quiet: bool = True) -> Project:
    """Look through a clip for the speaker and keep the path, if it is worth keeping.

    Cutting a service into clips does this for every clip, and a clip that will not follow
    is no reason to hold up the rest, so there `quiet` swallows the failure and leaves the
    project as it was. Someone who pressed the button themselves is waiting for an answer,
    and gets the reason instead.
    """
    try:
        source, start, length = clips.source_of(project)
        if project.sourceInfo is None:
            return project
        found = tracking.build(source, project.sourceInfo, project.output, project.crop or
                               renderer.default_crop(project.sourceInfo, project.output),
                               start=start or None, length=length,
                               on_progress=on_progress, should_stop=should_stop)
        project.track = found
        project.cropStrategy = "tracked" if found.enough else "static"
        if found.enough:
            project.crop = framing_from(project, found)
        save_project(project)
    except Cancelled:
        raise
    except Exception as exc:  # noqa: BLE001  the clip is fine, it just will not follow
        print(f"[volgen] {project.id}: {exc}")
        if not quiet:
            raise
    return project


def track_key(project_id: str) -> str:
    """Looking for the speaker has its own progress, apart from rendering this clip."""
    return f"{project_id}:track"


@app.post("/projects/{project_id}/track")
def track_project(project_id: str):
    """Look for the speaker in this clip. Used for a clip that arrived on its own."""
    project = load_project(project_id)
    if project is None:
        raise HTTPException(404, "Clip niet gevonden")
    if project.sourceInfo is None:
        raise HTTPException(400, "Upload eerst een video")
    if jobs.is_running(track_key(project.id)):
        raise HTTPException(409, "Er wordt al naar de spreker gezocht")

    def work(job: Job) -> None:
        job.message = "De spreker wordt gezocht"

        def on_progress(fraction: float, message: str) -> None:
            job.advance(fraction)
            job.message = message

        follow_speaker(project, on_progress, job.check, quiet=False)

    return jobs.start(track_key(project.id), work).to_dict()


@app.get("/projects/{project_id}/track")
def read_track(project_id: str):
    """Where the tracking run got to, so the clip page can wait for it."""
    project = load_project(project_id)
    if project is None:
        raise HTTPException(404, "Clip niet gevonden")
    return {"job": jobs.get(track_key(project.id)).to_dict(), "cropStrategy": project.cropStrategy,
            "track": project.track.model_dump() if project.track else None}


@app.post("/services/{service_id}/process-selected", response_model=ServiceDetail)
def process_selected(service_id: str):
    """Hand every selected candidate to the existing clip pipeline (clips.create_clip)."""
    service = get_service(service_id)
    if not service.sourceVideo:
        raise HTTPException(400, "Upload eerst een video")
    selected = [c for c in service.candidates if c.selected]
    if not selected:
        raise HTTPException(400, "Er zijn geen fragmenten gekozen")
    longest = max((c.end - c.start for c in selected), default=0.0)
    try:
        room.check(room.for_clips(longest, len(selected)),
                   f"{len(selected)} fragment{'en' if len(selected) > 1 else ''} klaarzetten")
    except room.NotEnoughRoom as exc:
        raise HTTPException(507, str(exc)) from exc
    source = service_dir(service.id) / service.sourceVideo
    transcript = load_service_transcript(service)

    def work(job: Job, service: Service) -> None:
        # Two slow steps per clip, over the same seconds of the recording, so half of the
        # clip's share of the bar goes to each. Both run at a steady rate, which is what
        # makes the time left worth printing.
        left = Estimator(settle=8.0)
        each = 1 / len(selected)
        began = time.monotonic()
        # Which of the suggestions were taken, counted against how many the app offered and
        # how many it put first. This is the number the whole pilot is for.
        offered = len(service.candidates)
        shortlisted = [c.id for c in service.candidates if c.shortlisted][:5]
        from_top5 = sum(1 for c in selected if c.id in shortlisted)
        own = sum(1 for c in selected if c.source != "found")
        for n, cand in enumerate(selected, start=1):
            job.check()
            share = (n - 1) * each
            job.advance(share)
            job.message = left.note(share, f"Fragment {n} van {len(selected)} wordt klaargezet")
            project = clips.create_clip(
                source, cand.start, cand.end, transcript, title=cand.title,
                origin=ClipOrigin(serviceId=service.id, candidateId=cand.id, start=cand.start, end=cand.end),
                source_info=service.sourceInfo,
            )

            def told(fraction: float, message: str, n=n, share=share, part=0.0) -> None:
                at = share + each * (part + fraction / 2)
                job.advance(at)
                job.message = left.note(at, f"Fragment {n} van {len(selected)} · {message}")

            # The service was read quickly to find this moment; now it is heard properly,
            # over half a minute instead of an hour and a half.
            write_out(project, service.accurate, told, job.check)
            # And the framing is worked out here too, in a step where you are already
            # waiting, so the clip opens with the speaker followed rather than lost.
            follow_speaker(project, lambda f, m, told=told: told(f, m, part=0.5), job.check)
            service.clips.append(ProcessedClip(
                candidateId=cand.id, projectId=project.id, title=cand.title, start=cand.start, end=cand.end,
                createdAt=datetime.now(timezone.utc).isoformat(timespec="seconds"),
            ))
            for c in service.candidates:
                if c.id == cand.id:
                    c.selected = False
            save_service(service)

        journal.note("clips", service=service.id, seconds=time.monotonic() - began,
                     offered=offered, made=len(selected), fromTop5=from_top5, ownCuts=own,
                     accurate=service.accurate)

    return run_service_job(service, "processing", "complete", work)


# Fonts and the outro template, used by the preview.
@app.get("/templates/{path:path}")
def template_file(path: str):
    """A file of the church's own (a logo, the end screen) or else one that came with the app.

    Two folders behind one address: the church's work no longer lives in the app folder
    (places.py), and the interface should not have to know which of the two a file is in.
    """
    for base in (OWN_TEMPLATES, TEMPLATES_DIR):
        target = (base / path).resolve()
        if target.is_relative_to(base.resolve()) and target.is_file():
            return FileResponse(target)
    raise HTTPException(404, "Niet gevonden")

# Serve the built frontend when it exists (npm run build), so one process runs the whole app.
dist = ROOT / "frontend" / "dist"
if dist.is_dir():
    app.mount("/", StaticFiles(directory=dist, html=True), name="frontend")
