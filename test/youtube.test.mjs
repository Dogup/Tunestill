import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import fs from "node:fs";

const code = fs.readFileSync(new URL("../ui/youtube.js", import.meta.url), "utf8");

/** A stand-in for the YouTube page: one player, one video, recorded calls. */
const shelf = (o = {}) => ({ o, setItem(k, v) { o[k] = String(v); }, getItem: (k) => o[k] ?? null });

function page({ url = "https://www.youtube.com/watch?v=iHzGIVI81H4", framed = false, list = null, ad = false, start, tab = shelf(), before = null, data = null, length = 370 } = {}) {
  const calls = [], sent = [], listeners = {}, timers = [];
  const video = { paused: false, ended: false, muted: false, loop: false, currentTime: 42, duration: length, readyState: 4 };
  const loud = { v: 62 }, state = { ad, dead: null, muted: null };
  const note = (name) => (...args) => { calls.push([name, ...args]); };
  const player = {
    classList: { contains: (c) => state.ad && c === "ad-showing" },
    querySelector: () => video,
    getPlayerState: () => 1,
    getVideoData: () => (state.dead ? { title: "", author: "" } : { video_id: "iHzGIVI81H4", title: "Time", author: "Khruangbin", isLive: false }),
    getPlayerResponse: () => ({ playabilityStatus: state.dead ?? { status: "OK" } }),
    stopVideo: note("stop"),
    getCurrentTime: () => video.currentTime,
    getDuration: () => length,
    isMuted: () => state.muted ?? video.muted,
    getVolume: () => loud.v,
    getPlaylist: () => list,
    getPlaylistIndex: () => 1,
    getPlaylistId: () => "PLx",
    pauseVideo: note("pause"), playVideo: note("play"), seekTo: note("seek"), setVolume: (v) => { loud.v = v; calls.push(["volume", v]); }, playVideoAt: note("at"),
    unMute: note("unmute"), mute: note("mute"), nextVideo: note("next"), previousVideo: note("prev"),
  };
  const found = { "#movie_player": player, ".ytp-next-button": { click: note("next-button") } };
  if (data) found["ytd-watch-flexy"] = { data };
  const dialog = { offsetParent: {}, querySelector: () => ({ click: note("confirm") }) };
  if (ad) found[".ytp-skip-ad-button, .ytp-ad-skip-button-modern"] = { click: note("skip-ad") };
  const on = (name, f) => { (listeners[name] ??= []).push(f); };
  let now = 0;
  const keys = {};
  const later = (f, ms) => { const t = { f, at: now + ms }; timers.push(t); return t; };
  let ahead = 0;
  class Clock extends Date { static now() { return Date.now() + ahead; } }
  const u = new URL(url);
  const w = {
    location: { origin: u.origin, href: url, pathname: u.pathname, search: u.search, replace: note("replace"), assign: note("assign") },
    localStorage: shelf(), sessionStorage: tab, __tunestillStart: start,
    ipc: { postMessage: (m) => sent.push(JSON.parse(m)) },
    history: { back: note("back") },
    navigation: { canGoBack: !!before, currentEntry: { index: 1 }, entries: () => [{ url: before }, { url }] },
    document: { dispatchEvent: (e) => calls.push(["key", e.type, e.key]), hidden: false, querySelector: (s) => found[s] ?? null, querySelectorAll: () => [], addEventListener: on },
    addEventListener: on,
    setTimeout: later,
    setInterval: (f, ms) => { const me = {}, again = () => { if (me.stopped) return; f(); later(again, ms); }; later(again, ms); return me; },
    clearInterval: (t) => { t.stopped = true; },
    KeyboardEvent: class { constructor(type, more) { Object.assign(this, more, { type }); } },
    Event: class { constructor(type) { this.type = type; } }, encodeURIComponent,
    clearTimeout: (t) => { const i = timers.indexOf(t); if (i >= 0) timers.splice(i, 1); },
    URLSearchParams, TextEncoder, Date: Clock, performance: { timeOrigin: 7, now: () => now },
    navigator: { mediaSession: { setActionHandler(k, f) { keys[k] = f; } } },
  };
  w.window = w;
  const loudness = () => JSON.parse(JSON.parse(w.localStorage.o["yt-player-volume"]).data);
  w.top = framed ? {} : w;
  vm.runInNewContext(code, w);
  return {
    w, calls, sent, video, state, loudness, tab, keys, found, loud,
    ask: (open) => { found["yt-confirm-dialog-renderer"] = open ? dialog : null; },
    unload: () => { found["#movie_player"] = null; },
    did: (name) => calls.filter((c) => c[0] === name),
    flush: () => { for (const t of timers.splice(0)) t.f(); },
    pass: (ms) => { now += ms; for (const t of timers.filter((t) => t.at <= now)) { timers.splice(timers.indexOf(t), 1); t.f(); } },
    wait: (ms) => { ahead += ms; },
    run: (m) => w.__tunestill.run(m),
    fire: (name, e = {}) => (listeners[name] ?? []).forEach((f) => f(e)),
    go: (path) => { const x = new URL(path, url); w.location.pathname = x.pathname; w.location.search = x.search; },
  };
}
const picked = (p) => p.sent.filter((m) => m.type === "picked").length;

