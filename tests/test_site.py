"""The two pages a church is sent to, kept in step with what the release builds."""

import re
from pathlib import Path

import pytest

from backend import updates
from tools import site_clips

ROOT = Path(__file__).resolve().parent.parent
SITE = ROOT / "site"
HOME = (SITE / "index.html").read_text(encoding="utf-8")
INSTALL = (SITE / "installeren.html").read_text(encoding="utf-8")
CSS = (SITE / "site.css").read_text(encoding="utf-8")
SCRIPT = (SITE / "site.js").read_text(encoding="utf-8")
PAGES = {"index.html": HOME, "installeren.html": INSTALL}
WORKFLOW = (ROOT / ".github" / "workflows" / "pages.yml").read_text(encoding="utf-8")
COPY = WORKFLOW.split("run: |", 1)[1].split("- uses:", 1)[0]
REPO = re.search(r"repos/([^/]+/[^/]+)/releases", updates.RELEASES).group(1)
LATEST = f"https://github.com/{REPO}/releases/latest/download/"


@pytest.mark.parametrize("name", sorted(updates.BUNDLES.values()) + ["Preekstof.dmg", "Preekstof-Setup.exe"])
def test_every_download_has_a_link_that_finds_it(name):
    """Renaming a download in the release without the page means a link that gives a 404."""
    assert LATEST + name in HOME


@pytest.mark.parametrize("key, name", [("windows", "Preekstof-Setup.exe"), ("mac", "Preekstof.dmg"),
                                       ("mac-intel", "Preekstof-Mac-Intel.zip")])
def test_the_three_installs_are_offered_and_known_to_the_script(key, name):
    """The rows on the start page, and the script that starts them from the install page."""
    assert f'data-download="{key}" data-asset="{name}" href="{LATEST}{name}"' in HOME
    assert re.search(rf'"?{re.escape(key)}"?: {{ file: "{re.escape(name)}"', SCRIPT), key
    assert f'var LATEST = "https://github.com/" + REPO + "/releases/latest/download/";' in SCRIPT
    assert f'var REPO = "{REPO}";' in SCRIPT


def test_the_release_builds_what_the_buttons_ask_for():
    workflow = (ROOT / ".github" / "workflows" / "release.yml").read_text(encoding="utf-8")
    for name in ("Preekstof.dmg", "Preekstof-Setup.exe"):
        assert name in workflow, name


def test_the_site_asks_the_same_repository_the_update_button_asks():
    assert f"api.github.com/repos/{REPO}/releases/latest" in SCRIPT


def test_each_page_reaches_the_other_and_the_downloads():
    for page in PAGES.values():
        assert 'href="installeren.html"' in page
        assert 'href="index.html' in page or page is HOME
        assert "#downloaden" in page
    assert 'id="downloaden"' in HOME


def test_the_install_page_keeps_its_tabs_and_the_warnings_drawn_out():
    assert INSTALL.count('role="tab"') == 2 and INSTALL.count('role="tabpanel"') == 2
    for panel in ("voor-windows", "voor-mac"):
        assert f'id="{panel}"' in INSTALL and f'aria-controls="{panel}"' in INSTALL
    assert "Windows heeft uw pc beveiligd" in INSTALL and "Toch uitvoeren" in INSTALL
    assert 'id="started"' in INSTALL  # where a download started from the start page is announced


def _local(page: str) -> set[str]:
    """What a page loads from beside itself, now or once the script asks for it."""
    return set(re.findall(r'(?:src|href|poster|data-src)="([^"#:?]+\.(?:svg|css|js|jpg|webp|png|mp4))"', page))


