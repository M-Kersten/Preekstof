# Preekstof

Turns a short Dutch church-service clip into a finished vertical video (1080×1920, H.264 + AAC, 30 fps) for Instagram Reels and YouTube Shorts. Everything runs locally.

Not open source. See [LICENSE](LICENSE) for what a pilot church and Donkey Mobile may do with
it, and [NOTICE](NOTICE) for whose work it is built on. What changes per version is in
[CHANGELOG.md](CHANGELOG.md); the version you are running sits at the bottom of the readiness
panel in the app bar.

```text
Upload video → Transcribe Dutch speech → Edit subtitles → Choose subtitle style
→ Preview 9:16 crop → Add church outro → Render final MP4
```

Part 1 uses a **static** centre crop. Person tracking and animated camera movement are reserved for Part 2 (see "Part 2 hooks" below).

There are two places in the app bar, **Dienst › Clip**, in the order the work goes through them:

- **Dienst** (full service): bring in a complete recording (60–120 minutes) by pasting the link the church already publishes it at or by uploading the file, let the AI suggest clip-worthy moments, review and adjust them, and send the ones you pick into the clip editor. See "Full service clip discovery" below.
- **Clip**: the single-clip editor described above. Clips cut from a service open here, and a
  short fragment you already have can be dropped in directly.

## Quick start (no technical knowledge needed)

The simplest is the desktop app: install it and double-click, and Preekstof opens in a
window of its own, with everything inside, FFmpeg included.