test("stays out of frames and the Google sign-in page", () => {
  assert.equal(page({ framed: true }).w.__tunestill, undefined);
  assert.equal(page({ url: "https://accounts.google.com/signin" }).w.__tunestill, undefined);
});

test("only public metadata for the actual recording enables lookup", () => {
  const a=page();
  for(const [videoId,isPrivate,isUnlisted,allowed] of [
    ["iHzGIVI81H4",undefined,false,false], ["iHzGIVI81H4",false,undefined,false],
    ["aaaaaaaaaaa",false,false,false], ["iHzGIVI81H4",false,false,true]
  ]){
    a.found["#movie_player"].getPlayerResponse=()=>({videoDetails:{videoId,isPrivate},microformat:{playerMicroformatRenderer:{isUnlisted}}});
    a.fire("playing",{type:"playing",target:a.video});
    assert.equal(a.sent.at(-1).public,allowed);
  }
});
test("late error panel recovers the last advancing checkpoint", () => {
  const a=page(),target=a.video;
  let painted;
  a.w.MutationObserver=class{constructor(cb){painted=cb}observe(){}disconnect(){painted=null}};
  a.fire("timeupdate",{target});
  target.currentTime=0;target.paused=true;
  a.fire("emptied",{type:"emptied",target});
  a.found[".ytp-error-content-wrap-reason"]={innerText:"Retry"};
  painted();
  assert.equal(a.sent.at(-1).t,42);
  assert.equal(a.sent.at(-1).error,true);
  assert.equal(painted,null);
});
test("the session hint distinguishes an explicit guest from an unknown state", () => {
  const p=page();
  for(const [value,expected] of [[undefined,null],["false",null],[false,false],[true,true]]){
    p.w.ytcfg={get:key=>key==="LOGGED_IN"?value:null};
    p.fire("playing",{type:"playing",target:p.video});
    assert.equal(p.sent.at(-1).signed_in,expected);
  }
});
test("reports the song and what is next", () => {
  const p = page({ list: ["aaaaaaaaaaa", "iHzGIVI81H4", "bbbbbbbbbbb", "ccccccccccc", "ddddddddddd"] });
  p.fire("playing");
  p.flush();
  const s = p.sent.at(-1);
  assert.deepEqual([s.id, s.title, s.playing, s.t, s.d, s.volume], ["iHzGIVI81H4", "Time", true, 42, 370, 62]);
  assert.deepEqual(s.next.map((n) => n.id), ["bbbbbbbbbbb", "ccccccccccc", "ddddddddddd"]);
  assert.equal(s.next[0].list, "PLx", "so the list can go on when chosen from the deck");
  assert.deepEqual([s.list.index, s.list.count], [2, 5]);
});

test("play and pause name the wanted state, asking twice does not undo it", () => {
  const p = page();
  p.run({ cmd: "pause" }); p.run({ cmd: "pause" }); p.run({ cmd: "resume" });
  assert.deepEqual([p.did("pause").length, p.did("play").length], [2, 1]);
});

