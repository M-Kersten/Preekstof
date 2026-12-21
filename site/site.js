// Both pages. Without this file everything still works: the download links point straight
// at the files, the Windows steps show, and the film says where it can be watched.
(function () {
  var REPO = "M-Kersten/Preekstof";
  var LATEST = "https://github.com/" + REPO + "/releases/latest/download/";
  // The three installs a church can choose from. The names never change between releases;
  // the app and the README point at them too.
  var ASSETS = {
    windows: { file: "Preekstof-Setup.exe", label: "Download voor Windows", tab: "windows" },
    mac: { file: "Preekstof.dmg", label: "Download voor de Mac", tab: "mac" },
    "mac-intel": { file: "Preekstof-Mac-Intel.zip", label: "Download voor de Mac", tab: "mac" }
  };

  // Which computer this is. A guess, and every other download stays one click away.
  var ua = navigator.userAgent || "";
  var platform = (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || "";
  var phone = /Android|iPhone|iPad|iPod/i.test(ua) || (/Mac/i.test(platform) && navigator.maxTouchPoints > 1);
  var isMac = !phone && (/Mac/i.test(platform) || /Macintosh/.test(ua));
  var isWindows = !phone && (/Win/i.test(platform) || /Windows/.test(ua));

  // Safari says "Intel" on every Mac, so the browser cannot be asked. The graphics chip
  // can: an Apple chip draws with an Apple GPU, an Intel Mac with Intel or AMD graphics.
  function intelMac() {
    try {
      var gl = document.createElement("canvas").getContext("webgl");
      var info = gl && gl.getExtension("WEBGL_debug_renderer_info");
      var said = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : "";
      return /Intel|AMD|Radeon|NVIDIA/i.test(said) && !/Apple/i.test(said);
    } catch (e) {
      return false;
    }
  }
  var yours = isWindows ? "windows" : isMac ? (intelMac() ? "mac-intel" : "mac") : null;

  // A download is started from the install page, so the steps are on screen while the
  // file comes in. The links themselves still point at the file, for whoever has no script.
  function installPage(key) {
    return "installeren.html?download=" + key + "#" + ASSETS[key].tab;
  }
  document.querySelectorAll("[data-download]").forEach(function (link) {
    var key = link.getAttribute("data-download");
    if (ASSETS[key]) link.href = installPage(key);
  });

  // The big button on the start page names this computer, when it knows it.
  var main = document.getElementById("download-main");
  if (main && yours) {
    main.textContent = ASSETS[yours].label;
    main.href = installPage(yours);
  }
  var row = yours && document.getElementById("get-" + yours);
  if (row) row.classList.add("yours");

  // The install page: start the download it was sent here for, on the right tab.
  var tabs = document.querySelectorAll('[role="tab"]');
  function show(which, focus) {
    tabs.forEach(function (tab) {
      var on = tab.getAttribute("data-tab") === which;
      tab.setAttribute("aria-selected", String(on));
      tab.tabIndex = on ? 0 : -1;
      document.getElementById(tab.getAttribute("aria-controls")).hidden = !on;
      if (on && focus) tab.focus();
    });
  }
  tabs.forEach(function (tab, i) {
    tab.addEventListener("click", function () { show(tab.getAttribute("data-tab")); });
    tab.addEventListener("keydown", function (e) {
      var step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (!step) return;
      e.preventDefault();
      show(tabs[(i + step + tabs.length) % tabs.length].getAttribute("data-tab"), true);
    });
  });
  if (tabs.length) {
    var asked = (location.search.match(/[?&]download=([\w-]+)/) || [])[1];
    var hash = location.hash.replace("#", "");
    var tab = ASSETS[asked] ? ASSETS[asked].tab : hash === "mac" || hash === "windows" ? hash : isMac ? "mac" : "windows";
    show(tab);
    var started = document.getElementById("started");
    if (ASSETS[asked] && started) {
      var url = LATEST + ASSETS[asked].file;
      started.querySelector("code").textContent = ASSETS[asked].file;
      started.querySelector("a").href = url;
      started.hidden = false;
      // GitHub sends the file as a download, so this page stays where it is.
      setTimeout(function () { window.location.href = url; }, 300);
      // Reloading the page should not fetch it a second time.
      if (history.replaceState) history.replaceState(null, "", "installeren.html#" + tab);
    }
  }

  // The phone at the top: each clip plays its few seconds, then a fingertip pushes the next
  // one up, as on Reels or Shorts. Without sound, because the captions carry it. Somebody who
  // asked for less motion sees the first still and can press play; the clips then change
  // without sliding. It stops when it scrolls out of sight or the tab is hidden.
  var feed = document.getElementById("feed");
  var clips = feed ? Array.prototype.slice.call(feed.querySelectorAll("video")) : [];
  if (clips.length > 1) {
    var calm = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var pauseButton = document.getElementById("feed-pause");
    var touch = feed.parentNode.querySelector(".touch");
    // A copy of the first at the end, so the last swipes on to the first instead of
    // rolling back through all of them.
    var again = clips[0].cloneNode(true);
    feed.appendChild(again);
    clips.push(again);
    var at = 0, paused = calm, seen = true, waiting = null;

    var fetchClip = function (clip) {
      if (clip && !clip.getAttribute("src") && clip.getAttribute("data-src")) {
        clip.src = clip.getAttribute("data-src");
        clip.preload = "auto";
      }
    };
    var move = function (slide) {
      feed.style.transform = "translateY(" + (-100 * at) + "%)";
      feed.classList.toggle("still", !slide);
    };
    var run = function () {
      clearTimeout(waiting);
      if (paused || !seen) return;
      var clip = clips[at];
      fetchClip(clip);
      fetchClip(clips[at + 1]);  // the next one comes in while this one plays
      clip.currentTime = 0;
      var started = clip.play();
      // A phone in power saving plays nothing by itself: then the stills change by the clock.
      if (started && started.catch) started.catch(function () { waiting = setTimeout(advance, 4000); });
    };
    var advance = function () {
      clearTimeout(waiting);
      if (paused || !seen) return;
      clips[at].pause();
      at += 1;
      move(!calm);
      if (!calm && touch) {
        touch.classList.remove("go");
        void touch.offsetWidth;  // so the same animation runs again
        touch.classList.add("go");
      }
      if (at === clips.length - 1) {
        // On the copy of the first: once the slide is over, jump to the real one unseen.
        setTimeout(function () { at = 0; move(false); run(); }, calm ? 0 : 650);
      } else {
        run();
      }
    };
    clips.forEach(function (clip) { clip.addEventListener("ended", advance); });

    pauseButton.hidden = false;
    var label = function () {
      pauseButton.setAttribute("aria-pressed", String(paused));
      pauseButton.setAttribute("aria-label", paused ? "Clips afspelen" : "Clips pauzeren");
    };
    pauseButton.addEventListener("click", function () {
      paused = !paused;
      label();
      if (paused) { clearTimeout(waiting); clips[at].pause(); } else { run(); }
    });
    label();

    var watch = function (visible) {
      seen = visible && !document.hidden;
      if (seen) { run(); } else { clearTimeout(waiting); clips[at].pause(); }
    };
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (entries) { watch(entries[0].isIntersecting); }, { threshold: 0.3 }).observe(feed.parentNode);
    }
    document.addEventListener("visibilitychange", function () { watch(!document.hidden); });
    move(false);
    run();
  }

  // The film comes from YouTube, and only once somebody asks for it. Until then the page
  // shows a still of its own, so visiting it tells YouTube nothing.
  var play = document.getElementById("video-play");
  if (play) {
    play.addEventListener("click", function () {
      var frame = document.createElement("iframe");
      frame.src = "https://www.youtube-nocookie.com/embed/" + play.getAttribute("data-video") + "?autoplay=1&rel=0";
      frame.title = "Preekstof in dertig seconden";
      frame.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
      frame.allowFullscreen = true;
      frame.referrerPolicy = "strict-origin-when-cross-origin";
      play.parentNode.replaceChild(frame, play);
    });
  }

  // The version, the date and the sizes, from GitHub. Without an answer the page simply
  // stays as it is: the links always point at the newest release.
  var release = document.getElementById("release");
  if (!release) return;
  fetch("https://api.github.com/repos/M-Kersten/Preekstof/releases/latest", { headers: { Accept: "application/vnd.github+json" } })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (latest) {
      if (!latest || !latest.tag_name) return;
      var found = {};
      (latest.assets || []).forEach(function (a) { found[a.name] = a; });
      document.querySelectorAll("[data-asset]").forEach(function (link) {
        var asset = found[link.getAttribute("data-asset")];
        var size = link.parentNode.querySelector(".size");
        if (asset) {
          if (size) size.textContent = " · " + Math.round(asset.size / 1e6) + " MB";
        } else {
          link.parentNode.classList.add("missing");
          link.href = latest.html_url;
          if (size) size.textContent = " · bij deze versie nog niet beschikbaar";
        }
      });
      var when = latest.published_at ? new Date(latest.published_at).toLocaleDateString("nl-NL", { day: "numeric", month: "long", year: "numeric" }) : "";
      release.textContent = "Versie " + latest.tag_name.replace(/^v/, "") + (when ? ", " + when : "") + ". ";
      var link = document.createElement("a");
      link.href = latest.html_url;
      link.textContent = "Wat er in deze versie veranderde";
      release.appendChild(link);
    })
    .catch(function () {});
})();