- Mac with an Apple chip, macOS 14 or newer: [`Preekstof.dmg`](https://github.com/M-Kersten/Preekstof/releases/latest/download/Preekstof.dmg)
- Windows 10 or 11, 64-bit: [`Preekstof-Setup.exe`](https://github.com/M-Kersten/Preekstof/releases/latest/download/Preekstof-Setup.exe)

How it is built and what to click the first time is in [desktop/README.md](desktop/README.md).
The zips below remain: the same app in the browser, started with start.bat or
start.command, and the only way on an Intel Mac.

The pages to send a church to are in `site/`, published by `.github/workflows/pages.yml` from
the release branch once GitHub Pages is switched on (**Settings → Pages → Source: GitHub
Actions**). Two pages, in Dutch, sharing `site.css` and `site.js`, with no build step:

- `index.html`, the start page: what Preekstof does beside a phone that swipes through real
  clips, the film, the three steps with pictures of the app, and the downloads. The big
  button names the visitor's computer.
- `installeren.html`: the steps for Windows and the Mac with the warnings drawn out, the first
  start, what a computer needs and what to do when something sticks. A download button on
  the start page lands here, on the right tab, and the download starts from here.

The clips in the phone are `site/beeld/feed-*.mp4`, a few seconds of each, made from clips the
app rendered by `python -m tools.site_clips a.mp4 b.mp4 c.mp4`; it also writes the list in
`index.html`. Only clips of somebody who agreed to be on the site belong there. The other
pictures in `site/beeld/` are screenshots of the app, made with a test service over a still of
the speaker that is already in the film. The workflow copies every file in, and
`tests/test_site.py` fails when one is missing there.

1. Download the one for your computer from the newest release. The names never change, so
   these links always give the newest:
   - Windows: [`Preekstof-Windows.zip`](https://github.com/M-Kersten/Preekstof/releases/latest/download/Preekstof-Windows.zip)
   - Mac with an Apple chip, macOS 14 or newer: [`Preekstof-Mac.zip`](https://github.com/M-Kersten/Preekstof/releases/latest/download/Preekstof-Mac.zip)
   - Mac with an Intel processor, macOS 12 or newer: [`Preekstof-Mac-Intel.zip`](https://github.com/M-Kersten/Preekstof/releases/latest/download/Preekstof-Mac-Intel.zip)

   The macOS each needs is measured from its own binaries when it is built and written into
   its `bundle.json`; start.command says so on an older Mac. The Intel one is built with
   `--macos 12.0`, so pip takes the wheels that run there (numpy has a build for 14 next to
   one for 10.13, and on the runner it would take the first). Every Mac with an Apple chip
   runs macOS 14, so that one takes the newest.

   Each carries its own Python with the packages already installed, so nothing else has to be
   on the machine. `preekstof-<versie>.zip` is the plain one: the same app without a Python,
   for any other computer or for whoever would rather use their own.
2. Unzip it wherever you like, open the `Preekstof` folder and start it:
   - **Windows**: double-click `start.bat`. SmartScreen does not know the app yet: **Meer info →
     Toch uitvoeren**, once. Ticking **Blokkering opheffen** under the zip's properties before
     unpacking avoids the warning altogether.
   - **macOS**: double-click `start.command`. macOS 15 stops it the first time: **Gereed**, then
     **System Settings → Privacy & Security → Open Anyway**. On macOS 14 and older, Control-click
     it and choose **Open**. start.command then clears the quarantine flag from the rest of the
     folder, so the Python inside is allowed to run.
3. The first start fetches what a download is not allowed to carry (see NOTICE): FFmpeg into
   `tools/ffmpeg/`, and PyAV, whose wheel carries an FFmpeg built with x264 and x265. The speech
   model (about 460 MB) comes down in the background while the app opens, and the readiness
   panel shows how far it is. With the plain zip the first start also installs the Python
   packages, and a Python when there is none (winget on Windows, Homebrew on a Mac).
4. The browser opens at http://localhost:8000. Close the black window to stop the app.

The first time the app opens it walks through what it needs: who looks for the moments (Claude,
with an API key, or a model on this computer), the name of the church, and the church's number
on kerkdienstgemist.nl. The key is tried against the API
before it is written down, so a mis-pasted one says so on the spot rather than twenty minutes
into the first run, and it takes effect without a restart. Everything asked there stays
editable afterwards. The choice and the key are in a window of their own, **Instellingen → Momenten zoeken**: it says
whether there is a key, takes a new one (tried the same way before it is kept) and can take it off
the computer again. The readiness check sends you there with a **Sleutel invullen** button when the
key is what is missing, and both the check and a failed analysis name that window instead of
config.env. The church details are under **Instellingen → Kerk en huisstijl**, and
**Instellingen → Eerste stappen opnieuw** walks through the welcome again with what was filled in
already in place.

### Where a church's own work lives

Not in the app folder. Everything a church makes or sets up lives in a folder of its own,
`~/Preekstof` (`C:\Users\<naam>\Preekstof` on Windows), so a new version can replace the app
folder whole:

```text
~/Preekstof/
  config.env      the settings and the API key (made on first start from config.example.env)
  projects/       clips
  services/       full services
  logs/           what the black window said, runs.jsonl, the self-test, installatie.log
  templates/      the church's own: brands/, logos/, music/, church.json, outro.json and the
                  end-screen videos, woordenlijst.json, speed.json, verbeteringen.json
  updates/        a new version while it downloads
```

Where this README names `config.env`, `projects/`, `services/`, `logs/` or a church's own file
under `templates/`, it means the one in that folder. What ships with the app (fonts, the music
library, the `.example.json` files) stays in the app's own `templates/`, and `/templates/...`
serves the church's copy first and the shipped one after. `PREEKSTOF_DATA` puts the folder
elsewhere; it is not in Documents on purpose, because OneDrive and iCloud sync that and a
service recording is two gigabytes. The launcher moves an older install's files across once,
without overwriting anything, and says so in the black window (`backend/places.py`). The
tests point `PREEKSTOF_DATA` at a temporary folder, so they never touch a real one.

What goes where, in one page a church council can read, is `PRIVACY.md`; the short version
sits in the app next to the cost estimate. A church that will not send transcript text
anywhere picks **Deze computer** under **Instellingen → Momenten zoeken**; see
[A model on the church's own computer](#a-model-on-the-churchs-own-computer).

The built web interface is committed in `frontend/dist`, so Node.js is not needed to run the app. Developers who change the frontend run `npm run build` in `frontend/` and commit the result.

### Updating

On every start the app asks GitHub once whether there is a newer release, and says so in the
black window. The readiness panel says it as well, with a **Bijwerken** button: it fetches the
download for this computer (`bundle.json` in the app folder says which; the plain zip has none
and gets the plain zip), checks it against the digest GitHub gives, and unpacks it into
`.update/` next to the app. **Nu opnieuw starten** then stops the server with exit code 75;
start.bat or start.command put the new files in place and start again, and the open page
reloads itself once the new version answers. The church's folder is not touched. The bundled
Python is swapped whole rather than merged, and the old one goes back if copying fails. On
Windows a copy of `tools/apply-update.bat` in TEMP does the copying, because cmd reads
start.bat while it runs; start.command keeps everything in functions for the same reason with
bash. A git checkout is told to `git pull` instead.

Nothing installs itself: somebody presses the button. A church rebuilding unattended at ten to
ten on a Sunday morning is a worse outcome than a church running last month's version. No
internet, or GitHub not answering, means the app starts without mentioning updates at all.

### Making a release

For whoever maintains this: bump `backend/version.py`, write what changed in `CHANGELOG.md`,
commit, then `git tag v0.12.0 && git push origin v0.12.0`, or run **Actions → release → Run
workflow** with the number. `.github/workflows/release.yml` refuses a number that does not match
`version.py`, or a committed `frontend/dist` that is not what the code builds. It builds the
plain zip on Linux, the Windows download on Windows (the embeddable Python from python.org)
and the Mac downloads on an Apple-chip and an Intel runner (python-build-standalone), with
`tools/release.py --bundle`. Each is then unpacked and started the way a church would, through
its start script, by `tools/check_bundle.py`: a first start with `--smoke` down to a rendered
clip with the words written out by the tiny model, then an update put in place and a restart. Only
when every one passes is the release published, at once and as the latest, so the download page
and the update button see it straight away.
Untick **publish** in the Actions form to build and check without making a release. The
Intel Mac is allowed to fail, for the day its wheels stop being made; the rest is not.

The launcher takes two flags for this: `--prepare` only installs the packages (what the
release build runs), `--smoke` starts the app, checks that it answers, serves the interface
and the fonts and can render a clip with subtitles, and stops.

## Requirements

- Python 3.11+
- Node.js 20.19+ or 22.12+ (what Vite 8 asks for; version 22 is the safe choice). Only the build
  needs it: `frontend/dist` is committed, so a machine without Node still runs the app.
- FFmpeg with libass, libx264 and AAC (`ffmpeg` and `ffprobe` on `PATH`)
  - macOS: `brew install ffmpeg`
  - Ubuntu/Debian: `sudo apt install ffmpeg`
  - Windows: a full build from https://www.gyan.dev/ffmpeg/builds/ (added to `PATH`)

The first transcription downloads the faster-whisper model (default `small`, roughly 460 MB) into the Hugging Face cache, and says so while it happens: *Spraakmodel wordt opgehaald · 147 van 484 MB · dit gebeurt één keer*. After that no network access is needed.

### How long a service takes, measured

Transcription is the long pole, and the most common way a pilot fails is a computer that is
too slow and an expectation nobody set. So the readiness panel states a number for the machine
it is running on, before the first upload. The table it falls back to holds only machines that
were really timed, with the `small` model on a real Dutch service:

| Machine | Engine | Seconds of work per second of audio | A service of 90 minutes |
| --- | --- | ---: | ---: |
| 4-core x86_64 (a container, 493 s of preaching) | faster-whisper, processor | 0.20 | 18 minutes |
| Apple Silicon, processor | faster-whisper | not measured | — |
| Apple Silicon, graphics chip | mlx-whisper | not measured | — |
| NVIDIA card | faster-whisper, CUDA | not measured | — |

The rows that say *not measured* say that on purpose. A guessed row is worse than no row,
because it is the number a church plans its Sunday around. Filling one in: run a real service,
open `templates/speed.json`, and add the number to `MEASURED` in `backend/speed.py` with the
processor as `platform.processor()` reports it.

Until a machine has written out one service, the panel quotes the table as a range and says it
is an indication. From the second service onwards it quotes the median of what this computer
has really done, which cannot be argued with. Over two hours for one service is not green:
that is not slow, it is unusable, and the panel says so.

Dutch church words are fed to the speech model through `templates/woordenlijst.json`, shared by
every church; `templates/woordenlijst.example.json` is the shipped copy, with the reasoning at the
top of the file.

**The prompt has a hard limit and it is smaller than it looks.** Whisper reads the *last* 223
tokens of an `initial_prompt` and drops the rest without a word
(`previous_tokens[-(max_length // 2 - 1):]` in faster-whisper's `get_prompt`). That is about 510
characters of Dutch church vocabulary. A longer list is not a better one: past the limit it is the
head that disappears, so a 1300-token list of everything leaves the model with whatever happened to
land at the end.

**There is a second budget of the same size.** The same `get_prompt` takes `hotwords` and gives it
its own 223 tokens next to the prompt rather than a share of it, so the two together carry roughly
twice what either can. It is cut off at the *other* end (`hotwords_tokens[:max_length // 2 - 1]`),
which is why the two lists in `templates/woordenlijst.json` run in opposite orders: `words` is
droppable-first because the prompt keeps its tail, `hotwords` is precious-first because this keeps
its head.

Whatever the prompt has no room for goes there by itself, and with the shipped list that is thirty
of the seventy words, every Bible book among them. Measured with the `small` model at the settings
the scan really uses (`WHISPER_SCAN_BEAM=1`), on two spoken sentences, counting the church words
that came back:

| | zin 1 (8 woorden) | zin 2 (12 woorden) |
| --- | ---: | ---: |
| no prompt at all | 0 | 7 |
| `initial_prompt` only (up to 0.9.0) | 0 | 7 |
| prompt plus `hotwords` | 4 | 11 |

Two sentences of synthetic speech, so the size of the gain is not measured, only its direction.
What is certain without measuring anything is that thirty words which reached the model nowhere
at all now reach it. Worth reading twice: on sentence 1 the prompt on its own scored the same as
no prompt, which is what a list looks like once everything in it has fallen off the front.

On a Mac with mlx-whisper there is no second budget: mlx takes `initial_prompt` and nothing else,
so that path keeps only what fits in the prompt.

**And a third place, where there is no budget at all.** Both of the above bias a model that hears
sounds. Neither of them knows that only one word can follow "de brief aan de", which is why "de
brief aan de eveneers" survives every amount of biasing. So after a clip has been heard properly,
its subtitles are read back once by a language model, which has the sentence in front of it and no
size limit. It reads them in a little of the service: about two minutes before and after the clip
from the quick scan, the names that come back at least twice in the whole service (picked out
locally, so the hour itself is not sent), what the church wrote about the service, and the word
list. Around 2,000 to 3,000 tokens per clip. A clip uploaded on its own, or written out again from the editor, is
read back the same way, with only the word list when there is no service around it.

That pass may swap a word and do nothing else. A swap happens only when what it replaces really
stands in that line, the two are the same number of words, they look enough alike to be a
mishearing rather than a different word, and any name it brings in is on the word list, said in the
service, written on the service page or in the Bible (`backend/bijbelnamen.py`, checked against but
never sent). An ordinary word needs no list: "het zout de aarde" may become "het zout der aarde".
It cannot invent a name, cannot rewrite a sentence and cannot tidy the grammar of a preacher who
changed direction halfway, because subtitles sit under the face of a real person and have to say
what was said (`backend/polish.py`). What it changed is not marked in the editor; the text before
it is kept in the clip's `work/nagelezen.json`.

One word for one word is also what keeps the karaoke caption honest: `subtitles.word_times` uses
whisper's own per-word timings while the count still matches the text. The one exception is a word
whisper split or joined ("kerk en raad" is "kerkenraad" with the spaces in the wrong place); that
caption falls back to spreading words by length, exactly as a line corrected by hand does.

A swap to a word on the list that it makes twice becomes an ordinary entry in the church's
`corrections`, after which the plain string replacement handles it. A fix read from the sentence
never does: "de" was "der" in that line and is "de" in the next. Costs about a tenth of a cent per
clip. `POLISH_CLIPS=0` in `config.env` turns it off and leaves the words exactly as heard.

So the file holds `words` in groups, ordered from droppable to precious inside each group and
between them, and `initial_prompt()` trims from the front until what is left fits. Words the model
already gets right earn nothing and are left out; what is in there is what it gets wrong. A church's
own names (preachers, series, locations, set under **Kerk en huisstijl → Woorden**) go last and are never
trimmed, because a preacher's name is the one thing the model cannot guess.

Whatever does not fit goes in `corrections` instead, applied to the finished text, where nothing
limits the length. A correction only goes in when the misheard form is not itself a Dutch word, or
when it is purely a matter of capitals: "heerder" → "herder" is safe, "heller" → "herder" is not,
because *heller* is a word.

Measured on ninety seconds of preaching about a shepherd, counting how often "herder" came out
right:

| prompt | right | wrong |
| --- | --- | --- |
| no prompt at all | 2 | 3 |
| the old list | 0 | 5 |
| the list now | 2 | 3, all of them "heerder" |
| the list now, after `corrections` | 5 | 0 |

The old list was worse than no prompt, because it spent the budget on words the model already knew
and never mentioned a shepherd.

On top of it, each brand keeps **its own words**, edited under **Kerk en huisstijl → Woorden**: who preaches here, the series that are running, the hymnals they sing from, the locations. Those go into the prompt in front of the audio, which is where names are won or lost.

And the app learns. When you correct a subtitle line, it compares your version with the machine's and works out which words actually changed. A word that sounds like what it replaced ("brie" for "Bree") or that only gained a capital in the middle of a line ("heilige geest" for "Heilige Geest") is offered back: **Zal ik dit onthouden?** Say yes and it goes in the church's list, so next Sunday it comes out right. A rewritten sentence, an added or dropped word, and sentence case at the start of a line are all left alone, because none of them teaches the model to hear.

Filling in **waar gaat het over** and **serie** on a service before transcribing helps twice: the speech model gets the words, and both analysis passes know what the preaching is about.

## Developer setup

```bash
# backend
python -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r backend/requirements.txt

# frontend
cd frontend && npm install && cd ..
```

## Run

Development, two processes:

```bash
uvicorn backend.main:app --reload --port 8000     # from the repository root
cd frontend && npm run dev                        # http://localhost:5173
```

Single process, after building the frontend:

```bash
cd frontend && npm run build && cd ..
uvicorn backend.main:app --port 8000              # http://localhost:8000
```

Environment variables for transcription:

| Variable | Default | Notes |
| --- | --- | --- |
| `WHISPER_MODEL` | `small` | `tiny`, `base`, `small`, `medium`, `large-v3`. `small` is a good CPU trade-off. |
| `WHISPER_MODEL_ACCURATE` | `medium` | Used for the clips of a service with **Nauwkeuriger uitschrijven** ticked. |
| `WHISPER_SCAN_BEAM` | `1` | Decoder beam for the scan of a whole service. Put it back to `5` to listen as carefully as the clips do. |
| `WHISPER_CLIP_BEAM` | `5` | Decoder beam for the clips people actually read. |
| `WHISPER_BACKEND` | `auto` | `mlx` on an Apple Silicon Mac that has it installed, `faster-whisper` everywhere else. Name one to settle it yourself. See [On a Mac](#on-a-mac-the-graphics-chip-instead-of-the-processor). |
| `WHISPER_DEVICE` | `cpu` | `cuda` for an NVIDIA card, or `auto` to take the card when it works and the processor when it does not. Not used by the `mlx` backend. See [When the graphics card will not cooperate](#when-the-graphics-card-will-not-cooperate). |
| `WHISPER_COMPUTE_TYPE` | `int8` on CPU, `float16` on GPU | |
| `WHISPER_BATCH_SIZE` | twice the core count, at most 8 | How many 30-second windows are decoded together. |
| `HF_TOKEN` | none | Optional [Hugging Face token](https://huggingface.co/settings/tokens). The speech model is public and downloads without one; a token only lifts the rate limit and makes the first download quicker. Without one their client prints "you are sending unauthenticated requests" on every run, which the app keeps out of the window because nothing is wrong. |

Transcription runs through faster-whisper's batched pipeline: windows go through the encoder
together instead of one after another. Measured on four cores with the `small` model over eight
minutes of Dutch speech, with identical output either way:

| batch | wall clock | speed |
| --- | --- | --- |
| one at a time | 139 s | 3.6× realtime |
| 2 | 72 s | 6.8× |
| 4 | 60 s | 8.3× |
| 8 | 58 s | 8.6× |
| 16 | 66 s | 7.5× (the cores are oversubscribed) |

That puts a 90-minute service at roughly ten minutes instead of twenty-five. The interface says
which phase it is in (pulling the audio out, loading the model, writing the text out) and, once it
has measured the speed of the current phase, how long is left. Batched decoding hands back several
minutes of text at a time, so the bar is carried forward at the measured rate between readings
rather than standing still and then jumping.

### Two passes: scanning a service, writing out a clip

Reading a whole service to find what is worth posting and writing out the words a viewer will read
are two different jobs, and only the second one is read by anybody. Three or four minutes of an
hour and a half ever become clips, so listening carefully to the other eighty-six is a wait nobody
is paid back for.

So the service is **scanned** once with the decoder running greedily (`beam_size=1`), and every
clip the user picks is **written out** again over its own half-minute at the careful setting, in
the step that cuts the clips, where a bar is already running. Measured on ninety seconds of Dutch
preaching with the church word list, `small` on four cores:

| | wall clock | words different |
| --- | --- | --- |
| careful (`beam_size=5`) | 24.1 s | — |
| scan (`beam_size=1`) | 14.0 s | 6% |
| one clip of 35 s, written out | 10.5 s | |

The waiting before the suggestions appear drops by **1.7×**; a clip costs about ten seconds more in
a step that was already running. Of those 6% different words, nearly all are a full stop that
became a comma. `base` and `tiny` were tried for the scan as well and dropped: at 35% and 48%
different they mangle names ("Wat die Jesus luikbaar wel ziet"), and the LLM reads this text to
decide what the preaching is about.

The clips come out better than before, not worse, because **Nauwkeuriger uitschrijven** now points
`medium` at the minutes that become clips rather than at the whole service. It used to cost several
times the whole transcription; it now costs seconds.

What this does to the *suggestions* has not been measured. `tools/evaluate.py` scores them against
services a church has actually posted from, and the only service in `evaluation/` is invented, with
a transcript that never went through a speech model. If the moments get worse, `WHISPER_SCAN_BEAM=5`
in `config.env` puts the scan back exactly where it was.

### On a Mac: the graphics chip instead of the processor

faster-whisper decodes through CTranslate2, which has a CUDA backend and no Metal one. On an
Apple laptop that means the whole transcription runs on the processor while the graphics chip sits
there doing nothing. MLX is Apple's own array library, and `mlx-whisper` runs the same Whisper
weights on that chip.

It is not part of the normal install, because `mlx` only exists for Apple Silicon and pulls in a
couple of gigabytes nobody else can use. On a MacBook:

```bash
.venv/bin/pip install -r backend/requirements-mac.txt
```

After that the app picks it up by itself; `WHISPER_BACKEND` in `config.env` overrules that in
either direction, and the readiness check in the app bar says which chip is doing the work. The
same `WHISPER_MODEL` names are used, resolved to the converted weights (`small` →
`mlx-community/whisper-small-mlx`), so a church that set `medium` gets the medium one here too.

MLX will not hand back a sentence at a time: it takes the audio, thinks, and answers when it is
finished. Over an hour and a half that would mean a bar that does not move, a **Stoppen** button
that does nothing and a closed laptop costing the lot, so `backend/mac.py` cuts the audio into
five-minute pieces and feeds them one at a time. Each cut goes looking for the quietest moment
within twenty seconds of where it wanted to land, so it does not fall in the middle of a word.
Progress, stopping and resuming then work exactly as they do on the other engine.

**How much quicker it is has not been measured here**, and no number is quoted for it: this
repository is developed on Linux, where `mlx` cannot even be installed. Measure it on your own
machine, on your own recording:

```bash
.venv/bin/python -m tools.speechbench opnames/dienst.mp4 --minutes 10
```

That runs both engines over the same audio, prints what each took and how much their words differ,
and leaves both transcripts side by side to read.

### When the graphics card will not cooperate

On Windows with an NVIDIA card, `WHISPER_DEVICE=cuda` can come back with

```text
Library cublas64_12.dll is not found or cannot be loaded
```

The card was found; cuBLAS was not. CTranslate2 links against the CUDA libraries without shipping
them, and pip installs them under `nvidia/` in a folder Windows does not search.

Two things now stop that being your problem. `start.bat` checks it at every start: when `config.env`
asks for the card (`WHISPER_DEVICE=cuda` or `auto`) and `nvidia-smi` reports one, the launcher
fetches `nvidia-cublas-cu12` and `nvidia-cudnn-cu12` if they are missing. That is about a gigabyte,
once. And `backend/gpu.py` adds those folders to the DLL search path before the model is built,
because pip alone leaves them somewhere Windows does not look.

On the default `WHISPER_DEVICE=cpu` none of that runs and nothing is downloaded, so a church on the
processor never waits for a gigabyte it has no use for. Ask for a card that is not there and the
launcher says so and carries on.

When it still fails, the processor takes over and the service says why, instead of the run ending
in a traceback. Transcription is then slower, and it happens. To install it by hand:

```bash
.venv\Scripts\python -m pip install nvidia-cublas-cu12 nvidia-cudnn-cu12
```

`WHISPER_DEVICE=auto` tries the card and drops to the processor by itself, which is the setting for
a machine you are not sure about. `WHISPER_DEVICE=cpu` never tries, and never mentions it.

## Using the app

The editing sits in four tabs beside the preview: **Ondertitels** (with the hook), **Beeld**, **Stijl** (with the logo) and **Muziek**. The tab you were on is kept for the visit, and the preview shrinks on a low screen until the buttons under it fit as well.

1. Drop a clip on the page. The original is stored under `projects/<id>/` and its metadata (size, duration, frame rate, audio) is read with ffprobe. The 9:16 preview appears right away.
2. Click **Transcribe**. Audio is extracted with FFmpeg and transcribed with faster-whisper, language forced to `nl`. Words are grouped into short caption-sized segments. This runs as a background job with a progress bar, so you can keep working and even reload the page while it runs.
3. Correct the subtitles. Each segment has editable start/end times (`mm:ss.s`) and text, plus **Split**, **Merge ↓** and delete. Click ▶ on a segment to jump the preview there. Edits are saved automatically.
4. Set the framing. The **Beeldkader** panel shows the whole source with the 9:16 output frame drawn on it, and two ways to place it. **Volg de spreker** lets the frame walk along the path found for this clip (see [Following the speaker](#following-the-speaker)); **Zelf kaderen** hands it back to you, so drag the frame (or drag the preview itself) to choose which part of the picture ends up in the reel, and use the zoom slider to crop in further or, at the low end, to fit the whole picture with black bars. Landscape clips start centred and filling the frame; portrait clips start with the whole picture visible. **Herstel** returns to that default.
5. Pick a style: font, weight, size (24–200), text colour, outline size and colour, optional dark translucent background, and how a line appears. Subtitles always sit bottom-centre, above the safe margin that Reels and Shorts overlay with UI. A bigger font spreads over more lines (up to three) before anything is scaled down, so turning the size up really does make the text bigger on screen.
6. Put the church logo in a corner if you want one. The **Logo in beeld** panel picks the corner, the width as a share of the frame, the opacity and the margin, and draws it straight into the preview. Files live in `templates/logos/` and are shared with the end screen.

   Subtitle style and corner logo are a **house style**, set once (`backend/house.py`). A change in one clip becomes the default of the active brand and goes along to every other clip that still had the old default and has no video yet; a new clip, from a service or on its own, starts from it. **Alleen voor deze clip** keeps one clip apart, both ways. The subtitles can also be set without a clip, under **Instellingen → Kerk en huisstijl → Ondertitels**; that goes through `PUT /house/style` and reaches the same clips a change in a clip would.
7. Click **Video maken**. Rendering runs as a background job with a progress bar. When it finishes, the window **Klaar om te delen** opens: the clip in each shape it can be made in, sharp stills to use as its cover, and the text to put under the post. See [After the render](#after-the-render-the-shapes-the-cover-and-the-text-under-the-post). It comes back later under **Delen en downloaden**.

The preview is an HTML `<video>` with `object-fit` mimicking the static crop and an HTML overlay for subtitles; it uses the same fonts and layout rules as the renderer. When the clip ends, the outro plays in the preview as well. Nothing is rendered until you click **Render video**.

### Subtitle animation

Each line can appear in one of four ways, with the speed (60–600 ms) set alongside it. The preview replays the animation on every line, using CSS keyframes that mirror the ASS tags in the render:

| Setting | What it does | ASS |
| --- | --- | --- |
| `none` | the line is simply there | no tags |
| `fade` | fades in and out | `\fad` |
| `pop` | starts at 72% and springs to full size | `\fscx`/`\fscy` with `\t` |
| `slide` | rises 40 px into place | `\move` |

### Captions that read like captions

Most social viewing is muted, so the captions are the clip. Three things make the difference
between something that looks made and something that looks generated.

**Where the line breaks.** Breaking at sixty characters puts the break wherever the counting
lands, which strands "van" or "de" at the end of a line. `transcription.chunk_words` now works
out how far a caption *could* run (on length, on time, and on a silence or a full stop, which
end one whatever the length says) and then scores every break inside that: a finished sentence
is worth most, a comma less, a real silence as much as a sentence, and a line is docked for
ending on one of the Dutch words that lean on what comes next. A good break halfway beats a bad
one at the limit, because the fullness of the line is worth only a couple of points.

Measured on ninety seconds of real preaching, against the old rule: lines ending on punctuation
went from 77% to 85%, and lines left hanging on a leaning word from three to one.

**Word-by-word highlighting.** `Style.highlight` lights each word as it is said, in
`Style.highlightColor`. Whisper's timings are kept on the segment for it (`Segment.words`) and
read back through `subtitles.word_times`, which falls back to spreading the words over the
caption by length when an edit has left the timings not matching the text. In the ASS file every
word carries its own colour and two `\t` switches, on when it is said and off after, rather than
karaoke tags (which colour everything said so far and leave it coloured) or a line per word
(which would restart the entrance animation on every word). `tests/test_render.py` renders a clip
and reads the pixels back to prove the highlight really walks along the line.

**What is wrong with a line, under the line.** The editor marks a caption running faster than
2.5 words a second, standing longer than 7 seconds, or holding a word this church has already
written down as a mishearing, and says which. `frontend/src/captionCheck.ts` holds the rules;
`GET /words` gives the browser the same corrections the transcription applies.

### The hook: the point first, then the clip

A clip opens where the thought opens, which is what makes it possible to follow and slow for
stopping somebody mid-scroll. So every clip can start with a hook: one sentence from later in the
clip in which the preacher says the point, or two or three when the point only stands together, a white flash of under half a second, and then
the clip from its first second (`backend/hooks.py`, `models.Hook`).

Claude reads the clip's subtitles once, after they have been read back, and proposes up to three
sentences, best first. Where a sentence sits is not the model's to say: the quote has to stand
word for word in what whisper heard, and its edges come from whisper's own word timings, with a
little room on each side and never into the next word. The first proposal that lasts between 1.5
and 10 seconds, comes from after the first six seconds and does not open on a word that leans on
what came before (the same `discovery.cold_open` the suggestions use) is taken. None passing is
no hook, which is a clip as it always was. A clip shorter than fifteen seconds gets none.

Claude's choice is a first proposal and nothing more. Every proposal that passes is kept beside it
(`Project.hookOptions`), so the editor lists the others to play and take with one click, without
asking again. Asking again sends what was offered before along as not wanted, so the answer is a
different sentence rather than the same one in other words; new proposals join the list and the
hook in use stays until somebody picks another. When none of them is it, the **Zelf kiezen** switch opens the
words of the clip, and any stretch of them can be made the hook by clicking its first and its last
word. The switch starts closed, because most of the time a proposal will do and a box of forty
words to click is clutter; it starts open when the hook is somebody's own or nothing was proposed. The browser cuts it with `hookEdges` in
`frontend/src/hook.ts`, a mirror of `hooks.edges` kept in step by `tests/mirror_cases.py`, so the
seconds shown while choosing are the seconds the video gets. While choosing it says how long the
hook would be, and warns when it is under 1.5 or over 10 seconds, comes from the opening seconds,
or opens on a word that leans on what came before (the same word list, compared in
`tests/test_hooks.py`). Inside it, the edges can still be moved by tenths of a second, folded
away under "Precies afstellen". A hook set by hand is never replaced by a new suggestion. `HOOK_CLIPS=0` in
`config.env` stops the question; the panel then offers choosing one yourself.

The renderer opens the recording a second time for those seconds, seeking straight to them, so the
clip itself is built exactly as without a hook. The hook gets its own captions (only the words
said inside it, counted from zero), its own piece of the speaker's path when the frame follows
(`renderer.track_commands` with an offset, under its own filter name because `sendcmd` talks to
every filter of the name it is given), a fade to white at its end and the clip a fade out of white
at its start. The two voices are joined and levelled together, so they come out equally loud.

Between the joining and the levelling sits one filter that changes no sample: `asettb=1/sr`
(`renderer.IN_SAMPLES`). A clip cut out of a service has its two voices joined at 192 kHz, in a
clock that counts microseconds, and `loudnorm` stamps the three seconds it looks ahead by counting
samples whatever the clock. Those seconds came out stamped into the first two thirds of a second,
with a hole after them. A player on a computer plays samples in order and never shows it; a
platform that obeys the timestamps squeezes the opening into a robot voice. `renderer.sound_drift`
measures how far a file's sound packets stray from an even beat; `tests/test_render.py` holds a
clip with a hook to it, the self test fails on it by name, and the smoke test of a release runs
that self test on the FFmpeg a volunteer gets. FFmpeg's warnings are no longer thrown away either:
what it grumbled about during a render that succeeded is printed once per kind, with a count.
A clip with a hook made before the fix carries the old way in its recipe (`formats.HOOK_SOUND`),
so the delivery window marks it as made before the last change.

## After the render: the shapes, the cover and the text under the post

A made clip is not a posted clip. Three questions are left at that point, and the window that opens
after **Video maken** answers them: which shape, which picture in front of it, and what to write
under it.

**Which shape.** The same clip comes in three shapes (`backend/formats.py`):

| Shape | Size | For |
| --- | --- | --- |
| Staand 9:16 | 1080×1920 | Reels, Shorts, TikTok, a WhatsApp status. Always made. |
| Tijdlijn 4:5 | 1080×1350 | the Facebook and Instagram timeline, as tall as a timeline lets a video be |
| Vierkant 1:1 | 1080×1080 | Facebook on a computer, the website, a newsletter |

Every shape is the same clip: the words, the framing (and the path it follows), the logo, the music
and the end screen all come along. The crop window keeps its centre and its zoom, so a wider shape
shows more of the church beside the speaker. Captions sit lower in the shorter shapes, because a
timeline lays nothing over the video and a Reel lays its buttons over the lowest sixth. The end
screen is drawn again for each shape from the same settings: the block of logo and lines keeps its
own spacing, moves to the middle of the shorter card, and is drawn smaller only when it would not
fit. A church that made its own `outro.mp4` gets that one behind every shape, with bars beside it,
unless it drops a hand-made `outro.4x5.mp4` or `outro.1x1.mp4` next to it.

A shape that is not made yet shows its framing straight away and is one click away. Ticking
**Voortaan altijd meemaken** makes it part of every **Video maken** after that. Each shape is written
down with a fingerprint of everything that went into it (`output/made.json`), so a shape made
before somebody fixed a word says so instead of being handed over as if nothing changed.

**Which picture in front of it.** Every platform shows one still of a video before it plays and
offers to pick it out of the video. That frame comes out of the compressed video wherever the
slider stopped, mid-word and soft; a volunteer wrote that it "zorgt vaak voor een vage thumbnail".
So **Omslag** offers up to five moments of the clip, found without being asked, and makes the one
that is clicked as a JPEG in all three shapes (`backend/cover.py`, `output/cover.jpg`,
`cover-4x5.jpg`, `cover-1x1.jpg`).

The still is cut from the recording, not from the made video: one encode from the camera, through
the clip's own colour correction and crop (the window where the path has it at that moment), with
the logo where the clip has it and no captions over it.

Which moments is measured. The clip is looked at about twice a second (every twelfth frame of 25,
counted rather than timed, so it is known to within a frame which moment was measured). In each
look YuNet finds the faces, the largest one inside the clip's window is taken as the speaker, and
the detail in and around that face is measured as the variance of its Laplacian: a head that moves
during the exposure holds less of it than the same head a moment later. Without a face the whole
window is measured, and such a frame loses to any frame with one. Moments on a change of camera
and at the very edges of the clip are marked down. The best are kept at least two seconds apart
(a twelfth of a long clip), and a moment that scores under 35% of the best is not offered to make
up the number. Around each proposal the frames are then read at the recording's own rate, and the
middle of the sharpest three in a row is taken, because a seek lands on a frame or its neighbour.

On a test clip in which a face alternately holds still and moves with motion blur, all five
proposals come from the still stretches; it takes 3.4 seconds for 20 seconds of 720p on four
cores, and making the three files half a second. **Zelf een moment kiezen** shows any other
moment as a small still while a slider moves, one frame at a time if wanted. A cover made before
the frame, the logo or the colour changed says so; a fixed word or another hook leaves it alone,
since neither is in the picture.

Not built: a title over the picture, and telling open eyes from shut ones.

**What to write under it.** The first time a clip is made, the model writes three texts from what is
said in it (`backend/posts.py`): a short one for Instagram, one with a bit more context for Facebook,
and a sentence or two to forward on WhatsApp. Next to them it writes a title for YouTube, one short
sentence, and one word to head the post with. Instagram and Facebook open with that word in capitals
and a raised dot, the way churches head their other posts: `GENADE · Wat je niet kunt verdienen ...`.
A church that does not head its posts turns that off with **Kop** under **Vaste regels bij elke post**.
The YouTube tab has the title in a field of its own, with its own copy button, and the Instagram text
as the description. It writes the body, the title and the word, and nothing else. The app then adds
the lines that have to be exactly right, from settings the church makes once:

- the link to the whole service: the one the church typed, otherwise the page the recording came
  from, otherwise the church's page on Kerkdienstgemist. Facebook, YouTube and WhatsApp get the
  link itself, Instagram gets "de link staat in onze bio";
- the church's own hashtags, and on Instagram two to four that belong to the clip. YouTube gets
  three, the number it shows above the title;
- the Bible passage, when the clip names one.

What the model writes is checked where it can be. A quote has to stand in the clip word for word,
or that text is replaced by a plain one built from the title; a title with such a quote gives way to
the clip's own title. A title is cut back to YouTube's hundred characters, a heading of more than two
words is dropped. A Bible passage has to be named in the
clip or in what the church said about the service; a chapter or verse that was not said, as a
number or as a word, is left off. Hashtags and links in the body are taken out again. Anything
somebody edits by hand is kept, and wins over the settings until **Opnieuw schrijven**.

Without a key the texts come from the clip's title and summary, and the window says which it is
showing. `WRITE_POSTS=0` in `config.env` makes that permanent. The tone (*je* or *u*), the hashtags
and the link sit in the window itself and under **Kerk en huisstijl → Delen**, where the hashtags
are typed one at a time like the service times: a space or Enter ends one, and the # is added.

## Bringing the recording in

One service is open at a time. **← Alle diensten**, above it, puts it away and brings the
start page back; it is not a delete, so the recording, its text and its clips stay where they
are and the service reappears under **Verder met een dienst**, which is `GET /services`. Each
entry there carries the `link` it was fetched from, so the church's Kerkdienstgemist list
marks a service that is already in as **Al binnen** with **Openen**, rather than offering to
fetch it a second time. A clip cut from a service has **← Terug naar de dienst** above it. Throwing one
away is still **Ruimte vrijmaken**, which knows which recordings are held by clips that have
not been made yet.

Two ways in, and the link is the default one. Most churches already publish the service, so
pasting that address saves finding the file on disk and waiting out a two-gigabyte copy.

The downloading is `yt-dlp`'s job (`backend/fetch.py`): YouTube, Vimeo, Facebook, a direct
link to an mp4 or an m3u8 playlist, and for a page it does not know it still reads that page
for an embedded player or an `og:video` tag. It runs as a job like the others, with progress
and a stop button, and the recording keeps the title the site gave it.

Some platforms hand their video only to their own player. **Kerkdienstgemist** is one, and
`backend/kerkdienstgemist.py` asks its player's question instead: the page address carries a
station id and a recording id, and
`GET https://api.<domain>/api/v2/stations/{station}/recordings/{recording}?include=media`
answers with `download_url` — the signed S3 link the download button in the player points
at, plus the recording's own title, its duration and where the platform thinks the sermon
starts. The request carries the anonymous token the site ships in its own script bundle
(`config.APP.API_CREDENTIALS`); it grants what any visitor already has and is nobody's
account. This leans on a shape nobody promised to keep: when it changes, `resolve` returns
None, the link falls through to the ordinary route, and the reader gets the note in
`SITE_ADVICE` telling them to press the download button themselves. `tests/fixtures/
kerkdienstgemist-recording.json` is a real answer, with the signatures scrubbed, so the
tests parse the shape that was actually there.

The same API answers `GET /api/v2/stations/{station}` and `.../recordings?include=media`,
so a church that fills in its **station number** once (brand → Gegevens) gets its own recent
services listed on the service page, each one fetchable with a button. The number is the one
in the address of the church's page: `kerkdienstgemist.nl/stations/1341` → `1341`. Without
it, that block explains where to find it and links to the site. Private and locked
recordings are left out of the list, since they cannot be fetched anyway.

Who preached comes from the recording's `artist` field, which plenty of churches leave empty;
station 1341 is one of them, and every Sunday there is called "Kerkdienst ochtend". So the
card of an open service has **+ Voorganger**, which saves the name on that service
(`PUT /services/{id}/about` with `preacher`, leaving the subject and the series alone). The
field suggests the names under **Woorden** and those used on earlier services. The name then
stands under **Verder met een dienst**, and in the station list beside a service that is
already in, where the platform gave none. It also goes to the search and to the careful
writing out of each clip, as it did when it came from the platform.

Times are read from the stamp as written (`2026-08-30T10:00:00+02:00` → "zondag 30 augustus
· 10:00") rather than through `Date`, so a service at ten o'clock says ten o'clock whatever
timezone the computer looking at it is set to; `frontend/test/dates.ts` pins that down.

Kerkomroep has no such resolver, so it still gets a note pointing at its own download.

## Full service clip discovery

```text
Link or upload → Transcribing → Analyzing service → Suggestions ready → Review & select → Process selected clips → Clip editor
```

1. Open the **Full service** tab and drop the complete recording. The scan starts automatically (faster-whisper, forced to `nl`, decoding greedily; see [Two passes](#two-passes-scanning-a-service-writing-out-a-clip)) and shows progress. It is deliberately rough: good enough to find the moments, and replaced per clip in step 7. The black window may print warnings from the speech library while this runs; the progress bar in the browser is what counts.
2. The transcript is labelled into the parts of a service before anything is sent: welcome, songs, reading, prayer, sermon, notices, blessing. No model is involved; it is the words a Dutch service uses, plus where in the hour a part falls and how much silence it leaves. See **Reading the shape of a service** below.
3. The sentences that belong to the singing, the notices and the blessing are dropped, and what is left is packed into as few passages as it fits in. `LLM_PASSAGE_MINUTES` is 40, so an ordinary sermon is a single call: the model reads the whole thing, is asked for the three to six moments the service is worth posting, and answers as structured JSON (start, end, title, summary, reason, confidence). See [One call, not sixteen](#one-call-not-sixteen).
4. Candidate boundaries are snapped to sentence boundaries and proposals covering the same moment are merged (the extra boundaries stay available as alternatives).
5. A sermon too long for one passage gets a **second round**, which reads every surviving proposal at once, with the shape of the service and an excerpt of what is actually said, and picks the ones worth posting. Confidence from two separate reads is not comparable on its own: the best moment of a dull three minutes scores the same as the best moment of the service. Every proposal comes back with a one-line verdict, including the ones passed over. A sermon that fitted in one passage skips this round entirely, because the model already had all of it in front of it.
6. **De dienst** holds both ways of working beside one timeline and one player, which stay in view on the left while the list on the right scrolls. Once there are fragments, the card above folds to a single line; **Instellingen** on it opens the transcription choices and **Opnieuw zoeken** again. **Fragmenten** lists the moments best first, hand-cut ones above the found ones, with the shape of the service drawn behind them. The ones that were found but passed over sit behind **Ook gevonden, niet voorgesteld** with the reason they lost. **Beluister** plays just that range; **Begin en einde bijstellen** opens the full excerpt and the boundary editor. Each boundary shows the words around the cut with a gold mark where it falls; clicking a word puts the cut right before or after it, with a little room so the word is not clipped and never into its neighbour (`frontend/src/edges.ts`). **‹ zin** and **zin ›** jump to the previous or next sentence end, and `mm:ss.s` input and ±1 second nudges stay for the rest. Every change plays the three seconds up to an end, or from a start, and the player stops on the cut itself: it is watched every frame, because `timeupdate` alone overshoots by up to a quarter of a second. **Hele tekst** is the whole service to read through, search and cut from yourself; see [Reading the service yourself](#reading-the-service-yourself). Selections and edits are saved automatically.
7. **Maak clips** creates a normal clip project per selected range. Each one is then heard again over its own seconds, at the careful setting, so the subtitles a viewer reads are not the scan's; and the speaker is found in it, so it opens already framed. Both steps report into the bar at the bottom of the screen, which holds only what is still to do: how many fragments are chosen, the button, and the progress while it runs. The finished clips get their own block, **Clips van deze dienst**, between the card of the service and **De dienst**: one card per fragment in the order of the service (`frontend/src/versions.ts`), with **Bewerken** for the newest version. A fragment processed again says how many versions it has; opened, they are listed newest first, marked when two have the very same begin and end, and each can be opened or thrown away (`DELETE /services/{id}/clips/{projectId}`, which removes the clip folder). When a run ends, the page scrolls to that block and the clips it made are marked **Net gemaakt**. The fragment card says it was made too, with a button to the newest version, and warns before a second run makes a copy. **Bewerken** switches to the Clip tab for subtitles, styling, framing and rendering. Nothing about rendering lives in the discovery layer.

   Nothing is cut at this point. A clip records which recording it came from and which seconds it covers, and the renderer seeks into the original, so a finished clip is one encode away from the camera instead of two and processing eight moments takes a moment rather than several minutes. `clips.source_of()` answers where a clip's footage is; `clips.materialise()` gives a clip its own copy, which only happens when the recording is about to be removed.

### Reading the shape of a service

`backend/structure.py` labels every sentence with the part of the service it belongs to, using
three kinds of evidence and no model at all:

- **The words.** Weighted phrases per part: "de collecte" and "koffie na de dienst" are notices,
  "laten we bidden" and "hemelse Vader" are prayer, a Bible book with a chapter is a reading,
  "we zingen" and a hymn number are singing.
- **The silence.** A stretch with nothing transcribed is nearly always music. How long a silence
  has to be depends on the transcript: a thinly written one has long gaps everywhere, so the
  threshold is three times its own median gap, never below 25 seconds.
- **The hour.** Where a sentence falls is a tie-breaker only, and the longest unbroken stretch of
  talking is taken as the sermon whatever the words said, so a preacher who opens with a reading
  does not lose those minutes.

Single sentences do not make a part: a label spreads to its quiet neighbours and runs shorter than
twenty seconds are folded into what surrounds them. The filter then runs per sentence: a sentence
is dropped only when it sits in a part a clip never comes from (welcome, songs, notices, blessing),
so a moment that starts during the singing and runs into the sermon is still seen. Prayer and
readings are kept: churches do post those.

Measured on the service in `tests/service_text.py`, 52 of 52 sentences are labelled correctly and
19 of its 59 minutes never leave the house.

**A recording that is only the sermon** has no parts to find, and looking for them costs sermon:
the first minutes lean towards a welcome, the last towards a blessing, and every "laten we
bidden" or Bible reference inside the sermon starts a part of its own. Read as a whole service,
a sermon of half an hour lost a third of itself that way. So `structure.alone()` decides first
whether there is a service around the sermon at all. The checkbox **Deze opname is alleen de
preek** on the service (`Service.sermonOnly`, `PUT /services/{id}/sermon-only`) settles it when
somebody has touched it; untouched, a recording shorter than three quarters of an hour
(`ALONE_UNDER`) counts as a sermon alone, and so does a text that covers only the part somebody
pointed out (see [Only the sermon written out](#only-the-sermon-written-out)). Then `structure.blocks()` is one block from the first
word to the last, nothing is set aside, and the model is told the recording is the sermon and
nothing else. A new recording under the same service starts untouched again.

### Reading the service yourself

The text is on screen the moment it is written out, before the search has started and while
it runs. Someone who has to have a clip out by lunchtime should not be sitting in front of a
progress bar for a minute, and they usually already half know the moment they are after.

**Hele tekst** is the service sentence by sentence with its timecodes. Typing in the search
box marks every hit and steps through them with ‹ ›, accents and capitals folded away, so
"mattheus" finds "Mattheüs". The parts of the service are buttons across the top, each with
the minute it starts at, because a morning has three blocks of singing in it and the label
alone does not say which is which. Clicking a sentence plays from there; while the recording
plays the sentence being spoken is marked and the list scrolls itself along, until you scroll
away yourself.

Shift-clicking a second sentence takes everything in between. What that covers, how long it
runs and whether that is too short or too long to work as a reel is shown at the bottom, with
the opening words filled in as the name. **Fragment maken** puts it in the same list the
search writes to, so there is one list to choose from and one button at the bottom.

Hand-cut moments carry `source: "self"` and the search may never touch them:

- A run that comes back reads the service off disk before writing, so a fragment cut while
  it was thinking is still there afterwards.
- Saving the list is allowed while the search runs, and the server merges rather than
  overwrites: a moment the browser has not seen yet is added, never dropped. The browser only
  ever removes its own, so nothing that was meant to go comes back.
- They sort above the found ones. A ranking they were never part of should not push them down
  the page.
- **Opnieuw zoeken** replaces what the search found and leaves them alone.

Only **Maak clips** actually locks the list, because it walks the fragments
as it goes. While the search runs, the dock says so and the button waits.

### One call, not sixteen

Analysis used to cut the preaching into overlapping four-minute windows. A ninety-minute service
became about sixteen calls, run three at a time, and then a second round to compare their answers:
three waits in a row before anything appeared. Someone who wanted one clip in a hurry could scrub
through the sermon themselves in the time that took.

A sermon is around twenty thousand tokens, which fits in one call with room to spare, so that is
what gets sent. What changed:

- **Whole passages.** `LLM_PASSAGE_MINUTES` (40) decides how much goes into one call. Everything
  under that is a single call; a marathon splits and the parts run in parallel.
- **No duplicated text.** Four-minute windows overlapped by a minute and carried two minutes of
  run-up each, so a quarter of the transcript was sent twice and the standing instructions went out
  sixteen times. One passage sends each sentence once.
- **The choosing happens in the same call.** The model that has read the whole sermon is asked for
  the shortlist there and then. The second round only runs for a sermon that had to be split.
- **`LLM_EFFORT` now defaults to `medium`.** With one call left, how long the model thinks is most
  of the wait.

What this does to the *suggestions* has not been measured against a real service; `evaluation/`
still holds one invented one. `LLM_PASSAGE_MINUTES=4` in `config.env` puts the old windowing back
if the moments get worse, at the old price in minutes.

### LLM configuration

| Variable | Default | Notes |
| --- | --- | --- |
| `LLM_PROVIDER` | `anthropic` | `anthropic` uses the Claude API (set `ANTHROPIC_API_KEY`); `ollama` uses a local Ollama server, so the whole pipeline stays on your machine. |
| `LLM_MODEL` | `claude-opus-5` | Which Claude. A name without "claude" in it is taken for the local model, which is where it used to go. |
| `OLLAMA_MODEL` | by machine | Which local model. The app writes it here when one is chosen in the window. |
| `LLM_EFFORT` | `medium` | Claude effort level (`low` … `max`). With a single call this is most of the wait. |
| `LLM_PASSAGE_MINUTES` | `40` | How much of the service goes into one call. Lower splits the sermon into more, smaller calls. |
| `LLM_CONCURRENCY` | `3` | Passages analysed in parallel. Only matters for a sermon long enough to split, and only for Claude: a local model gets one at a time. |
| `LLM_MAX_TOKENS` | `16000` | Ceiling per answer, thinking included. An answer itself is a few hundred. |
| `LLM_TIMEOUT` | `300` | Seconds to wait for one call to Claude. A whole sermon takes longer to read than four minutes did. |
| `OLLAMA_URL` | `http://localhost:11434` | Where Ollama is. Point it at a heavier computer in the building and nothing is installed here. |

Only transcript text is sent to the model, never video or audio. Before you press **Beste momenten zoeken**, the interface says whether the service goes out in one piece or several, roughly how many tokens that is and what it costs at list price, converted from Anthropic's dollar list at `EUR_PER_USD` from `config.env`. For the hour-long service in `tests/service_text.py` that is one call, about 2,700 tokens and € 0,03 with Claude Opus 5. With `LLM_PROVIDER=ollama` it says the run is free and stays on the machine.

### A model on the church's own computer

**Instellingen → Momenten zoeken → Deze computer** sets it up, and so does the second step of the
welcome. `backend/machine.py` looks at the computer first and says what it can do:

| Computer | Verdict | Model |
| --- | --- | --- |
| Apple chip, 24 GB or more; NVIDIA card with 12 GB or more | good | `gemma4:12b` (7.7 GB) |
| Apple chip, 16 GB; NVIDIA card with 8 GB | good | `gemma4:e4b` (6.6 GB) |
| Anything else with 16 GB | slow, on the processor | `gemma4:e4b` |
| Less memory than that, macOS before 14, Windows 10 before 22H2 | no; the window says why | |

`backend/ollama.py` then does what is missing, behind one button: Ollama's own installer from
ollama.com (on Windows its window opens and somebody clicks Install; on a Mac the app goes into
Programma's; on Linux the window gives the command, because it takes root), the model with a
progress bar, and one trial question with room for a whole sermon. Only when that is answered does
the work go to the local model. Claude stays one click away, with the key still in place.

Ollama makes room for 4,096 tokens on a computer with less than 24 GB of video memory unless it is
told otherwise. A sermon of forty minutes is about 18,500, so every question now says how much room
it needs (`num_ctx`). Before that, Ollama 0.40.23 refused anything longer, and the app reported that
as Ollama not answering.

Tried on a real Ollama 0.40.23 with `qwen3.5:4b` (3.3 GB), on four processor cores and 16 GB of
memory without a video card:

- A made-up sermon of forty minutes, 22 sentences over and over, took fourteen minutes the first
  time and eleven the second. More than half of that is reading, the rest is writing the answer.
- Stop works. Ollama drops the question as soon as the app hangs up.
- The model points at the right sentence and not at a clip. Its proposals were eight to seventeen
  seconds long, and the app drops anything under twenty-five, so the sermon of forty minutes came
  back empty. A local model's short proposal now gets the sentences around it, up to 45 seconds
  (`widen` in `backend/discovery.py`), and the moment says so. The same sermon then gave three
  moments out of five proposals, all five under eighteen seconds. Asking for the length in the prompt
  was worse: half the proposals stayed short, and the model began to make up round times.
- `python -m tools.evaluate` found none of the three posted moments in `voorbeeld-dienst`. That
  service has one sentence a minute, so it says little either way.

Not measured: `gemma4:e4b` and `gemma4:12b`, the two the app actually suggests, how good any of them
is at choosing moments from a real Dutch sermon, and installing Ollama on Windows or a Mac. The
times in the window are an order of magnitude. `OLLAMA_MODEL` with `python -m tools.evaluate`
compares models on the services in `evaluation/`.

### What a pilot measured

While the app works it writes one line per run into `logs/runs.jsonl`: how long writing out
took, what a search cost and how long it took, how many moments were offered and how many
became clips, and how many of those were in the five the app put first. No church name, no
title, no word of anybody's transcript, so that file can be mailed without reading it first.

```bash
.venv/bin/python -m tools.pilot            # the four numbers, in words
.venv/bin/python -m tools.pilot --json     # the same, for a spreadsheet
```

The one that matters is how many made clips came out of the top five. A church that makes four
clips and finds three of them at the top is being served by the ranking; one that finds them at
number nine is not, and no impression would have told you which.

### Measuring whether the suggestions are any good

Prompt changes feel like improvements. `evaluation/` is the fixed set that says whether they
are: one folder per service, holding the transcript the app produced and the moments the church
actually posted. `evaluation/voorbeeld-dienst/` is a made-up service so the tool runs out of the
box; real ones stay out of git, because they are the church's recordings and hold what people
said. See `evaluation/README.md` for the format.

```bash
.venv/bin/python -m tools.evaluate --dry-run          # what a run would send and cost
.venv/bin/python -m tools.evaluate --save baseline.json
.venv/bin/python -m tools.evaluate --compare baseline.json
```

```text
dienst                   gepost gekozen  top5   p@5 recall      $   sec
-----------------------------------------------------------------------
voorbeeld-dienst              3       6     3  0.60   1.00   0.25     0
```

**p@5** is how many of the top five choices are moments the church posted, **recall** how many of
the posted moments were found at all, and the run names the ones it missed so you can go and look
at why. `--compare` marks every number as better or worse than the baseline, cost included, so a
change that buys a point of precision for triple the money is visible as that. Write down the
baseline before touching a prompt.

### Only the sermon written out

Writing out is the longest wait of a Sunday, and it is spent mostly on singing and notices. A
volunteer worked around it by cutting the sermon loose in another program first, which showed
both that it helps and that it should not take another program.

**Alleen de preek uitschrijven**, on the card of a service, has a player of its own (the one
under **De dienst** only exists once there is a text), buttons to jump through the recording, and
**Preek begint hier** and **Preek eindigt hier**, which take the second the player is on. The
part is kept on the service (`Service.part`, `PUT /services/{id}/part`); nothing is cut and the
recording stays as it came in. A part under a minute is refused, and one that covers the whole
recording is no part.

`POST /services/{id}/transcribe` then hands only those seconds to `transcription.transcribe`,
which already knew how to listen to a stretch of a recording because clips are written out that
way. The text comes back counted from the start of the part, and `transcription.moved` puts it
back in the seconds of the recording before it is saved, words included, so the player, the
timeline and the cutting of clips never learn there was a part. `Service.heard` records which
part the text on disk covers; it trails `Service.part`, which is what the next run takes. The
timeline hatches what was not written out. Room on the disk, the measured speed of the computer
and the line in the journal all count the part, not the recording.

A text of only the sermon is read as the sermon alone (see [Reading the shape of a
service](#reading-the-shape-of-a-service)) unless somebody says otherwise.
Half a run is tied to where it began: `partial.json` carries its `start`, and a run over another
part starts over rather than carry on from seconds that mean something else.

By default the chain stands still once the recording is in, until the sermon is pointed out and
the button under the card is clicked. A pilot church fetched a service from Kerkdienstgemist,
meant to pick the sermon out of it, and watched the whole service being written out instead:
the choice sat below the list of services, past the **Ophalen** buttons, and was off.

**Zelf de preek aanwijzen** now sits right under the two source tabs, above the list and the
drop zone, and its line says what follows in either state. It stays on the card while a
recording is being fetched, so a long download is time to change your mind. Unticking it is
kept in the browser (`preekstof.pointFirst` = `0`); nothing stored, or `1`, means wait. A
recording the app already reads as the sermon alone (shorter than three quarters of an hour,
see `structure.ALONE_UNDER`) has nothing to point out and is written out straight away.

Once the app waits, **Alleen de preek uitschrijven** is the first thing in the card and open.
The button names how much it is about to write out: **Preek uitschrijven** with a part,
**Hele opname uitschrijven** without one, plain **Uitschrijven** for a recording that is the
sermon alone. Fetching only the sermon from Kerkdienstgemist, and proposing the part from a
quick first listen, are both left for later.

**Stoppen** now also ends what would have followed by itself. Stopping the writing out put the
service back at the step where the chain starts the writing out, so it began again at once.

### Discovery data

Services live in `services/<id>/` (ignored by git) next to the clip projects:

```text
services/service-954de789/
  service.json      title, status, candidates[], clips[], part and heard when only the sermon is written out
  source.mp4        the full recording, never modified
  transcript.json   {"segments": [{"start", "end", "text"}, ...]}
  work/audio.wav
```

A **candidate** means "the AI thinks this range could work"; a **processed clip** means "the user approved it and a clip project was created". Both are kept on the service. Clip projects created this way carry `title` and `origin` (service id, candidate id, start, end) so later parts can trace a reel back to the recording.

The interface between discovery and production is one function, `create_clip(source, start, end)` in `backend/clips.py`, which builds a standard project for the existing pipeline. The candidate model has room for future fields (category, hook, keywords, thumbnail time) without changing the workflow.

## Disk space

A 90-minute service is a few GB in, so a church doing this every week fills a laptop inside a
couple of months. **Instellingen → Ruimte vrijmaken** shows what is taking up room and what letting
go of it would give back. A clip with footage of its own says which service it was cut from, and
**Alles ouder dan 4 weken weggooien** only shows when it would free something.

- Working audio (a 170 MB wav per service) is thrown away on every start, as soon as there is a
  transcript to show for it. It takes a second to make again.
- A recording can be cleared once every fragment cut from it has been rendered. The transcript,
  the found moments and the finished videos stay; the panel says so on each row. A fragment that
  has not been rendered yet is given its own copy of its seconds first, so nothing is left
  pointing at a file that is gone, and rows that are not ready to go say why.
- Recordings older than `KEEP_WEEKS` (four by default, `0` turns it off) are cleared on start,
  again only when nothing is waiting on them.
- A clip that owns a copy of its footage lets go of it once its video has been made.

When free space drops below 3 GB the readiness check says so and names how much Ruimte vrijmaken
could give back.

## When something goes wrong

- The app bar shows a check of everything the app needs: FFmpeg, the speech model, the analysis model, free disk space and writable folders. It opens by itself when a check fails and says what to do.
- Every one of those checks asks whether a file is where it should be. **Doe de proef**, at the
  bottom of that same panel, asks whether the work runs: it takes the nine-second spoken
  sentence in `selftest/` through audio extraction, the speech model, the detectors and a
  1080×1920 render with a burned-in caption, and says per step whether it worked and how long
  it took. An FFmpeg built without libass, a model that half-downloaded, a card that cannot
  decode: all of those show up here in a minute instead of twenty minutes into a real service.
  The outcome travels in the report below.
- Everything the black window says is kept in `logs/preekstof.log`, and the four previous runs
  sit beside it. The file is capped, so a job that loops all night cannot fill the disk the
  recording needs.
- Next to any error, and at the bottom of the readiness panel, sits **Melding opslaan**. It
  downloads one zip: what went wrong, this machine, the readiness checks, the last four hundred
  log lines, `config.env`, and the state of the service that failed. The API key is struck out
  of all of it, twice over. Nothing is sent anywhere by the app; a person attaches it to a mail
  or does not. That is the whole of the telemetry in this program.
- Windows lets go of a file when it feels like it. Every save goes through a temporary file
  and a rename, and Windows refuses a rename onto a file that anything else has open, which
  includes the virus scanner reading what was just written. `models.write_atomic` gives each
  writer its own temporary name, takes one writer at a time per file, waits out a refused
  rename over about a second and a half, and writes straight over the file if it is still
  held. Saving the status of a service could fail there, and it used to fail *inside* the
  handler that was writing down a different failure, which threw the real error away and left
  the page waiting on work that had already stopped.
- A service that says it is busy with nothing running is not busy. `GET /services/{id}/status`
  checks the job as well as the file, so a status that never reached the disk shows up as what
  it is instead of as a bar that never moves.
- Long jobs can be stopped. Transcribing, analysing, cutting and rendering all have a **Stoppen** button; the job ends at its next checkpoint, which takes a few seconds for a render and up to half a minute for a transcription.
- Interrupted work carries on rather than starting over. Transcription writes down what it has heard every half minute, so closing the laptop half way through a 90-minute service costs the last thirty seconds, not the last twenty minutes. Analysis keeps each passage's answer, so a run that lost a passage to a rate limit only pays for that one the next time. After a restart the service goes back to the step before with a line saying which button carries on; pressing it continues where it stopped.
- Project and service files are written through a temporary file and renamed, so a crash or a power cut cannot leave half a file behind.
- One difficult piece of transcript no longer costs you the whole analysis. Each window is retried with growing pauses on a rate limit, server error or dropped connection, and a window that keeps failing is counted and skipped. You get the moments that were found plus a note saying how many pieces failed and why.
- The interface tells the difference between "the app is not answering" and "this went wrong". Losing the connection shows a calm banner and keeps polling; the work in the black window carries on.
- FFmpeg failures are translated: no space left, no permission, a damaged video file. A missing speech model or a rejected API key says which file to edit.

## Brands: one setup per church

Everything that makes a video belong to a church lives in a **brand**: the church details, the end screen, the default subtitle style and the default background music. Work for two locations or two churches and you make a brand for each, then switch between them at the top of **Instellingen → Kerk en huisstijl**. New clips take the settings of the brand that is active, and the end screen is rebuilt when you switch.

That window has five tabs: **Gegevens** (name, service times, Instagram, the Kerkdienstgemist page), **Ondertitels** (the house subtitles), **Eindscherm**, **Woorden** (names the transcription has to know, with the preachers already named in your services offered with one click) and **Delen**. One **Opslaan** covers all five; a tab with changes that are not saved yet carries a dot, and the line beside the button names those tabs.

Brands are stored as `templates/brands/<id>.json`, with `templates/brands/actief.json` naming the active one. On the first start the old `church.json` and `outro.json` are folded into one brand automatically, so nothing is lost.

## Logos

Logo files live in `templates/logos/` (ignored by git) and are used in two places: the corner of the clip (per project, in the **Logo in beeld** panel) and the end screen (per brand, under **Kerk en huisstijl → Eindscherm**). Upload once from either panel; png with transparency looks best. The corner logo is composited by FFmpeg with `overlay` at the chosen opacity and margin.

## Background music

The **Muziek** panel puts a track under the clip. It shows the chosen track only; **Muziek kiezen** or **Andere muziek** opens the whole list. Every track is a row with a play button that plays its first fifteen seconds, faded in and out, which is also how the track starts under a clip.

Music comes from two places (`backend/music.py`):

- **Standaard**: the library in `templates/library/music/`, tracked in git and part of every release. `tracks.json` there gives each file a title and a credit and sets the order; see the README in that folder for adding a track. A church cannot delete these.
- **Eigen muziek**: what a church uploads, in `templates/music/`, which git ignores so an update never touches it. An upload may not take a file name the library already uses, so a name a clip remembers always leads to one file.

The library is a selection of 25 tracks by [Scott Buckley](https://www.scottbuckley.com.au/library/), chosen for sitting under a sermon: calm, reflective or hopeful, mostly piano and strings, nothing dark, ominous or comic. They are released under CC BY 4.0 on the condition that every post names them with a fixed line, which `tracks.json` holds per track as `attribution`:

    'Hymn' by Scott Buckley - released under CC-BY 4.0. www.scottbuckley.com.au

When such a track is chosen, the music panel says so and shows the line, and `posts.assemble` puts it under every text for that clip (Instagram before the hashtags, Facebook, WhatsApp). A text somebody rewrote by hand keeps it too (`posts.credited`): the licence asks for it whoever wrote the rest. The files were taken from his site at 320 kbps and re-encoded to 128 kbps stereo, about 107 MB for the 25, which is plenty under a voice. A clip that used a track from the library before this one finds it gone, gets a notice in the music panel, and is made without music until another is chosen.

- **Volume** sets the level of the bed.
- **Onder de stem** turns on side-chain ducking: the music drops automatically while someone is speaking and comes back in the pauses. This is what makes a bed sound deliberate rather than loud.
- **Uitfaden** fades the music out at the end. The music runs under the end screen as well. The fade
  follows a curve (`renderer.MUSIC_CURVE`) that takes the music down by the same step in loudness every
  moment; a straight fade keeps it nearly as loud until the last half second and then drops it.

Speech is levelled to -14 LUFS with `loudnorm` before the music is mixed in, and the mix passes through a limiter, so clips from different services sound equally loud on Instagram and YouTube. You hear the music in the rendered video, not in the preview.

## Church outro (end screen)

`templates/outro.mp4` is appended after every clip, normalised to 1080×1920 during rendering. It is generated with FFmpeg (no AI) from two files:

- `templates/church.json` holds the church data. The `churchName` is also the small label above the wordmark in the interface.

  ```json
  {
    "churchName": "Example Church",
    "serviceTimes": ["09:30", "11:30"],
    "instagram": "@examplechurch"
  }
  ```

- `templates/outro.json` holds the look. **The Eindscherm tab under Kerk en huisstijl edits it on the screen itself** (`frontend/src/components/brand/EndScreen.tsx`). Click a text to type in it, with the caret where the click landed; drag it up or down, or into the left or right third to align it there; double click an empty spot for new words. The church's details are labels beside the screen (**Naam van de kerk**, **Diensttijden**, **Instagram**, each with its current value): dragged onto an empty spot they become a line of their own, dragged into a text they stand among its words, and a click puts one under the rest. In a text a detail is one block with its value in it, stored as `{churchName}`, `{serviceTimes}` or `{instagram}`, so a change under **Gegevens** carries through; nobody types a placeholder, and a space is put between the words and the block where they would touch. The text that is picked gets a small toolbar: size, colour, bold, remove. Beside the screen stay the font (one for every line), the background (solid colour, gradient with up to four colours and a direction, or an uploaded image with a darkening slider), the logo (picked and sized there, dragged into place on the screen) and, folded away, the movement, the duration and the video as it was last made. A font per line, capitals, letter spacing and exact heights are still read from `outro.json` but no longer set in the panel; a line with capitals switched on gets them written into its words the first time it is typed in, so nothing stays on that cannot be switched off. Smaller text lies on top of larger, so a church name over two lines does not cover the words above it. The panel draws the end screen live while you type and rebuilds the video when you press **Opslaan**, and asks before it closes on changes that were not saved. The file is created on the first start from the defaults; `templates/outro.example.json` is the copy in the repository. Every field:

  | Field | Meaning |
  | --- | --- |
  | `generate` | `false` keeps your own `outro.mp4` and never regenerates it |
  | `duration` | length in seconds (1–30) |
  | `font` | any family in `templates/fonts/` (see Fonts below) or `Arial`, used by every line without its own `font` |
  | `fade` | fade in and out, in seconds |
  | `background.type` | `solid`, `gradient` or `image` |
  | `background.color` | the colour for `solid` |
  | `background.colors` | 2 to 8 hex colours for `gradient` |
  | `background.angle` | gradient direction in degrees; 0 is left to right, 90 top to bottom |
  | `background.image` | file name in `templates/` for `image` |
  | `background.darken` | 0–1, a black veil over the image so text stays readable |
  | `motion` | `none`, `in` (slow dolly in), `out` (dolly out) or `up` (drift upwards). Only the background moves; text and logo stay where they were placed, as the preview shows |

  | `logo.file` | optional PNG in `templates/logos/` (transparency supported) |
  | `logo.width`, `logo.y` | logo width and its vertical centre, in pixels of the 1080×1920 frame |
  | `lines[]` | the text lines, top to bottom |
  | `lines[].text` | the text; `{churchName}`, `{serviceTimes}` and `{instagram}` are filled in from `church.json` |
  | `lines[].y` | vertical centre in pixels (0 is the top, 1920 the bottom) |
| `lines[].align` | `left`, `center` or `right`, within a 60 px margin |
  | `lines[].size`, `weight`, `color` | font size, `regular`…`extrabold`, hex colour |
  | `lines[].font` | override the main font for this line |
  | `lines[].spacing` | extra letter spacing, for small uppercase labels |
  | `lines[].uppercase` | render the text in capitals |
  | `lines[].delay` | seconds before this line appears |

A line that is too wide is wrapped over two lines automatically, inside a 60 px margin on each side, so long church names and service times stay in frame. Move a line with its `y` when the wrapped text ends up too close to the next one.

The camera move only moves the background: a single still, drawn three times larger, that an FFmpeg crop travels over, which is invisible on a gradient or a photograph. The logo is laid on afterwards and the text drawn last, both where they were placed. Text and logo used to travel with the camera, and the finished end screen then looked zoomed in or out against the preview it was designed in. The preview in **Kerk en huisstijl → Eindscherm** plays the same move on its background.

A gradient is drawn the way CSS `linear-gradient` draws the preview: between two points just outside the frame, on a line through the middle. FFmpeg's `gradients` source swaps a point outside its picture for a random one, so the gradient is drawn on a canvas that holds both points and cut back to the frame.

The end screen is rebuilt automatically whenever `outro.json` or `church.json` is newer than `outro.mp4`: on start and before every render. The **Eindscherm** tab shows the made video under its settings, and saving rebuilds it, so you can try colours without restarting. `python templates/make_outro.py` does the same from the command line.

Prefer your own video? Put it in `templates/outro.mp4`. Because its file date is then newer than the config, nothing overwrites it; set `"generate": false` to be certain.

The interface is in Dutch and carries the Nieuwe Kerk Utrecht colours: a deep purple app bar, display-size page titles, quiet sections, and a dark stage panel that holds the preview and the one call to action, white on the dark ground. Gold carries meaning rather than decoration: the crop frame, the fragment that is playing, a fragment cut by hand. Flat surfaces, hairline borders, Poppins throughout (loaded from `templates/fonts/` at the top of `index.css`), one type scale from `--text-xs` to `--text-2xl` and three corner radii. An option says what it does in a few words; the reasons sit behind **Uitleg** (`frontend/src/components/Explain.tsx`). No gradients in the interface itself. The colour tokens live at the top of `frontend/src/index.css`.

The mark is an open book with a waveform coming out of it, one purple vector in
`frontend/public/icon.svg`. It is both the tab icon and the mark in the app bar, and since it
is a single colour the app bar paints it through a CSS mask rather than dropping it in: purple
on the deep-purple bar would be a smudge, and this way it takes whatever colour the bar has.

Anything in `frontend/public/` is copied into the build as-is. That is the only place a brand
asset can live, because `npm run build` empties `frontend/dist` first and the launcher rebuilds
by itself whenever the source is newer than the build.

## Fonts

`templates/fonts/` holds the families the app offers, subset to the Latin characters Dutch needs (SIL Open Font License, licence texts included):

| Family | Character |
| --- | --- |
| Inter | neutral sans, easy to read at any size |
| Montserrat, Poppins, Nunito | geometric and friendly, Nunito with rounded ends |
| Oswald | condensed, fits more words per line |
| Bebas Neue, Anton | heavy display, one weight, all caps feel |
| Lora, Playfair Display | serif, calmer and more formal |
| Bitter | slab serif, sturdy and very readable over a busy picture |
| Caveat | handwritten, for a personal line on the end screen |
| Courier Prime | typewriter, for a quote |

Arial comes from the operating system. Each kind has a heading of its own in the font picker
(`frontend/src/components/FontPicker.tsx`), which draws every name in its own face; a family
dropped in that the picker does not know stands under **Overig**. Roboto, Open Sans and Barlow
Condensed shipped until 0.17 and looked too much like the ones beside them; a style or end
screen saved with one of them loads with Inter or Oswald instead (`RETIRED_FONTS` in
`backend/models.py`).

The new families were cut from the variable fonts on Google Fonts at the five weights, named as
above, and subset to the same characters as the rest. The backend scans the folder on request, so **dropping a pair of files named `{Family}-{Weight}.ttf` into `templates/fonts/` adds that font to both the subtitle and end-screen pickers** with no code change. Weights are `Regular`, `Medium`, `SemiBold`, `Bold` and `ExtraBold`; the family name inside the file must be `Family` for Regular and Bold and `Family Weight` for the rest, which is how Google Fonts static instances are built. A family that lacks the chosen weight falls back to its nearest one, so single-weight fonts work everywhere.

The renderer passes this directory to libass and the browser loads the same files, so the preview matches the output. One difference had to be bridged: a browser asked for 92 px makes the letters 92 px (one em), libass makes the whole line box 92 px, from `usWinAscent` to `usWinDescent`. In Poppins that is 1.76 em, so the same number gave letters little more than half the size. `fonts.line_box()` reads that ratio from each font file. The end screen hands libass the size times the ratio, so its numbers mean what the preview shows; the subtitle preview divides by it, so it shows what libass will draw and the videos stay as they were.

## API

```text
POST /projects                      create an empty project
POST /projects/{id}/upload          multipart upload (field "file"); probes the video
POST /projects/{id}/transcribe      start the Dutch transcription as a background job
GET  /words                         the mishearings this church knows about
GET  /projects/{id}/transcribe-status  {status, progress, message, error, canStop}
POST /projects/{id}/transcribe/stop stop the transcription that is running
GET  /projects/{id}                 project + transcript
PUT  /projects/{id}/transcript      save edited segments
PUT  /projects/{id}/style           save subtitle style (and the house style)
PUT  /projects/{id}/crop            save the crop window {x, y, zoom}
PUT  /projects/{id}/music           save the background music for this clip
PUT  /projects/{id}/meta            save the title, which names the downloaded file
PUT  /projects/{id}/watermark       save the corner logo {file, corner, width, opacity, margin}
PUT  /projects/{id}/own             {part: style|watermark, own}: keep it to this clip, or wear the house style again
PUT  /house/style                   the house subtitles without a clip; unmade clips that wore the old ones go along
GET  /projects/{id}/look            the colour correction for this clip {on, look: {low, gain, colour} | null}
PUT  /projects/{id}/enhance         {on}: colour correction for this clip and the house
POST /projects/{id}/render          start the background render job; {shapes: ["4x5"]} makes
                                    only those, nothing makes upright plus the church's usual
POST /projects/{id}/render/stop     stop the render that is running
GET  /projects/{id}/render-status   {status, progress, message, error, canStop}
GET  /projects/{id}/output          the rendered video, named after the clip's title;
                                    ?shape=4x5 or ?shape=1x1 for the other shapes
GET  /projects/{id}/delivery        every shape: made or not, out of date or not, and the settings
GET  /projects/{id}/cover           the moments on offer for a cover, the one taken, and whether a search runs
POST /projects/{id}/cover/find      look through the clip for its sharpest moments, as a job
PUT  /projects/{id}/cover           make the cover of one moment in every shape (body: {"at"})
GET  /projects/{id}/cover/option/{n}  the small picture of a proposal
GET  /projects/{id}/cover/look      a small still of any moment (?at=12.4), not kept
GET  /projects/{id}/cover/file      the cover itself (?shape=4x5)
GET  /projects/{id}/post            the texts for under the post, and whether they are being written
POST /projects/{id}/post            write them again (drops what was changed by hand)
PUT  /projects/{id}/post            keep a text or the title somebody changed {platform, text}; platform "title" is the YouTube title
GET  /share                         how this church posts: shapes, je or u, hashtags, link
PUT  /share                         save that on the active brand
GET  /projects/{id}/source          the footage behind the clip; for a clip cut from a service
                                    that is the whole recording, and the interface skips to
                                    `sourceStart` and stops at the end of the range
GET  /church                        contents of templates/church.json
GET  /health                        FFmpeg, speech model, analysis model, disk space, folders
GET  /storage                       what is taking up room and what clearing it would give back
POST /storage/clean                 clear one recording or one clip {kind, id}
POST /storage/clean-old             clear everything past the keep-by date with nothing waiting
PUT  /services/{id}/accuracy        pick the quick model or the one that hears more
GET  /brands                        the brands, and which one is active
GET  /brands/{id}                   one brand: church, end screen, subtitle style, music
PUT  /brands/{id}                   save a brand (rebuilds the end screen when it is active)
POST /brands                        create a brand, optionally copied from another
POST /brands/{id}/activate          make a brand active
DELETE /brands/{id}                 remove a brand (never the last one)
GET  /logos                         the logo files for the corner and the end screen
POST /logos                         upload a logo (png, jpg, webp, svg)
DELETE /logos/{name}                remove a logo
GET  /music                         the music files that can go under a clip
POST /music                         upload a music file
DELETE /music/{name}                remove a music file
GET  /fonts                         font families found in templates/fonts
GET  /outro                         the end-screen config from templates/outro.json
PUT  /outro                         save the end-screen config and rebuild the video
POST /outro/background              upload a background image for the end screen
POST /outro/rebuild                 rebuild templates/outro.mp4 from the config on disk
GET  /templates/...                 fonts and outro.mp4 (for the preview)

POST /services                      create an empty service
POST /services/{id}/upload          multipart upload of the full recording
GET  /services                      services worked on before, newest first (?limit=12)
POST /services/{id}/link            fetch the recording from a link (body: {"url"}), as a job
GET  /kerkdienstgemist/stations/{id}  a church's recent services, ready to pick from (?page=2 for the next ten, older; the answer says page, more and total)
POST /services/{id}/transcribe      background transcription (status: transcribing -> transcribed)
PUT  /services/{id}/sermon-only     say whether the recording is the sermon and nothing else (body: {"sermonOnly"})
PUT  /services/{id}/part            where the sermon sits, so only that is written out (body: {"part": {"start", "end"}}, or null for all of it)
POST /services/{id}/analyze         background LLM analysis (status: analyzing -> ready)
GET  /services/{id}                 service + transcript + running job progress
GET  /services/{id}/status          small payload for polling (status, job, counts)
GET  /services/{id}/candidates      ranked candidates
PUT  /services/{id}/candidates      save selection and boundary edits
POST /services/{id}/process-selected  cut each selected candidate into a clip project (status: processing -> complete)
POST /services/{id}/stop            stop the transcription, analysis or cutting that is running
GET  /services/{id}/source          the recording (for candidate preview)
```

Rendering uses an in-process job manager (`backend/jobs.py`), one thread per render. There is no Redis or Celery.

## Project layout

```text
backend/
  main.py           FastAPI routes
  models.py         Pydantic models + project storage (projects/<id>/project.json)
  transcription.py  FFmpeg audio extraction + faster-whisper (nl)
  subtitles.py      transcript → ASS (fonts, outline, box, margins, two-line wrapping)
  renderer.py       ffprobe metadata, crop strategies, FFmpeg render with progress
  jobs.py           in-process background jobs
  discovery.py      transcript passages -> LLM analysis -> deduplicated, ranked ClipCandidates
  settings.py       one value out of config.env, typo and all
  setup.py          the first five minutes: what a church still has to fill in
  version.py        one version number, read by the app, the console and every diagnostic
  outro.py          end-screen config -> ASS + FFmpeg, rebuilt when the config changes
  fonts.py          which font families and weights templates/fonts holds
  brands.py         brand presets: church, end screen, subtitle style, music
  health.py         the checks the interface shows
  clips.py          create_clip(source, start, end): cuts a range into a regular clip project
  formats.py        the shapes a clip is made in, and which were made from what
  cover.py          the still in front of a clip: finds the sharpest moments and cuts them from the recording
  posts.py          the text under a post: the model writes it, the app checks it and adds the fixed lines
  mac.py            speech on the graphics chip of an Apple Silicon Mac, via mlx-whisper
  vision.py         the two ONNX detectors: faces (YuNet) and people (YOLOv10n)
  tracking.py       detections -> one calm path for the crop window to walk
frontend/public/
  icon.svg                     the mark: tab icon and app bar, one purple vector
  icons.svg                    the social glyphs the end-screen editor draws from
frontend/src/
  App.tsx                      tab switch between Full service and Clip; holds the welcome gate
  components/Welcome.tsx       the first five minutes: what it is, the key, the church, the station
  api.ts                       typed API client (projects + services)
  remember.ts                  the handful of things kept between visits, under one prefix
  subtitleLayout.ts            layout constants shared with subtitles.py
  crop.ts, track.ts            the crop window and the tracking path, mirrored from renderer.py
  components/ClipEditor.tsx    single-clip editor: project state, API calls, auto-save, render polling
  components/ServiceView.tsx   full-service upload, states, progress, processed clips
  components/ClipSuggestions.tsx  ranked candidate list: preview, select, adjust boundaries
  components/ServiceTranscript.tsx  the whole service to read, search and cut from
  components/ServiceTimeline.tsx    the shape of the service with the fragments on it
  components/SermonPart.tsx         pointing out where the sermon sits, so only that is written out
  transcriptSearch.ts          hits, highlighting and what a run of sentences covers
  components/BrandPanel.tsx    brand switch, church details and the end-screen editor
  components/MusicPanel.tsx    background music under the clip
  components/LogoPanel.tsx     the church logo in a corner of the clip
  components/DeliveryPanel.tsx the window after a render: the shapes, the cover, and the text for each platform
  components/CoverPicker.tsx   the proposals for a cover, and choosing another moment by hand
  components/SystemCheck.tsx   the readiness check in the app bar
  fonts.ts                     font catalogue: loads the faces and resolves weights
  components/VideoPreview.tsx  9:16 preview with subtitle overlay and outro
  components/SubtitleEditor.tsx
  components/StylePanel.tsx
  components/RenderControls.tsx
  components/ProgressIndicator.tsx
templates/
  church.json, outro.json (created on first start), outro.example.json, make_outro.py, outro.mp4
  fonts/  logos/  music/  brands/  woordenlijst.json
vision/
  face.onnx         YuNet face detector, 227 KB, shipped with the app (MIT)
  person.onnx       YOLOv10n, 9 MB, fetched on first use (AGPL-3.0, see vision/README.md)
launcher.py         loads config.env, fetches FFmpeg when missing, starts the server, opens the browser
start.bat / start.command   one-click launchers for Windows and macOS (create .venv, install, run launcher.py)
config.example.env  template for config.env (API key, LLM provider, whisper model)
tools/speechbench.py        time the two speech engines against each other on your own recording
projects/           one directory per clip project (ignored by git)
services/           one directory per full service (ignored by git)
```

A project directory keeps the source clip untouched next to derived data:

```text
projects/project-3d25a7a1/
  project.json      metadata, style, output settings, crop strategy, tracking path
  source.mp4        original upload
  transcript.json   {"segments": [{"start", "end", "text"}, ...]}
  post.json         the texts for under the post, and what was changed in them by hand
  work/             audio.wav, subtitles.ass, track.cmd (and -4x5, -1x1 for the other shapes)
  output/           final.mp4, final-4x5.mp4, final-1x1.mp4, made.json
```

## Render pipeline

```text
[hook: the same source, a few seconds later in → crop → hook.ass → fade to white] → concat
source.mp4 → static 9:16 crop → fps 30 → burn subtitles.ass (libass) → dissolve into outro → fade to black
speech → loudnorm -14 LUFS → crossfade into the outro's sound → (optional) mix with ducked music → limiter
→ libx264 crf 20 + AAC 160k → final.mp4
```

The end of a clip (`renderer.ending`): the speaker melts into the end screen over 0.4 seconds
(`xfade`), and the voice dies away with it (`acrossfade`), so the room's echo is not cut off
mid-ring. The dissolve overlaps, so a clip with an end screen is 0.4 seconds shorter than the two
added up. The last second of the end screen goes to black, picture and sound together, and the
music lands on silence at the same moment. On an end screen too short for both, both shrink. A clip
without an end screen keeps its picture to the last frame; only the voice gets a fade of a tenth of
a second, so it does not stop with a click. The clip is padded and trimmed to its exact length
first, so the dissolve starts where it should whatever the recording's own streams say. The preview
in the browser still switches to the end screen without a dissolve.

The crop window `{x, y, zoom}` on the project decides the framing: `x`/`y` are the frame centre as fractions of the scaled source, `zoom` is relative to the scale that exactly fills the frame (1 fills, smaller letterboxes, larger crops in). The renderer scales the source, crops the part inside the frame and pads whatever is left. Defaults: landscape sources fill the frame centred, portrait sources keep the whole picture. The outro is always scaled to fit. Output is `yuv420p`, High profile, `+faststart`, which uploads directly to Instagram and YouTube.

## Following the speaker

A wide camera at the back of a church puts the preacher in a small part of a broad frame. A 9:16
window either loses them when they move or has to be pulled so far out that the clip looks like
security footage. `crop_strategy="tracked"` lets the window walk along a path found in the clip
itself.

**What looks.** Two ONNX models, run on the CPU through onnxruntime, which is already here for
speech recognition:

| Model | Size | Runs | What it answers |
| --- | --- | --- | --- |
| `vision/face.onnx` (YuNet) | 227 KB | every sample | where the head is, which is what you frame |
| `vision/person.onnx` (YOLOv10n) | 9 MB | every third sample | who is on stage, held across the clip |

The body decides *who* and changes slowly, so it is asked about once a second. The face decides
*where* and is asked every time. When the face turns away the body carries the frame on alone; when
both are gone the last position stands for two and a half seconds and after that the clip admits a
gap. The face model ships with the app. The person model is fetched on first use, the way FFmpeg
already is, and the app still follows a speaker without it.

**What moves.** `tracking.py` turns those sightings into one position per 1/12.5 second, and almost
all of it is about not moving. Distances are shares of the crop window's own width, so the same
numbers behave the same way on a tight crop and a wide one, with the frame edge at 0.5:

- **dead zone** (0.14) the speaker drifts around the middle and nothing happens at all
- **a move** past it the frame sets off, gathering speed over half a second (0.5 crop widths per
  second per second, at most 0.25 crop widths per second), brings the speaker back to within 0.03 of
  the middle and slows down over the last stretch. Moves that stopped at the edge of the dead zone
  left the speaker there, ready to set off the next one; a speaker walking slowly is now followed in
  one move instead of in stops and starts
- **keep-in line** (0.34) they are about to walk out of the picture, so calm stops being the point
  and the frame catches up at 1 crop width per second
- **one look** each sighting is the middle of itself and its neighbours, so a single look that puts
  the head off to the side moves nothing
- **cuts** a church with several cameras cuts between them, and there is nothing smooth about a
  cut, so the frame jumps with it. The threshold is a spike against what this clip normally does,
  not a fixed number, because two cameras in one room differ far less than two rooms

Only x moves while the clip plays. On a 9:16 window out of a wide frame there is rarely anything
above or below worth following, and vertical drift is the first thing that reads as wobble.

**How tight.** A camera at the back of a church leaves the speaker small, and a 9:16 window cut out
of that is a distant figure in a lot of empty church, so the search also proposes a zoom. The person
box says how tall the speaker is (without the person model, a head and the seven and a half heads a
standing adult measures); the zoom that would make them fill 62% of the frame height is worked out
and then capped, at 1.6× and at 2.7 output pixels per source pixel, whichever bites first. A 720p
recording therefore gets far less room than a 1080p one, which is the honest answer rather than a
soft clip. Cropping in makes the vertical position matter, so a starting y comes with it, putting
the head about a third of the way down. Both are a starting point: the zoom slider and dragging the
frame up and down stay the user's, and only sideways is locked while the frame follows.

**Enlarging.** A 9:16 frame from a wide recording is an enlargement before anybody zooms in: 2.7
output pixels per source pixel from 720p, 1.8 from 1080p. `renderer.py` scales with Lanczos instead
of FFmpeg's default bicubic, takes some compression noise out first (`hqdn3d`, light) once the
enlargement passes 1.5, and sharpens the cropped picture with `unsharp` in proportion to the
enlargement (0.45 per step above 1, at most 0.9), before the bars are added so their edge gets no
halo. On a real 720p stream at 1 Mbit/s this is visibly crisper for about 7% more render time. The
framing panel says how far the recording is enlarged and warns past 2.75. A learned upscaler
(Real-ESRGAN general x4v3, through onnxruntime) was tried and left out: four seconds a frame on a
four-core CPU, and faces came out waxy.

**Colour and contrast** (`backend/look.py`). Church recordings are often flat: the real stream this
was tuned on ran from 30 to 204 of the 16 to 235 video range, with little colour. Each clip is
measured once (twelve frames at 640×360 across its seconds, kept in `work/levels.json`): the 0.2
and 99.8 percentiles of brightness and the mean distance from grey in U and V. The brightness is
stretched to the full range with `lutyuv` (at most 1.3×, never taking anything brighter than 40 for
black or darker than 195 for white), and a dull picture gets up to 1.2× saturation with `eq`. Only
luma is stretched: stretching R, G and B would scale the colour by the same factor on top. White
balance is not touched. The correction runs first in the picture chain, on the recording's own
pixels. It is part of the house style (`Project.enhance`, `Brand.enhance`); clips from before it
existed default to off and leave it out of their recipe, so their videos are not marked out of date.
The preview imitates it with a CSS `brightness() contrast() saturate()` filter (`frontend/src/look.ts`).

**What renders.** `renderer.track_commands` reads the path at 50 a second and writes a `sendcmd`
script, one line per moment the window would land on a different pixel, driving a labelled
`crop@track` filter. A speaker standing still costs a handful of lines rather than one per frame.
`renderer.track_at` is mirrored in `frontend/src/track.ts`, so the preview draws the frame exactly
where the render will put it; `tests/mirror_cases.py` diffs the two.

**When it runs.** Cutting a service into clips looks for the speaker in each clip while you are
already waiting, so a clip opens with the speaker followed. That is the long part of that step now,
and the dock at the bottom of the page carries the bar, the fragment it is on and what is left. A clip that arrived on its own gets a
**Zoek de spreker** button. Either way the **Beeldkader** panel keeps both modes side by side: a
path that turned out badly is one click away from a static window you place yourself. A path found
in less than 55% of a clip is kept but not switched on.

Measured on a 90-second sermon at 1280×720, one camera: tracked in 15 seconds (six times realtime),
the speaker found in 100% of samples, the frame perfectly still on 93% of steps, and the largest
single step 1% of the width. Rendering the same clip both ways and looking for the head in the
finished 9:16 videos, 68 samples each: average distance from the centre 0.17 tracked against 0.49
static, and 0 samples with the head against the edge of the frame against 15. He stays in frame
either way on this clip, because the speaker stays behind the lectern; where they sit in the frame
is the difference. On a staged clip with a camera change in it the frame jumps inside one frame.