// The shapes below were copied from a real page on 22 December 2026.
const lockup = (id, title, author, type = "LOCKUP_CONTENT_TYPE_VIDEO") => ({ lockupViewModel: { contentId: id, contentType: type, metadata: { lockupMetadataViewModel: { title: { content: title }, metadata: { contentMetadataViewModel: { metadataRows: [{ metadataParts: [{ text: { content: author } }] }] } } } } } });
const chapter = (t, title) => ({ chapterRenderer: { title: { simpleText: title }, timeRangeStartMillis: t * 1000 } });
const real = (marks = []) => ({
  currentVideoEndpoint: { watchEndpoint: { videoId: "iHzGIVI81H4" } },
  contents: { twoColumnWatchNextResults: { secondaryResults: { secondaryResults: { results: [{ itemSectionRenderer: { contents: [lockup("UXwJ9RwdyHs", "Hyperfocus", "Work With Paul"), lockup("iHzGIVI81H4", "Time", "Khruangbin"), lockup("RDabcdefghi", "Mix", "YouTube", "LOCKUP_CONTENT_TYPE_PLAYLIST"), lockup("dNuI6ViswoE", "Quiet Session", "Rainy Lofi Desk"), { continuationItemRenderer: {} }] } }] } } } },
  playerOverlays: { playerOverlayRenderer: {
    autoplay: { playerOverlayAutoplayRenderer: { videoId: "wAPCSnAhhC8", videoTitle: { simpleText: "2 A.M Study Session" }, byline: { runs: [{ text: "Lofi Girl" }] } } },
    decoratedPlayerBarRenderer: { decoratedPlayerBarRenderer: { playerBar: { multiMarkersPlayerBarRenderer: { markersMap: [{ key: "DESCRIPTION_CHAPTERS", value: { chapters: marks } }] } } } },
  } },
});
const songs = [chapter(0, "Intro"), chapter(15, "WYS - Snowman"), chapter(205, "Fatb - Cotton Cloud"), chapter(328, "rook1e")];

test("without a list, gives what YouTube plays next and then its suggestions by name", () => {
  const p = page({ data: real() });
  p.fire("playing"); p.flush();
  assert.deepEqual(p.sent.at(-1).next.map((n) => [n.id, n.title, n.author]), [["wAPCSnAhhC8", "2 A.M Study Session", "Lofi Girl"], ["UXwJ9RwdyHs", "Hyperfocus", "Work With Paul"], ["dNuI6ViswoE", "Quiet Session", "Rainy Lofi Desk"]]);
});

test("reports the chapters of a long mix once, next and previous move by chapter", () => {
  const p = page({ data: real(songs), length: 3674 });
  p.fire("playing"); p.pass(100); p.fire("pause"); p.pass(100);
  const told = p.sent.filter((m) => m.type === "marks");
  assert.deepEqual([told.length, told[0].marks.length, told[0].marks[1]], [1, 4, { t: 15, title: "WYS - Snowman" }]);
  p.run({ cmd: "next" });
  p.video.currentTime = 207; p.run({ cmd: "prev" });
  p.video.currentTime = 300; p.run({ cmd: "prev" });
  assert.deepEqual(p.did("seek").map((c) => c[1]), [205, 15, 205]);
  p.video.currentTime = 400; p.run({ cmd: "next" });
  assert.equal(p.did("next-button").length, 1, "after the last chapter comes the next video");
  p.video.currentTime = 20; p.run({ cmd: "onward" });
  assert.equal(p.did("next-button").length, 2, "choosing from the deck leaves the mix");
});

test("next takes the next mark even within the last fraction of a second", () => {
  const p = page({ data: real(songs), length: 3674 });
  p.video.paused = true;
  p.fire("pause"); p.pass(100);
  for (const t of [204.7, 205, 327.75]) {
    p.video.currentTime = t;
    p.run({ cmd: "next" });
  }
  assert.deepEqual(p.did("seek").map((c) => c[1]), [205, 328, 328]);
  assert.equal(p.did("next-button").length, 0);
});

test("the media keys use the complete list sent to the deck, even after track 200", () => {
  const titles = Array.from({ length: 201 }, (_, i) => chapter(20 * i, "Parça " + i));
  const p = page({ data: real(titles), length: 4200 });
  p.fire("playing"); p.pass(100);
  assert.equal(p.sent.find((m) => m.type === "marks").marks.length, 201);
  p.video.currentTime = 3999;
  p.run({ cmd: "next" });
  assert.equal(p.did("seek")[0][1], 4000);
  const huge = page({ data: real(titles.map((_, i) => chapter(20 * i, "界".repeat(120)))), length: 4200 });
  huge.fire("playing"); huge.pass(100);
  assert.ok(!huge.sent.some((m) => m.type === "marks"));
  huge.run({ cmd: "next" });
  assert.equal(huge.did("next-button").length, 1);
});

test("chapters of a short song do not change the buttons", () => {
  const p = page({ data: real(songs) });
  p.fire("playing"); p.flush();
  assert.equal(p.sent.filter((m) => m.type === "marks").length, 0);
  p.run({ cmd: "next" });
  assert.equal(p.did("next-button").length, 1);
});

test("opens a card inside the same list, or its own page when it is not in the list", () => {
  const p = page({ list: ["aaaaaaaaaaa", "iHzGIVI81H4", "bbbbbbbbbbb"] });
  p.run({ cmd: "jump", id: "bbbbbbbbbbb" });
  p.run({ cmd: "jump", id: "zzzzzzzzzzz" });
  assert.deepEqual([p.did("at"), p.did("assign")], [[["at", 2]], [["assign", "/watch?v=zzzzzzzzzzz"]]]);
});

