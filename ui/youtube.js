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
    mix.id = id;
    mix.marks = [];
    // The panel and the media keys must use one complete set of cuts. Respect the
    // same count and byte limits as parse_page, including for multibyte titles.
    if (rows.length < 4 || rows.length > 1024) return;
    const marks = rows.map((c) => ({ t: (c.chapterRenderer?.timeRangeStartMillis ?? 0) / 1000, title: Array.from(words(c.chapterRenderer?.title) || "").slice(0, 120).join("") }));
    if (marks.some(({ t }, i) => !(t >= 0 && t < length) || (i && t <= marks[i - 1].t))) return;
    const message = { type: "marks", id, marks };
    if (new TextEncoder().encode(JSON.stringify(message)).length > 64 * 1024) return;
    mix.marks = marks;
    send(message);
  }
  const marksNow = () => (mix.id === current() ? mix.marks : []);

  const likeButton = () => $("ytd-watch-metadata like-button-view-model button");
  const shuffleButton = () => [...document.querySelectorAll("ytd-playlist-panel-renderer #playlist-action-menu button")].at(-1);

  // YouTube clears the media clock before showing an error. Keep a local
  // checkpoint without sending extra UI updates on every media event.
  let heard = null;
  document.addEventListener("timeupdate", (e) => {
    const v = e.target;
    if (!v || v.paused || v.ended || v.seeking || v.readyState < 2 || !(v.currentTime > 0)) return;
    const p = player();
    if (p?.querySelector("video") !== v || p.classList.contains("ad-showing")) return;
    const id = quiet(() => p.getVideoData().video_id);
    if (id) heard = { id, t: v.currentTime, when: Date.now() };
  }, true);
  const stoppedAt = (id) => heard?.id === id && Date.now() - heard.when < 30000 ? heard.t : 0;

  // A video that cannot be played has no id in the player, only in the address. The player may still
  // speak of the video before, so this has to stand for a moment.
  let refused = { id: null, since: 0 };
  // One number for each load of the page, so that the app can tell a page from the one before it.
  const load = quiet(() => performance.timeOrigin, 0);
  function sessionHint() {
    const value = quiet(() => window.ytcfg.get("LOGGED_IN"));
    return typeof value === "boolean" ? value : null;
  }
  function refusal(p) {
    const id = videoId(), why = quiet(() => p.getPlayerResponse().playabilityStatus, null);
    if (!id || !why?.status || why.status === "OK") { refused = { id: null, since: 0 }; return null; }
    if (refused.id !== id) { refused = { id, since: Date.now() }; setTimeout(report, 1200); }
    if (Date.now() - refused.since < 1000) return null;
    cancelNavigation();
    // Asking for a sign-in is about the person, not about this video: the next one would ask as well.
    const gone = ["ERROR", "UNPLAYABLE", "LIVE_STREAM_OFFLINE"].includes(why.status);
    return { type: "state", id, page: load, signed_in: sessionHint(), t: stoppedAt(id), volume: quiet(() => p.getVolume(), 100), muted: quiet(() => p.isMuted(), false), next: upcoming(p), playing: false, error: true, gone, reason: String(why.reason ?? "").trim() };
  }

  function read() {
    const p = player(), v = p?.querySelector("video");
    if (!p || !v) return null;
    const data = quiet(() => p.getVideoData(), {});
    if (!data.video_id) return refusal(p);
    refused.id = null;
    const ids = quiet(() => p.getPlaylist(), null);
    const like = likeButton();
    const ad = p.classList.contains("ad-showing");
    const session = sessionHint();
    const reason = v.currentTime === 0 && v.paused ? $(".ytp-error-content-wrap-reason") : null;
    if (!ad) readMix(data.video_id, quiet(() => p.getDuration(), 0));
    return {
      type: "state",
      speed: v.playbackRate || 1,
      signed_in: session,
      page: load,
      public: quiet(() => {
        const info=p.getPlayerResponse(), m=info.microformat.playerMicroformatRenderer;
        return info.videoDetails.videoId===data.video_id && m.isUnlisted===false && info.videoDetails.isPrivate===false;
      },false),
      id: data.video_id,
      title: data.title || "",
      author: data.author || "",
      t: ad ? 0 : reason ? stoppedAt(data.video_id) : quiet(() => p.getCurrentTime(), 0),
      d: quiet(() => p.getDuration(), 0),
      playing: !v.paused && !v.ended,
      ad,
      stuck: !v.paused && !v.ended && (v.readyState < 3 || !!v.seeking),
      waited: !v.paused && v.readyState < 3 && waiting ? performance.now() - waiting : 0,
      live: !!data.isLive,
      muted: quiet(() => p.isMuted(), false),
      volume: fading ? fading.from : quiet(() => p.getVolume(), 100),
      repeat: v.loop,
      shuffle: shuffleButton()?.getAttribute("aria-pressed") === "true",
      liked: session && like ? like.getAttribute("aria-pressed") === "true" : null,
      list: ids?.length ? {
        id: quiet(() => p.getPlaylistId(), "") || "",
        title: quiet(() => $("ytd-watch-flexy").data.contents.twoColumnWatchNextResults.playlist.playlist.title, ""),
        index: quiet(() => p.getPlaylistIndex(), 0) + 1,
        count: ids.length,
      } : null,
      next: upcoming(p),
      stop: stopped && v.paused,
      hand: byHand() || Date.now() - keyed < 8000,
      error: !!reason,
      reason: (reason?.innerText ?? "").split("\n")[0].trim(),
    };
  }

  // Events come in bunches: one report for each bunch, never put off by the next one.
  let timer = 0;
  function flush() {
    timer = 0;
    const now = read();
    if (going && now?.id === going.id && videoId() === going.id) cancelNavigation();
    if (now) send(now);
  }
  function report() {
    timer ||= setTimeout(flush, 60);
  }
  // A hidden page can delay a timer by a second. An actual error can be
  // handed off immediately. Ordinary pauses and track changes still coalesce.
  let errorWatch;
  function mediaEvent(e) {
    const v = e.target;
    // YouTube sometimes paints the error after clearing the media element.
    // Observe only this transition, never the entire watch page during playback.
    const p = player();
    if (v && p?.querySelector("video") === v) {
      if (e.type === "playing") { errorWatch?.disconnect(); errorWatch = null; }
      if (!errorWatch && (e.type === "emptied" || e.type === "pause") && v.paused &&
          v.currentTime === 0 && stoppedAt(current()) && typeof MutationObserver !== "undefined") {
        const done = () => { watch.disconnect(); if (errorWatch === watch) errorWatch = null; };
        const watch = errorWatch = new MutationObserver(() => {
          if (p !== player() || p.querySelector("video") !== v || !v.paused || v.currentTime !== 0) return done();
          if ($(".ytp-error-content-wrap-reason")?.innerText?.trim()) {
            done(); clearTimeout(timer); flush();
          }
        });
        watch.observe(p, { childList: true, subtree: true, characterData: true });
        setTimeout(done, 2000);
      }
    }
    // Seeks need an immediate start/finish signal. A background timer
    // can be a second late and make a completed seek look stalled.
    const seek = e.type === "seeking" || e.type === "seeked" || e.type === "playing";
    if (v && v === player()?.querySelector("video") &&
        (seek || (v.paused && v.currentTime === 0 && $(".ytp-error-content-wrap-reason")?.innerText?.trim()))) {
      clearTimeout(timer);
      flush();
    } else report();
  }

  // Media events do not bubble, but they can be caught on the way down.
  for (const e of ["playing", "waiting", "pause", "ended", "seeking", "seeked", "durationchange", "volumechange", "ratechange", "emptied"]) {
    document.addEventListener(e, mediaEvent, true);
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
  let muted = false; // by us
  let hushed = false; // by the person, also during the ad
  function passAd() {
    const p = player(), v = p?.querySelector("video");
    if (!v) return;
    if (p.classList.contains("ad-showing")) {
      if (!muted) { hushed = v.muted; muted = true; }
      v.muted = true;
      $(".ytp-skip-ad-button, .ytp-ad-skip-button-modern")?.click();
      if (Number.isFinite(v.duration) && v.duration > 1 && v.currentTime < v.duration - 0.3) v.currentTime = v.duration - 0.1;
    } else if (muted) { v.muted = hushed; muted = false; }
  }

  let theirs = false; // a dialog the person opened, even if they left it open
  /** "Still watching?" is answered only when it comes up while nobody can see it. */
  function goOn() {
    const ask = $("yt-confirm-dialog-renderer"), open = !!ask?.offsetParent;
    if (!open || !document.hidden) theirs = open;
    if (open && !theirs && location.pathname === "/watch" && player()?.querySelector("video")?.paused) {
      (ask.querySelector("#confirm-button button") ?? ask.querySelector("#confirm-button"))?.click();
    }
  }
  // A page that fails before its first sound sends no media event with it. Without this look the app
  // would hear of it only with the regular report, up to ten seconds later.
  let failing = false;
  function lookForError() {
    const v = player()?.querySelector("video");
    const now = !!v && v.paused && v.currentTime === 0 && !!$(".ytp-error-content-wrap-reason")?.innerText?.trim();
    if (now && !failing) report();
    failing = now;
  }
  setInterval(() => {
    passAd();
    lookForError();
    window._lact = Date.now(); // the person is listening, so YouTube should not stop the list
    goOn();
  }, 1000);
  // The question stops the music, so it is looked for right after a stop and not only once a second.
  document.addEventListener("pause", () => { for (const ms of [0, 60, 200, 450]) setTimeout(goOn, ms); }, true);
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
    if (id && id !== shown && byHand()) { cancelNavigation(); send({ type: "picked", id }); }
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
    const steps = s * 5;
    let step = 0;
    fading = { from: p.getVolume(), timer: setInterval(() => {
      if (++step < steps) { p.setVolume(Math.round(fading.from * (1 - step / steps))); return; }
      p.pauseVideo();
      endFade(p);
      report();
    }, 200) };
  }

  /** Looks for something without leaving the page, so the music goes on in the corner. */
  function search(words) {
    cancelNavigation();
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

  // Where a song goes on once it has started over. A jump before there is sound is forgotten by YouTube or gets stuck.
  let back = null;
  document.addEventListener("timeupdate", () => {
    const p = player();
    if (back === null || !p || !(p.querySelector("video")?.currentTime > 0.5)) return;
    const t = back;
    back = null;
    if (p.getCurrentTime() < t) p.seekTo(t, true);
  }, true);

  // Give short waits time to resolve. If playback really stopped, ask the
  // player for this exact position once. Respect pauses and user seeks.
  let stalled = 0, retried = null, waiting = 0;
  function cancelWait() {
    clearTimeout(stalled);
    stalled = 0;
  }
  function checkWait(v, online) {
    const id = current(), at = v?.currentTime;
    if (!id || !v || v !== player()?.querySelector("video") || v.paused || v.ended || v.seeking || v.readyState >= 3) return;
    if (!online && (stalled || heard?.id !== id || !at || (retried?.id === id && Math.abs(retried.at - at) < 1))) return;
    cancelWait();
    stalled = setTimeout(() => {
      stalled = 0;
      const p = player();
      if (p?.querySelector("video") !== v || current() !== id || p.classList.contains("ad-showing")) return;
      if (v.paused || v.seeking || v.ended || v.readyState >= 3 || Math.abs(v.currentTime - at) > 0.2) return;
      retried = { id, at };
      p.seekTo(p.getCurrentTime(), true);
    }, online ? 800 : 2400);
  }
  document.addEventListener("waiting", (e) => { if (e.target === player()?.querySelector("video")) waiting = performance.now(); checkWait(e.target, false); }, true);
  for (const event of ["playing", "pause", "seeking", "emptied"]) {
    document.addEventListener(event, (e) => { if (e.target === player()?.querySelector("video")) { waiting = 0; cancelWait(); } }, true);
  }
  addEventListener("online", () => checkWait(player()?.querySelector("video"), true));

  // What may happen while the sound goes down without calling off the sleep.
  const calm = ["captions", "lineup", "nudge", "volume", "hush", "loop", "like", "shuffle"];
  let going = null; // only the last choice may still load the page
  function cancelNavigation() {
    clearTimeout(going?.timer);
    going = null;
  }
  // A recently reopened watch page may issue a second play request a
  // moment after a successful pause. Keep the last choice for this element
  // until the listener resumes, switches songs or uses the YouTube page.
  let held = null;
  document.addEventListener("play", (e) => {
    if (!held || held.video !== e.target) return;
    if (!document.hidden || held.id !== current()) { held = null; return; }
    if (!e.target.paused) e.target.pause?.();
  }, true);
  let override=null;
  function chooseNext(p){
    if(!override||current()!==override.id)return false;
    const q=override;override=null;
    if(q.next[0])run.jump(p,q.next[0]);else run.pause(p);
    return true;
  }
  document.addEventListener("ended",e=>{
    const p=player();
    if(!override||!p||e.target!==p.querySelector("video")||e.target.loop||p.classList.contains("ad-showing")||current()!==override.id)return;
    if(override.next.length&&upcoming(p)[0]?.id===override.next[0].id){override=null;return}
    e.stopImmediatePropagation();
    chooseNext(p);
  },true);
  const run = {
    captions(p){
      const cc=p.querySelector(".ytp-subtitles-button");
      if(cc?.getAttribute("aria-pressed")==="false"&&!cc.disabled)cc.click();
    },
    lineup(p,m){override=m.edited&&current()===m.id?m:null;},
    /** Data is not coming. The player asks for it again when it is sent to the second it already waits at. */
    nudge(p) {
      const v = p.querySelector("video");
      if (!v || v.paused || v.ended || v.seeking || v.readyState >= 3 || p.classList.contains("ad-showing")) return;
      cancelWait();
      retried = { id: current(), at: v.currentTime };
      p.seekTo(p.getCurrentTime(), true);
    },
    resume(p) { held = null; p.playVideo(); },
    pause(p) {
      const v = p.querySelector("video");
      held = { video: v, id: current() };
      p.pauseVideo();
      if (v && !v.paused && (v.seeking || v.readyState < 3)) v.pause?.();
    },
    seek(p, m) { back = null; p.seekTo(m.t, true); },
    skip(p, m) { back = null; p.seekTo(Math.max(0, p.getCurrentTime() + m.by), true); },
    volume(p, m) { hushed = false; if (p.isMuted()) p.unMute(); if (fading) fading.from = m.v; else p.setVolume(m.v); keepVolume(m.v, false); },
    hush(p, m) { hushed = m.on; if (m.on) p.mute(); else p.unMute(); keepVolume(m.v, m.on); },
    loop(p, m) { p.querySelector("video").loop = m.on; },
    next(p) {
      cancelNavigation();
      const t = p.getCurrentTime(), mark = marksNow().find((m) => m.t > t);
      if (mark) p.seekTo(mark.t, true); else run.onward(p);
    },
    go(p, m) {
      const watchEndpoint = { videoId: m.id };
      if (m.list) watchEndpoint.playlistId = m.list;
      if (m.t > 0) watchEndpoint.startTimeSeconds = Math.floor(m.t);
      back = null;
      const url = m.url.replace(location.origin, "");
      quiet(() => $("ytd-app").fire("yt-navigate", { endpoint: { commandMetadata: { webCommandMetadata: { url, webPageType: "WEB_PAGE_TYPE_WATCH", rootVe: 3832 } }, watchEndpoint } }));
      cancelNavigation();
      const timer = setTimeout(() => {
        going = null;
        if (videoId() !== m.id || quiet(() => player().getVideoData().video_id) !== m.id) location.assign(m.url);
      }, 4000);
      going = { id: m.id, timer };
    },
    /** The same song from the same second inside the player, for a page the person is looking around on. */
    reload(p, m) {
      // Stopping gives up the broken stream and keeps the list. (Loading the video by its id never gets going here.)
      back = m.t;
      p.stopVideo();
      p.playVideo();
    },
    onward(p) {
      if(chooseNext(p))return;
      cancelNavigation();
      const list = quiet(() => p.getPlaylist(), null), button = $(".ytp-next-button");
      if (!list?.length && button) button.click(); else p.nextVideo();
    },
    jump(p, m) {
      cancelNavigation();
      const i = quiet(() => p.getPlaylist().indexOf(m.id), -1);
      if (i >= 0) p.playVideoAt(i); else location.assign("/watch?v=" + m.id);
    },
    prev(p) {
      cancelNavigation();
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
      cancelNavigation();
      if (location.pathname !== "/watch") return;
      const button = $(".ytp-miniplayer-button");
      if (button) button.click();
      else document.dispatchEvent(new KeyboardEvent("keydown", { key: "i", code: "KeyI", keyCode: 73, bubbles: true })); // YouTube's own shortcut
    },
    search(p, m) { search(m.text); },
  };

  // Keyboard media keys. YouTube offers next and previous only inside a list, and sets its own at each start.
  let stopped = false; // with a key of the keyboard or the headphones
  document.addEventListener("playing", () => { stopped = false; }, true);
  function mediaKeys() {
    quiet(()=>{const data=player().getVideoData();
      if(data.title&&!navigator.mediaSession.metadata?.artwork?.length)
        navigator.mediaSession.metadata=new MediaMetadata({title:data.title,artist:data.author||"",artwork:[{src:"https://i.ytimg.com/vi/"+data.video_id+"/hqdefault.jpg",type:"image/jpeg"}]});
    });
    const key = (name, f) => quiet(() => navigator.mediaSession.setActionHandler(name, () => { const p = player(); if (p) { cancelWait(); endFade(p); f(p); report(); } }));
    key("pause", (p) => { stopped = true; run.pause(p); });
    key("play", (p) => { stopped = false; run.resume(p); });
    for (const [key, name] of [["nexttrack", "next"], ["previoustrack", "prev"]]) {
      quiet(() => navigator.mediaSession.setActionHandler(key, () => { const p = player(); if (p) { held = null; keyed = Date.now(); endFade(p); run[name](p); } }));
    }
  }
  document.addEventListener("playing", () => { mediaKeys(); setTimeout(mediaKeys, 1500); }, true);

  Object.defineProperty(window, "__tunestill", {
    value: Object.freeze({
      run(m) {
        const p = player();
        if (!p && (m.cmd === "volume" || m.cmd === "hush")) keepVolume(m.v, !!m.on);
        if (!p && m.cmd === "search") search(m.text);
        if (p && Object.hasOwn(run, m.cmd)) {
          if (!calm.includes(m.cmd)) {
            if (!["pause", "seek", "skip"].includes(m.cmd)) held = null;
            cancelWait();
            endFade(p);
          }
          run[m.cmd](p, m);
          report();
        }
      },
    }),
  });
})();
