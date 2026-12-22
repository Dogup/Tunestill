// Runs inside the real YouTube page. Reports what is playing and carries out player commands.
(() => {
  if (window.top !== window || location.origin !== "https://www.youtube.com" || window.__tunestill) return;

  const $ = (s) => document.querySelector(s);
  const player = () => { const p = $("#movie_player"); return p && typeof p.getPlayerState === "function" ? p : null; };
  const send = (m) => { try { window.ipc.postMessage(JSON.stringify(m)); } catch { /* app is closing */ } };
  const quiet = (f, other) => { try { return f() ?? other; } catch { return other; } };

  // YouTube keeps its player preferences here and reads them before the player starts.
  const prefer = (key, value) => quiet(() => {
    const now = Date.now(), text = JSON.stringify({ data: JSON.stringify(value), expiration: now + 2.5e9, creation: now });
    localStorage.setItem(key, text);
    sessionStorage.setItem(key, text);
  });
  const keepVolume = (volume, muted) => prefer("yt-player-volume", { volume, muted });

  // The smallest picture, so nothing large is fetched for a video nobody sees.
  prefer("yt-player-quality", { quality: 144, previousQuality: 144 });
  // Every page load would otherwise start at full volume.
  if (window.__tunestillStart && !quiet(() => sessionStorage.getItem("tunestill-started"))) {
    keepVolume(window.__tunestillStart.volume, !!window.__tunestillStart.muted);
    quiet(() => sessionStorage.setItem("tunestill-started", "1"));
  }

  const videoId = () => quiet(() => new URLSearchParams(location.search).get("v"), null);

  // The song in the player; it may be playing in the corner of another page.
  const current = () => quiet(() => player().getVideoData().video_id, null) ?? videoId();

  // What YouTube itself knows about the open video: its list, what follows, its chapters.
  const known = () => quiet(() => $("ytd-watch-flexy").data, null);
  const results = () => quiet(() => known().contents.twoColumnWatchNextResults, null);
  const words = (x) => x?.simpleText ?? x?.content ?? x?.runs?.map((r) => r.text).join("") ?? "";

  function upcoming(p) {
    const list = quiet(() => p.getPlaylist(), null), r = results();
    if (list?.length) {
      const rows = quiet(() => r.playlist.playlist.contents, []).map((c) => c.playlistPanelVideoRenderer).filter(Boolean);
      const names = new Map(rows.map((v) => [v.videoId, { title: words(v.title), author: words(v.shortBylineText) }]));
      const i = quiet(() => p.getPlaylistIndex(), 0), from = quiet(() => p.getPlaylistId(), "") || undefined;
      return list.slice(i + 1, i + 5).map((id) => ({ id, ...names.get(id), list: from }));
    }
    // The one YouTube will start by itself comes first, then its suggestions.
    const near = quiet(() => r.secondaryResults.secondaryResults.results, []).flatMap((x) => x.itemSectionRenderer?.contents ?? [x]).map((x) => {
      const old = x.compactVideoRenderer, now = x.lockupViewModel, about = now?.metadata?.lockupMetadataViewModel;
      if (old) return { id: old.videoId, title: words(old.title), author: words(old.shortBylineText) };
      if (now?.contentType && now.contentType !== "LOCKUP_CONTENT_TYPE_VIDEO") return null;
      return now && { id: now.contentId, title: words(about?.title), author: words(about?.metadata?.contentMetadataViewModel?.metadataRows?.[0]?.metadataParts?.[0]?.text) };
    }).filter((x) => x?.id?.length === 11);
    const over = quiet(() => known().playerOverlays.playerOverlayRenderer.autoplay.playerOverlayAutoplayRenderer, null);
    const auto = over?.videoId ?? quiet(() => r.autoplay.autoplay.sets[0].autoplayVideo.watchEndpoint.videoId, null);
    const first = auto && (near.find((x) => x.id === auto) ?? { id: auto, title: words(over?.videoTitle), author: words(over?.byline) });
    const seen = new Set([current()]);
    return [first, ...near].filter((x) => x && !seen.has(x.id) && seen.add(x.id)).slice(0, 4);
  }

  // A long video with several chapters is a mix: its chapters are the songs.
  const mix = { id: null, marks: [] };
  function readMix(id, length) {
    if (mix.id === id && mix.marks.length) return;
    const data = known();
    if (!(length >= 900) || quiet(() => data.currentVideoEndpoint.watchEndpoint.videoId, null) !== id) { if (mix.id !== id) { mix.id = id; mix.marks = []; } return; }
    const maps = quiet(() => data.playerOverlays.playerOverlayRenderer.decoratedPlayerBarRenderer.decoratedPlayerBarRenderer.playerBar.multiMarkersPlayerBarRenderer.markersMap, null) ?? [];
    const rows = maps.map((m) => m.value?.chapters).find((c) => c?.length) ?? [];
    const marks = rows.map((c) => ({ t: (c.chapterRenderer?.timeRangeStartMillis ?? 0) / 1000, title: words(c.chapterRenderer?.title) }));
    mix.id = id;
    mix.marks = marks.length >= 4 ? marks : [];
    if (mix.marks.length) send({ type: "marks", id, marks: mix.marks });
  }
  const marksNow = () => (mix.id === current() ? mix.marks : []);

  /* ---------- the scene of this moment, from the small previews YouTube shows while seeking ---------- */
  const EVERY = 20; // seconds
  const scene = { id: null, part: 0 };
  /** Where the preview for second `t` is: { url, x, y, w, h }, or nothing. Exact numbers come from YouTube's own description. */
  function preview(spec, t, length) {
    const [base, ...levels] = (spec ?? "").split("|"), level = levels.length - 1;
    const [w, h, count, across, down, every, name, sign] = (levels[level] ?? "").split("#").map((v, i) => (i < 6 ? +v : v));
    if (!(w > 0 && h >= 90 && count > 0 && across > 0 && down > 0)) return null;
    const i = Math.min(count - 1, Math.floor(every > 0 ? (t * 1000) / every : (t / (length || 1)) * count)), on = i % (across * down);
    const url = base.replace("$L", level).replace("$N", name).replace("$M", Math.floor(i / (across * down))) + "&sigh=" + sign;
    return url.startsWith("https://i.ytimg.com/") ? { url, x: (on % across) * w, y: Math.floor(on / across) * h, w, h } : null;
  }
  async function showScene() {
    const p = player(), v = p?.querySelector("video");
    if (!v || p.classList.contains("ad-showing")) return;
    const answer = quiet(() => p.getPlayerResponse(), null), id = answer?.videoDetails?.videoId, t = quiet(() => p.getCurrentTime(), 0);
    if (!id || id !== current() || answer.videoDetails.isLive) return;
    const part = Math.floor(t / EVERY);
    if (scene.id !== id) { scene.id = id; scene.part = 0; }
    if (part === scene.part) return;
    scene.part = part;
    if (!part) { send({ type: "scene", id, picture: "" }); return; } // the start belongs to the still
    const at = preview(quiet(() => answer.storyboards.playerStoryboardSpecRenderer.spec, ""), t, quiet(() => p.getDuration(), 0));
    if (!at) return;
    try {
      const sheet = await (await fetch(at.url)).blob(), cut = await createImageBitmap(sheet, at.x, at.y, at.w, at.h);
      const board = new OffscreenCanvas(at.w, at.h);
      board.getContext("2d").drawImage(cut, 0, 0);
      cut.close();
      const blob = await board.convertToBlob({ type: "image/jpeg", quality: 0.9 });
      const picture = await new Promise((done) => { const r = new FileReader(); r.onload = () => done(r.result); r.readAsDataURL(blob); });
      if (scene.id === id && scene.part === part) send({ type: "scene", id, picture });
    } catch { /* the picture before stays */ }
  }
  setInterval(showScene, 1000);

  const likeButton = () => $("ytd-watch-metadata like-button-view-model button");
  const shuffleButton = () => [...document.querySelectorAll("ytd-playlist-panel-renderer #playlist-action-menu button")].at(-1);

  function read() {
    const p = player(), v = p?.querySelector("video");
    if (!p || !v) return null;
    const data = quiet(() => p.getVideoData(), {});
    if (!data.video_id) return null;
    const ids = quiet(() => p.getPlaylist(), null);
    const like = likeButton();
    const ad = p.classList.contains("ad-showing");
    const reason = v.currentTime === 0 && v.paused ? $(".ytp-error-content-wrap-reason") : null;
    if (!ad) readMix(data.video_id, quiet(() => p.getDuration(), 0));
    return {
      type: "state",
      id: data.video_id,
      title: data.title || "",
      author: data.author || "",
      t: ad ? 0 : quiet(() => p.getCurrentTime(), 0),
      d: quiet(() => p.getDuration(), 0),
      playing: !v.paused && !v.ended,
      ad,
      stuck: !v.paused && !v.ended && v.readyState < 3,
      live: !!data.isLive,
      muted: quiet(() => p.isMuted(), false),
      volume: fading ? fading.from : quiet(() => p.getVolume(), 100),
      repeat: v.loop,
      shuffle: shuffleButton()?.getAttribute("aria-pressed") === "true",
      liked: quiet(() => window.ytcfg.get("LOGGED_IN"), false) && like ? like.getAttribute("aria-pressed") === "true" : null,
      list: ids?.length ? {
        id: quiet(() => p.getPlaylistId(), "") || "",
        title: quiet(() => $("ytd-watch-flexy").data.contents.twoColumnWatchNextResults.playlist.playlist.title, ""),
        index: quiet(() => p.getPlaylistIndex(), 0) + 1,
        count: ids.length,
      } : null,
      next: upcoming(p),
      hand: byHand() || Date.now() - keyed < 8000,
      error: !!reason,
      reason: (reason?.innerText ?? "").split("\n")[0].trim(),
    };
  }

  // Events come in bunches: one report for each bunch, never put off by the next one.
  let timer = 0;
  function report() {
    timer ||= setTimeout(() => {
      timer = 0;
      const now = read();
      if (now) send(now);
    }, 60);
  }

  // Media events do not bubble, but they can be caught on the way down.
  for (const e of ["playing", "waiting", "pause", "ended", "seeked", "durationchange", "volumechange", "ratechange", "emptied"]) {
    document.addEventListener(e, () => report(), true);
  }

  // "playing" often comes while the time still stands at 0, and YouTube may start a video over.
  // Every start is reported once more as soon as the time really moves.
  let looking = 0;
  function moving() {
    looking = 0;
    const v = player()?.querySelector("video");
    if (v && !v.paused && v.currentTime > 0.15) report(); else if (!v?.paused) look();
  }
  function look() { looking ||= setTimeout(moving, 250); }
  document.addEventListener("playing", look, true);
  look();

  // Fallback for ads the blocker lets through: silent and over in a moment.
  let muted = false;
  function passAd() {
    const p = player(), v = p?.querySelector("video");
    if (!v) return;
    if (p.classList.contains("ad-showing")) {
      if (!v.muted) { v.muted = true; muted = true; }
      $(".ytp-skip-ad-button, .ytp-ad-skip-button-modern")?.click();
      if (Number.isFinite(v.duration) && v.duration > 1 && v.currentTime < v.duration - 0.3) v.currentTime = v.duration - 0.1;
    } else if (muted) { v.muted = false; muted = false; }
  }

  let theirs = false; // a dialog the person opened, even if they left it open
  setInterval(() => {
    passAd();
    window._lact = Date.now(); // the person is listening, so YouTube should not stop the list
    // "Still watching?" is answered only when it comes up while nobody can see it.
    const ask = $("yt-confirm-dialog-renderer"), open = !!ask?.offsetParent;
    if (!open || !document.hidden) theirs = open;
    if (open && !theirs && location.pathname === "/watch" && player()?.querySelector("video")?.paused) {
      (ask.querySelector("#confirm-button button") ?? ask.querySelector("#confirm-button"))?.click();
    }
  }, 1000);
  setInterval(() => report(), 10000);

  // Leaving the browse view: only when the person opened a video, not when the list moved on.
  let touched = 0;
  const touch = (e) => { if (e.isTrusted && (e.type !== "keydown" || e.key === "Enter")) touched = Date.now(); };
  addEventListener("click", touch, true);
  addEventListener("keydown", touch, true);
  const byHand = () => Date.now() - touched < 8000;
  let keyed = 0; // a media key: a choice of the person too, but no reason to leave the browse view
  let fallback = 0;
  let shown = videoId();
  document.addEventListener("yt-navigate-finish", () => {
    const short = location.pathname.match(/^\/shorts\/([\w-]{11})/);
    if (short) {
      if (byHand()) send({ type: "picked", id: short[1] });
      location.replace("/watch?v=" + short[1]);
      return;
    }
    const id = location.pathname === "/watch" ? videoId() : null;
    if (location.pathname === "/results" || (id && byHand())) clearTimeout(fallback);
    if (id && id !== shown && byHand()) send({ type: "picked", id });
    shown = id;
    report();
  });
  // The list, the suggestions and the chapters of a new video arrive a little after the video itself.
  document.addEventListener("yt-page-data-updated", () => report());

  /* ---------- sleep: the sound goes down slowly ---------- */
  let fading = null; // { from, timer }
  function endFade(p) {
    if (!fading) return;
    clearInterval(fading.timer);
    p.setVolume(fading.from);
    keepVolume(fading.from, false);
    fading = null;
  }
  function fade(p, s) {
    const from = p.getVolume(), steps = s * 5;
    let step = 0;
    fading = { from, timer: setInterval(() => {
      if (++step < steps) { p.setVolume(Math.round(from * (1 - step / steps))); return; }
      p.pauseVideo();
      endFade(p);
      report();
    }, 200) };
  }

  /** Looks for something without leaving the page, so the music goes on in the corner. */
  function search(words) {
    const there = () => location.pathname === "/results";
    run.corner();
    // Worst case the music pauses, but the person still gets the results.
    clearTimeout(fallback);
    fallback = setTimeout(() => { if (!there()) location.assign("/results?search_query=" + encodeURIComponent(words)); }, 2900);
    setTimeout(() => quiet(() => {
      const box = $("input[name=search_query]"); // by name: YouTube keeps a hidden field for pictures before it
      if (!box) return;
      box.focus();
      box.value = words;
      box.dispatchEvent(new Event("input", { bubbles: true }));
      ($("yt-searchbox button[class*=earchButton], button#search-icon-legacy") ?? box.form?.querySelector("button[type=submit]"))?.click();
    }), 400);
  }

  let going = 0; // only the last choice may still load the page
  const run = {
    resume(p) { p.playVideo(); },
    pause(p) { p.pauseVideo(); },
    seek(p, m) { p.seekTo(m.t, true); },
    skip(p, m) { p.seekTo(Math.max(0, p.getCurrentTime() + m.by), true); },
    volume(p, m) { if (p.isMuted()) p.unMute(); p.setVolume(m.v); keepVolume(m.v, false); },
    hush(p, m) { if (m.on) p.mute(); else p.unMute(); keepVolume(m.v, m.on); },
    loop(p, m) { p.querySelector("video").loop = m.on; },
    next(p) {
      const t = p.getCurrentTime(), mark = marksNow().find((m) => m.t > t + 1);
      if (mark) p.seekTo(mark.t, true); else run.onward(p);
    },
    go(p, m) {
      const watchEndpoint = { videoId: m.id };
      if (m.list) watchEndpoint.playlistId = m.list;
      if (m.t > 0) watchEndpoint.startTimeSeconds = Math.floor(m.t);
      const url = m.url.replace(location.origin, "");
      quiet(() => $("ytd-app").fire("yt-navigate", { endpoint: { commandMetadata: { webCommandMetadata: { url, webPageType: "WEB_PAGE_TYPE_WATCH", rootVe: 3832 } }, watchEndpoint } }));
      clearTimeout(going);
      going = setTimeout(() => { if (videoId() !== m.id || quiet(() => player().getVideoData().video_id) !== m.id) location.assign(m.url); }, 4000);
    },
    onward(p) {
      const list = quiet(() => p.getPlaylist(), null), button = $(".ytp-next-button");
      if (!list?.length && button) button.click(); else p.nextVideo();
    },
    jump(p, m) {
      const i = quiet(() => p.getPlaylist().indexOf(m.id), -1);
      if (i >= 0) p.playVideoAt(i); else location.assign("/watch?v=" + m.id);
    },
    prev(p) {
      const t = p.getCurrentTime(), here = marksNow().filter((m) => m.t <= t), start = here.at(-1)?.t ?? 0;
      if (t - start > 5) { p.seekTo(start, true); return; }
      if (here.length > 1) { p.seekTo(here.at(-2).t, true); return; }
      if (quiet(() => p.getPlaylist(), null)?.length) { p.previousVideo(); return; }
      // Back only to another song, never to the home or search page.
      const before = quiet(() => navigation.entries()[navigation.currentEntry.index - 1].url, "");
      if (before.startsWith(location.origin + "/watch?")) history.back(); else p.seekTo(0, true);
    },
    shuffle() { shuffleButton()?.click(); },
    like() { likeButton()?.click(); },
    fade(p, m) { const v = p.querySelector("video"); if (v && !v.paused) fade(p, m.s); },
    // Keeps the music going in YouTube's own corner player while the person looks around.
    corner() {
      if (location.pathname !== "/watch") return;
      const button = $(".ytp-miniplayer-button");
      if (button) button.click();
      else document.dispatchEvent(new KeyboardEvent("keydown", { key: "i", code: "KeyI", keyCode: 73, bubbles: true })); // YouTube's own shortcut
    },
    search(p, m) { search(m.text); },
  };

  // Keyboard media keys. YouTube offers next and previous only inside a list, and sets its own at each start.
  function mediaKeys() {
    for (const [key, name] of [["nexttrack", "next"], ["previoustrack", "prev"]]) {
      quiet(() => navigator.mediaSession.setActionHandler(key, () => { const p = player(); if (p) { keyed = Date.now(); endFade(p); run[name](p); } }));
    }
  }
  document.addEventListener("playing", () => { mediaKeys(); setTimeout(mediaKeys, 1500); }, true);

  Object.defineProperty(window, "__tunestill", {
    value: Object.freeze({
      run(m) {
        const p = player();
        if (!p && (m.cmd === "volume" || m.cmd === "hush")) keepVolume(m.v, !!m.on);
        if (!p && m.cmd === "search") search(m.text);
        if (p && Object.hasOwn(run, m.cmd)) { endFade(p); run[m.cmd](p, m); report(); }
      },
    }),
  });
})();