test("fades out at bedtime and restores the volume once stopped", () => {
  const p = page();
  p.run({ cmd: "fade", s: 8 });
  for (let i = 0; i < 20; i++) p.pass(200);
  assert.ok(p.loud.v > 25 && p.loud.v < 37, `volume halfway ${p.loud.v}`);
  assert.equal(p.sent.at(-1).volume, 62, "the faded level is not taken for the person's own");
  assert.equal(p.did("pause").length, 0);
  for (let i = 0; i < 25; i++) p.pass(200);
  assert.deepEqual([p.did("pause").length, p.loud.v, p.loudness().volume], [1, 62, 62]);
});

test("play during the fade brings the volume back at once", () => {
  const p = page();
  p.run({ cmd: "fade", s: 8 });
  for (let i = 0; i < 20; i++) p.pass(200);
  p.run({ cmd: "resume" });
  for (let i = 0; i < 40; i++) p.pass(200);
  assert.deepEqual([p.loud.v, p.did("pause").length], [62, 0]);
});

test("a stream failure still reports the last audible fraction of a second", () => {
  const p = page();
  p.fire("playing"); p.pass(100);
  p.video.currentTime = 48.875;
  p.fire("timeupdate", { target: p.video });
  Object.assign(p.video, { currentTime: 0, readyState: 0, paused: true });
  p.fire("timeupdate", { target: p.video });
  p.found[".ytp-error-content-wrap-reason"] = { innerText: "Something went wrong" };
  p.fire("emptied", { target: p.video });
  assert.equal(p.sent.at(-1).error, true, "no wait for a throttled background timer");
  assert.equal(p.sent.at(-1).t, 48.875);
  p.go("/watch?v=aaaaaaaaaaa");
  p.state.dead = { status: "ERROR", reason: "Unavailable" };
  p.fire("pause"); p.pass(100); p.wait(1500); p.pass(1500); p.pass(100);
  assert.equal(p.sent.at(-1).id, "aaaaaaaaaaa");
  assert.equal(p.sent.at(-1).t ?? 0, 0, "never borrow the old video's position");
});

test("pause reaches the media element even if YouTube is still seeking", () => {
  const p = page();
  p.video.pause = () => { p.video.paused = true; };
  p.video.seeking = true;
  p.run({ cmd: "pause" });
  assert.equal(p.video.paused, true);
  p.video.paused = false;
  p.fire("playing");
  p.keys.pause();
  assert.equal(p.video.paused, true);
});

test("a late autoplay request cannot override a pause after a hidden seek", () => {
  for (const action of ["resume", "key", "next", "visible", "other"]) {
    const p = page();
    p.w.document.hidden = true;
    p.video.pause = () => { p.video.paused = true; };
    p.fire("playing");
    p.run({ cmd: "pause" });
    p.run({ cmd: "seek", t: 50 });
    p.video.paused = false;
    p.fire("play", { target: p.video });
    assert.ok(p.video.paused, "late autoplay must stay silent");
    if (action === "resume") p.run({ cmd: "resume" });
    if (action === "key") p.keys.play();
    if (action === "next") p.run({ cmd: "next" });
    if (action === "visible") p.w.document.hidden = false;
    if (action === "other") p.found["#movie_player"].getVideoData = () => ({ video_id: "aaaaaaaaaaa" });
    p.video.paused = false;
    p.fire("play", { target: p.video });
    assert.equal(p.video.paused, false, action);
  }
});

test("a failed seek or an ad cannot move the last audible position", () => {
  const p = page();
  p.fire("timeupdate", { target: p.video });
  p.video.currentTime = 125; p.video.seeking = true; p.fire("timeupdate", { target: p.video });
  p.video.seeking = false; p.state.ad = true; p.video.currentTime = 3; p.fire("timeupdate", { target: p.video });
  p.state.ad = false;
  Object.assign(p.video, { currentTime: 0, paused: true });
  p.found[".ytp-error-content-wrap-reason"] = { innerText: "Something went wrong" };
  p.fire("pause"); p.pass(100);
  assert.equal(p.sent.at(-1).t, 42);
});

test("seeking and landing are reported immediately even on a hidden player", () => {
  const p = page();
  p.w.document.hidden = true;
  Object.assign(p.video, { currentTime: 210, seeking: true, readyState: 4 });
  p.fire("seeking", { type: "seeking", target: p.video });
  assert.equal(p.sent.at(-1).stuck, true, "a changed clock alone is not playback");
  p.video.seeking = false;
  p.fire("seeked", { type: "seeked", target: p.video });
  assert.equal(p.sent.at(-1).stuck, false);
  p.video.paused = true;
  p.video.seeking = true;
  p.fire("seeking", { type: "seeking", target: p.video });
  assert.equal(p.sent.at(-1).stuck, false, "a paused seek must not trigger recovery");
});