def test_what_the_pages_load_is_put_next_to_them():
    """The workflow copies every file in by name, and nothing is missing from the repository."""
    loaded = _local(HOME) | _local(INSTALL)
    assert {"site.css", "site.js", "icon.svg", "video-poster.jpg"} <= loaded
    pictures = set(re.findall(r"for picture in ([\w ]+); do", COPY)[0].split())
    for path in sorted(loaded):
        if path == "icon.svg":
            assert "cp frontend/public/icon.svg _site/" in COPY
        elif path.startswith("beeld/feed-"):
            assert "cp site/beeld/feed-*.mp4 site/beeld/feed-*.webp _site/beeld/" in COPY
            assert (SITE / path).is_file(), path
        elif path.startswith("beeld/"):
            stem = path.removeprefix("beeld/").removesuffix(".webp")
            assert stem in pictures, path
            assert (SITE / path).is_file(), path
        else:
            assert re.search(rf"cp [^\n]*site/{re.escape(path)}", COPY), path
            assert (SITE / path).is_file(), path
    for name in PAGES:
        assert f"site/{name}" in COPY


def test_the_fonts_the_stylesheet_names_are_copied():
    weights = COPY.split("for weight in", 1)[1].split(";")[0].split()
    for weight in re.findall(r"fonts/Poppins-(\w+)\.ttf", CSS):
        assert weight in weights, weight
        assert (ROOT / "templates" / "fonts" / f"Poppins-{weight}.ttf").is_file()
    assert not re.findall(r"fonts/((?!Poppins)\w+-\w+\.ttf)", CSS)


def test_the_pictures_stay_light():
    """The start page is the first thing a church sees, often on a phone."""
    pictures = sorted((SITE / "beeld").glob("*.webp"))
    assert pictures
    assert sum(p.stat().st_size for p in pictures) < 400_000
    clips = sorted((SITE / "beeld").glob("feed-*.mp4"))
    assert sum(c.stat().st_size for c in clips) < site_clips.HEAVY


def test_the_phone_swipes_through_every_clip_there_is():
    """The page lists exactly the clips tools/site_clips.py made, each with its still, and
    only the first loads with the page."""
    clips = sorted(p.name for p in (SITE / "beeld").glob("feed-*.mp4"))
    assert len(clips) >= 2
    listed = HOME.split("<!-- clips -->", 1)[1].split("<!-- /clips -->", 1)[0]
    assert listed.strip() == site_clips.slides(len(clips)).strip()
    for name in clips:
        assert (SITE / "beeld" / name.replace(".mp4", ".webp")).is_file(), name
    assert listed.count('src="beeld/feed-') - listed.count('data-src="beeld/feed-') == 1


def test_the_phone_can_be_stopped():
    """Something that moves by itself for more than five seconds needs a way to stop it."""
    assert 'id="feed-pause"' in HOME and 'getElementById("feed-pause")' in SCRIPT
    assert "prefers-reduced-motion: reduce" in SCRIPT


def test_every_picture_says_what_it_shows():
    for name, page in PAGES.items():
        for tag in re.findall(r"<img [^>]*>", page):
            assert 'alt="' in tag, (name, tag)
            if "beeld/" in tag:
                assert re.search(r'alt="[^"]{20,}"', tag), (name, tag)


def test_the_film_waits_for_a_click():
    """The YouTube player is made when somebody presses play, never when the page opens."""
    for page in PAGES.values():
        assert "<iframe" not in page
    assert "youtube-nocookie.com/embed/" in SCRIPT
    assert 'src="video-poster.jpg"' in HOME and "cp site/video-poster.jpg _site/" in COPY


def test_moving_things_listen_to_reduced_motion():
    assert "prefers-reduced-motion: reduce" in CSS


def test_nothing_on_the_pages_comes_from_another_server():
    """Fonts from Google would hand every visitor's address to Google; nothing else is needed."""
    for page in PAGES.values():
        loaded = re.findall(r'(?:src|href)="(https?://[^"]+)"', page)  # mailto: is not loaded
        assert all(url.startswith("https://github.com/") for url in loaded), loaded
        assert "fonts.googleapis" not in page
    assert "fonts.googleapis" not in CSS and "url(http" not in CSS


def test_only_the_release_branch_publishes():
    """Work on the site on another branch must not replace the page that is online."""
    assert 'branches: ["claude/church-reel-maker-part-1-hq8331"]' in WORKFLOW