test("reports being stuck on a slow line, and YouTube's own reason on an error", () => {
  const p = page();
  p.video.readyState = 2; p.fire("waiting"); p.flush();
  assert.equal(p.sent.at(-1).stuck, true);
  Object.assign(p.video, { currentTime: 0, paused: true });
  p.found[".ytp-error-content-wrap-reason"] = { innerText: "Video unavailable\nDetails" };
  p.fire("pause"); p.flush();
  assert.deepEqual([p.sent.at(-1).error, p.sent.at(-1).reason, p.sent.at(-1).stuck], [true, "Video unavailable", false]);
});

test("searching while music plays does not reload the page, and still finds results without the search box", () => {
  const p = page(), box = { focus() {}, dispatchEvent() {}, value: "" };
  p.found[".ytp-miniplayer-button"] = { click: () => p.calls.push(["corner"]) };
  p.found["input[name=search_query]"] = box;
  p.found["yt-searchbox button[class*=earchButton], button#search-icon-legacy"] = { click: () => { p.calls.push(["search", box.value]); p.go("/results?search_query=x"); } };
  p.run({ cmd: "search", text: "barış manço" });
  p.pass(500); p.pass(3000);
  assert.deepEqual([p.did("corner").length, p.did("search"), p.did("assign").length], [1, [["search", "barış manço"]], 0]);
  const q = page();
  q.run({ cmd: "search", text: "a&b" }); q.pass(500); q.pass(3000);
  assert.deepEqual(q.did("assign"), [["assign", "/results?search_query=a%26b"]]);
  // A box that cannot be written into (YouTube has a hidden one for pictures) must not swallow the search.
  const r = page();
  r.found["input[name=search_query]"] = { focus() {}, dispatchEvent() {}, set value(v) { throw new Error("InvalidStateError"); } };
  r.run({ cmd: "search", text: "a" }); r.pass(500); r.pass(3000);
  assert.equal(r.did("assign").length, 1);
});

test("the fallback does not undo a quick click on a result", () => {
  const p = page();
  p.run({ cmd: "search", text: "a" }); p.pass(500);
  p.go("/results?search_query=a"); p.fire("yt-navigate-finish");
  p.fire("click", { isTrusted: true, type: "click" }); p.go("/watch?v=bbbbbbbbbbb"); p.fire("yt-navigate-finish");
  p.pass(3000);
  assert.deepEqual([picked(p), p.did("assign").length], [1, 0]);
});

test("reports the keyboard's next key as the person's own choice", () => {
  const p = page({ list: ["iHzGIVI81H4", "bbbbbbbbbbb"] });
  p.fire("playing"); p.flush();
  assert.equal(p.sent.at(-1).hand, false);
  p.keys.nexttrack(); p.fire("playing"); p.flush();
  assert.equal(p.sent.at(-1).hand, true);
});

test("uses the shortcut for the corner player where YouTube has no button for it", () => {
  const p = page();
  p.run({ cmd: "corner" });
  assert.deepEqual(p.did("key"), [["key", "keydown", "i"]]);
});

test("previous: back to the start, or back in the list when at the start", () => {
  const p = page({ list: ["a", "b"] });
  p.run({ cmd: "prev" });
  assert.deepEqual(p.did("seek"), [["seek", 0, true]]);
  p.video.currentTime = 2;
  p.run({ cmd: "prev" });
  assert.equal(p.did("prev").length, 1);
});

test("setting the volume ends mute, an unknown command does nothing", () => {
  const p = page();
  p.video.muted = true;
  p.run({ cmd: "volume", v: 30 });
  assert.deepEqual([p.did("unmute").length, p.did("volume")], [1, [["volume", 30]]]);
  const n = p.calls.length;
  p.run({ cmd: "constructor" });
  p.run({ cmd: "unknown" });
  assert.equal(p.calls.length, n);
});

test("an ad that slips through is muted and wound to its end", () => {
  const p = page({ ad: true });
  p.flush();
  assert.equal(p.video.muted, true);
  assert.equal(p.did("skip-ad").length, 1);
  assert.ok(p.video.currentTime > 369);
});

test("browsing ends when the person opens a video, not when a list moves on", () => {
  const p = page();
  p.go("/watch?v=FyQ_5uLyFMo");
  p.fire("yt-navigate-finish");
  assert.equal(picked(p), 0);
  p.fire("click", { isTrusted: true, type: "click" });
  p.go("/watch?v=5qChxU4BHVE");
  p.fire("yt-navigate-finish");
  assert.equal(picked(p), 1);
});

test("opens Shorts as ordinary videos", () => {
  const p = page();
  p.go("/shorts/5qChxU4BHVE");
  p.fire("yt-navigate-finish");
  assert.deepEqual(p.did("replace"), [["replace", "/watch?v=5qChxU4BHVE"]]);
});

test("keeps a lowered volume after a reload and after a restart", () => {
  const p = page({ start: { volume: 35 } });
  assert.deepEqual(p.loudness(), { volume: 35, muted: false });
  p.run({ cmd: "volume", v: 20 });
  assert.equal(p.loudness().volume, 20);
  const again = page({ start: { volume: 35 }, tab: p.tab });
  assert.equal(again.w.localStorage.o["yt-player-volume"], undefined, "an old starting value must not replace the new one");
});

test("another song opens inside the page, and the page is loaded only when YouTube does not follow", () => {
  const url = "https://www.youtube.com/watch?v=FyQ_5uLyFMo", go = (p) => p.run({ cmd: "go", id: "FyQ_5uLyFMo", list: null, t: 0, url });
  const p = page(), asked = [];
  p.found["ytd-app"] = { fire: (name, m) => asked.push([name, m.endpoint.watchEndpoint.videoId]) };
  go(p);
  assert.deepEqual(asked, [["yt-navigate", "FyQ_5uLyFMo"]]);
  p.pass(3900);
  assert.equal(p.did("assign").length, 0);
  p.pass(200);
  assert.deepEqual(p.did("assign"), [["assign", url]]);

  const good = page();
  good.found["ytd-app"] = { fire: () => { good.go("/watch?v=FyQ_5uLyFMo"); good.found["#movie_player"].getVideoData = () => ({ video_id: "FyQ_5uLyFMo" }); } };
  go(good); good.pass(5000);
  assert.equal(good.did("assign").length, 0);
});

test("a later choice cancels a pending timed navigation, including media keys", () => {
  for (const cmd of ["jump", "onward", "next", "prev", "nexttrack", "previoustrack"]) {
    const p = page({ list: ["aaaaaaaaaaa", "iHzGIVI81H4", "bbbbbbbbbbb", "ccccccccccc"] });
    const requested = [];
    p.found["ytd-app"] = { fire: (_, m) => requested.push(m.endpoint.watchEndpoint) };
    p.run({ cmd: "go", id: "bbbbbbbbbbb", list: "PLx", t: 1234, url: "https://www.youtube.com/watch?v=bbbbbbbbbbb&list=PLx&t=1234s" });
    assert.equal(requested[0].startTimeSeconds, 1234);
    assert.equal(requested[0].playlistId, "PLx");
    p.fire("playing");
    if (cmd.endsWith("track")) p.keys[cmd](); else p.run({ cmd, id: "ccccccccccc" });
    p.go("/watch?v=ccccccccccc");
    p.pass(4100);
    assert.deepEqual(p.did("assign"), [], cmd);
  }
});

test("reports in time even when events pile up", () => {
  const p = page();
  p.flush(); p.sent.length = 0;
  for (let i = 0; i < 10; i++) { p.fire("volumechange"); p.pass(40); }
  assert.ok(p.sent.length >= 3, `${p.sent.length} reports`);
});

test("says so again when YouTube starts a video over and the time begins to move", () => {
  const p = page();
  p.pass(100); p.pass(100);
  p.video.currentTime = 0;
  p.fire("emptied"); p.fire("playing"); p.pass(60);
  assert.equal(p.sent.at(-1).t, 0);
  p.video.currentTime = 0.4;
  p.pass(300); p.pass(60);
  assert.equal(p.sent.at(-1).t, 0.4, "without this the next report is 10 seconds away");
  p.sent.length = 0;
  p.pass(300); p.pass(300);
  assert.equal(p.sent.length, 0, "once is enough");
});

test("the keyboard's next and previous work on a single video too", () => {
  const p = page();
  p.keys.nexttrack = null; // YouTube clears it for a video without a list
  p.fire("playing");
  p.keys.nexttrack();
  assert.equal(p.did("next-button").length, 1);
  p.keys.previoustrack();
  assert.deepEqual(p.did("seek")[0], ["seek", 0, true]);
});

test("answers 'still watching?' only while hidden, leaves windows the person opened", () => {
  const p = page();
  p.video.paused = true;
  p.ask(true); p.flush();
  assert.equal(p.did("confirm").length, 0, "the person is looking at the page");
  p.w.document.hidden = true; p.flush();
  assert.equal(p.did("confirm").length, 0, "a window the person left open");
  p.ask(false); p.flush();
  p.ask(true); p.flush();
  assert.equal(p.did("confirm").length, 1, "a question that came up while hidden");
});

test("the question that stops the music is answered at once, not at the next look", () => {
  const p = page();
  p.w.document.hidden = true; p.pass(1100);
  p.video.paused = true; p.ask(true);
  p.fire("pause"); p.pass(100);
  assert.ok(p.did("confirm").length >= 1);
});

test("previous: without a list, goes back only when a video came before", () => {
  for (const [before, back] of [["https://www.youtube.com/watch?v=5qChxU4BHVE", 1], ["https://www.youtube.com/", 0], ["https://www.youtube.com/results?search_query=x", 0], [null, 0]]) {
    const p = page({ before });
    p.video.currentTime = 1;
    p.run({ cmd: "prev" });
    assert.deepEqual([p.did("back").length, p.did("seek").length], [back, 1 - back], String(before));
  }
});

test("clicking a Short or the song already playing returns to the player too", () => {
  const short = page({ url: "https://www.youtube.com/" });
  short.fire("click", { isTrusted: true, type: "click" });
  short.go("/shorts/5qChxU4BHVE");
  short.fire("yt-navigate-finish");
  assert.equal(picked(short), 1);
  const same = page();
  same.go("/");
  same.fire("yt-navigate-finish");
  same.fire("click", { isTrusted: true, type: "click" });
  same.go("/watch?v=iHzGIVI81H4");
  same.fire("yt-navigate-finish");
  assert.equal(picked(same), 1);
});

test("a volume chosen without a video applies to the next one", () => {
  const p = page({ url: "https://www.youtube.com/" });
  p.unload();
  p.run({ cmd: "volume", v: 15 });
  assert.equal(p.loudness().volume, 15);
});

test("a video that is gone is named as such, though YouTube gives it no id", () => {
  const p = page({ data: real() });
  p.state.dead = { status: "ERROR", reason: "This video is unavailable" };
  p.fire("emptied"); p.pass(100);
  assert.equal(p.sent.filter((m) => m.error).length, 0, "it may still be the song before");
  p.wait(1500); p.pass(1500); p.pass(100);
  const s = p.sent.at(-1);
  assert.deepEqual([s.id, s.error, s.gone, s.reason, s.playing], ["iHzGIVI81H4", true, true, "This video is unavailable", false]);
  assert.equal(s.next[0].id, "wAPCSnAhhC8", "so the music can go on");
});

test("a request to sign in is an error, but no reason to run through all songs", () => {
  const p = page();
  p.w.ytcfg = {get: () => false};
  p.state.dead = { status: "LOGIN_REQUIRED", reason: "Sign in" };
  p.fire("emptied"); p.pass(100); p.wait(1500); p.pass(1500); p.pass(100);
  assert.equal(p.sent.at(-1).signed_in, false);
  assert.deepEqual([p.sent.at(-1).error, p.sent.at(-1).gone], [true, false]);
});

test("touching the volume at bedtime does not call off the sleep", () => {
  const p = page();
  p.run({ cmd: "fade", s: 2 }); p.pass(200);
  p.run({ cmd: "volume", v: 40 }); p.run({ cmd: "loop", on: false });
  for (let i = 0; i < 12; i++) p.pass(200);
  assert.equal(p.did("pause").length, 1);
  assert.deepEqual([p.loud.v, p.loudness().volume], [40, 40], "the new volume is the one that stays");
});

test("sound turned off or on during an ad stays that way after it", () => {
  const p = page({ ad: true }); p.state.muted = false;
  p.pass(1000); assert.equal(p.video.muted, true);
  p.run({ cmd: "hush", on: true, v: 62 }); p.state.ad = false; p.pass(1000);
  assert.equal(p.video.muted, true, "the person wanted silence");
  p.state.ad = true; p.pass(1000); p.run({ cmd: "volume", v: 50 }); p.state.ad = false; p.pass(1000);
  assert.equal(p.video.muted, false);
});

test("the keyboard's pause is told apart from a stop of YouTube's own", () => {
  const p = page();
  p.fire("playing"); p.pass(100); p.video.paused = true; p.fire("pause"); p.pass(100);
  assert.equal(p.sent.at(-1).stop, false);
  p.keys.pause(); p.pass(100);
  assert.deepEqual([p.did("pause").length, p.sent.at(-1).stop], [1, true]);
  p.keys.play(); p.video.paused = false; p.fire("playing"); p.pass(100);
  assert.deepEqual([p.did("play").length, p.sent.at(-1).stop], [1, false]);
});

test("a song that broke off while browsing starts over in the player, not by leaving the page", () => {
  const p = page();
  p.run({ cmd: "reload", t: 95.7 });
  assert.deepEqual(p.calls, [["stop"], ["play"]]);
  p.video.currentTime = 0; p.fire("timeupdate");
  assert.equal(p.did("seek").length, 0, "there is no sound yet");
  p.video.currentTime = 0.6; p.fire("timeupdate"); p.fire("timeupdate");
  assert.deepEqual(p.did("seek"), [["seek", 95.7, true]], "back to where it was, once");
});

test("a real stall asks the player for the same position once, even with several waiting events", () => {
  const p = page();
  p.fire("playing"); p.fire("timeupdate", { target: p.video });
  p.video.readyState = 2;
  p.fire("waiting", { target: p.video });
  p.pass(1400);
  p.fire("waiting", { target: p.video });
  assert.equal(p.did("seek").length, 0);
  p.pass(1200);
  assert.deepEqual(p.did("seek"), [["seek", 42, true]]);
  p.fire("waiting", { target: p.video }); p.pass(5000);
  assert.equal(p.did("seek").length, 1);
  p.video.readyState = 4;
  p.fire("playing"); p.video.currentTime = 52; p.fire("timeupdate", { target: p.video });
  p.video.readyState = 2; p.fire("waiting", { target: p.video }); p.pass(2600);
  assert.deepEqual(p.did("seek").at(-1), ["seek", 52, true]);
});

test("a recovered stream, a user action or an unrelated video cancels stall recovery", () => {
  for (const change of ["recovered", "paused", "seek", "next", "ad", "seeking", "other", "moving", "new"]) {
    const p = page();
    p.fire("playing"); p.fire("timeupdate", { target: p.video });
    p.video.readyState = 2;
    p.fire("waiting", { target: change === "other" ? {} : p.video });
    if (change === "recovered") { p.video.readyState = 4; p.fire("playing"); }
    if (change === "paused") p.video.paused = true;
    if (change === "seek") p.run({ cmd: "seek", t: 81 });
    if (change === "next") p.run({ cmd: "next" });
    if (change === "ad") p.state.ad = true;
    if (change === "seeking") p.video.seeking = true;
    if (change === "moving") p.video.currentTime += 1;
    if (change === "new") p.found["#movie_player"].getVideoData = () => ({ video_id: "bbbbbbbbbbb" });
    p.pass(3000);
    assert.equal(p.did("seek").length, change === "seek" ? 1 : 0, change);
  }
});

test("when the connection is back, a waiting song asks for its data at once", () => {
  const p = page();
  p.fire("online"); p.pass(1000); assert.equal(p.did("seek").length, 0, "nothing is wrong");
  p.video.readyState = 2; p.fire("online"); p.pass(1000);
  assert.deepEqual(p.did("seek"), [["seek", 42, true]]);
});

test("a page that fails before its first sound says so within a second", () => {
  const p = page();
  Object.assign(p.video, { currentTime: 0, paused: true, readyState: 0 });
  p.pass(1000); p.pass(100);
  p.found[".ytp-error-content-wrap-reason"] = { innerText: "Something went wrong" };
  p.sent.length = 0;
  p.pass(1000); p.pass(100);
  assert.equal(p.sent.filter((m) => m.error).length, 1);
  p.pass(1000); p.pass(100);
  assert.equal(p.sent.length, 1, "once is enough");
});

test("a nudge asks again for the same second, and only while the player waits for data", () => {
  const p = page();
  p.run({ cmd: "nudge" });
  p.video.readyState = 2;
  for (const why of ["paused", "seeking"]) { p.video[why] = true; p.run({ cmd: "nudge" }); p.video[why] = false; }
  assert.equal(p.did("seek").length, 0);
  p.run({ cmd: "nudge" });
  assert.deepEqual(p.did("seek"), [["seek", 42, true]]);
});

test("every report says which load of the page it comes from", () => {
  const p = page();
  p.fire("playing"); p.flush();
  assert.equal(p.sent.at(-1).page, 7);
});

test("a late report still tells how long the music has been waiting", () => {
  const p = page();
  p.pass(500);
  p.video.readyState = 2;
  p.fire("waiting", { type: "waiting", target: p.video });
  p.pass(900);
  assert.deepEqual([p.sent.at(-1).stuck, p.sent.at(-1).waited], [true, 900]);
  p.video.readyState = 4;
  p.fire("playing", { type: "playing", target: p.video });
  assert.equal(p.sent.at(-1).waited, 0);
});
