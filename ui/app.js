import { findBars, findBarsInBox, inOldShape, pickAccent, sleeveColour, stillNames, smallNames, isPlaceholder } from "./frame.js";
import { createDeck } from "./deck.js";
import { clock, tidyTitle, chapterAt } from "./format.js";

const root = document.documentElement;
const $ = (id) => document.getElementById(id);
const send = (m) => window.ipc?.postMessage(JSON.stringify(m));
const sheet = document.querySelector(".sheet"), words = document.querySelector(".words"), front = document.querySelector(".front");
const peeks = [document.querySelector(".peek.near"), document.querySelector(".peek.far")];
const inPlayer = () => root.dataset.mode === "player";

let track = null;     // what is playing, as the app knows it
let heardAt = 0;      // when that arrived, to run the clock in between
let shownId = null;
let leftId = null;    // the song before, to tell "back" from "on"
let settings = {};
let past = [];        // the last songs, newest first
let marks = { id: "", list: [] }; // chapters of a long mix
let dragging = false;

/* ---------- pictures ---------- */
function load(url) {
  return new Promise((done, fail) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => (isPlaceholder(img.naturalWidth, img.naturalHeight) ? fail() : done(img));
    img.onerror = fail;
    img.src = url;
  });
}

/** A picture with its black bars and its pixels. */
async function study(url, w, h, old = false) {
  const img = await load(url);
  const g = new OffscreenCanvas(w, h).getContext("2d", { willReadFrequently: true });
  g.drawImage(img, 0, 0, w, h);
  const all = g.getImageData(0, 0, w, h).data;
  const bars = old ? findBarsInBox(all, w, h) : findBars(all, w, h);
  const x = Math.round(bars.left * w), y = Math.round(bars.top * h), cw = Math.round((1 - bars.left - bars.right) * w), ch = Math.round((1 - bars.top - bars.bottom) * h);
  const pixels = g.getImageData(x, y, cw, ch).data;
  await img.decode().catch(() => {});
  return { url, bars, pixels };
}

/** The first of these pictures that exists. */
async function look(id, names, w, h) {
  for (const name of names) {
    try { return await study(`https://i.ytimg.com/vi/${id}/${name}.jpg`, w, h, inOldShape(name)); } catch { /* try the next name */ }
  }
  return null;
}

/** Keeps the last few answers; a song that has no picture yet is asked for again next time. */
function remember(size, get) {
  const known = new Map();
  return async (id) => {
    if (known.has(id)) return known.get(id);
    const pending = get(id);
    known.set(id, pending);
    const found = await pending;
    if (!found && known.get(id) === pending) known.delete(id);
    if (known.size > size) known.delete(known.keys().next().value);
    return found;
  };
}
const still = remember(8, (id) => look(id, stillNames, 320, 180));
const small = remember(40, async (id) => {
  const s = await look(id, smallNames, 160, 90);
  return s && { url: s.url, bars: s.bars, colour: `rgb(${sleeveColour(s.pixels).join(" ")})` };
});

function put(img, s) {
  if (!s) { img.removeAttribute("src"); return; }
  const pc = (v) => `${(v * 100).toFixed(2)}%`;
  img.style.objectViewBox = `inset(${pc(s.bars.top)} ${pc(s.bars.right)} ${pc(s.bars.bottom)} ${pc(s.bars.left)})`;
  img.src = s.url;
}

function paintAccent(s) {
  if (!s) { root.style.removeProperty("--accent"); return; }
  const ground = getComputedStyle(root).getPropertyValue("--sheet").trim();
  const rgb = [1, 3, 5].map((i) => parseInt(ground.slice(i, i + 2), 16));
  root.style.setProperty("--accent", `rgb(${pickAccent(s.pixels, rgb).join(" ")})`);
}

/** Restarts a movement, even when the last one is still going. */
function move(el, ...names) {
  el.classList.remove("next", "back", "first", "enter", "step", "fresh");
  void el.offsetWidth;
  el.classList.add(...names);
}

let onScreen = null;
async function showSong(id) {
  // The next card comes up from the deck; the one before is laid back on top.
  const way = !shownId ? "first" : id === leftId ? "back" : "next";
  leftId = shownId;
  shownId = id;
  const s = await still(id);
  if (shownId !== id) return;
  put($("ghost"), onScreen);
  put($("still"), s);
  put($("disc"), s);
  onScreen = s;
  paintAccent(s);
  move(front, way);
}

const stacked = ["", ""];
function showStack(ids) {
  const before = [...stacked];
  peeks.forEach(async (p, i) => {
    const id = ids[i] ?? "";
    if (stacked[i] === id) return;
    stacked[i] = id;
    const s = id ? await (i ? small : still)(id) : null; // the near one is the next picture, so it is fetched whole
    if (stacked[i] !== id) return;
    p.classList.toggle("has", !!s);
    put(p.firstElementChild, s);
    move(p, i === 0 && id === before[1] ? "step" : "fresh");
  });
}

/* ---------- time line ---------- */
// The line enters over the rounded corner of the sheet; the song itself runs along the straight part.
const radius = () => (root.dataset.mode === "widget" ? 15 : 18);

function drawLine() {
  const w = sheet.clientWidth, r = radius(), e = 1.5;
  for (const id of ["line-path", "line-run"]) $(id).setAttribute("d", `M${e} ${r}A${r - e} ${r - e} 0 0 1 ${r} ${e}H${w - r}`);
  $("line").style.setProperty("--way", -(w - r));
  $("line-rail").setAttribute("d", `M${e} ${r}A${r - e} ${r - e} 0 0 1 ${r} ${e}H${w - r}A${r - e} ${r - e} 0 0 1 ${w - e} ${r}`);
}

/** Small cuts in the line where the songs of a mix begin. */
function drawMarks() {
  const r = radius(), straight = sheet.clientWidth - 2 * r, d = track?.d || 0;
  $("line").classList.toggle("cut", !!d && chapters().length > 1);
  $("line-marks").setAttribute("d", d ? chapters().slice(1).map((m) => `M${(r + (straight * m.t) / d).toFixed(1)} 0V3`).join("") : "");
}

const chapters = () => (track && !track.live && !track.error && !track.ad && marks.id === track.id ? marks.list : []);
let trackClock = false; // the rail and the picture always span the whole recording


function seconds() {
  if (!track) return 0;
  const run = track.playing && !track.ad && !track.stuck ? (performance.now() - heardAt) / 1000 * (track.speed || 1) : 0;
  return Math.min(track.d || Infinity, track.t + run);
}

function drawTime(at = seconds()) {
  const d = track?.d || 0, part = d ? Math.min(1, at / d) : 0;
  const path = $("line-path");
  const w = sheet.clientWidth, r = radius(), corner = (Math.PI / 2) * (r - 1.5), straight = w - 2 * r;
  path.style.strokeDasharray = `${corner + straight * part} ${2 * w}`;
  path.style.visibility = part ? "visible" : "hidden"; // a round end would leave a speck at the start
  $("line-dot").setAttribute("cx", r + straight * part);
  $("line-dot").setAttribute("cy", 1.5);
  // Beside the panel, 18 px of the picture lie behind its round corners.
  const all = $("picture").clientWidth, under = root.dataset.place === "up" ? 0 : 18, from = root.dataset.place === "right" ? under : 0;
  $("faded").style.setProperty("--part", `${Math.round((from + (all - under) * part) * 2) / 2}px`); // the same half pixel is not drawn again
  const list = chapters(), i = chapterAt(list, at), start = list[i]?.t;
  const end = list[i + 1]?.t ?? d;
  const canSwitch = i >= 0 && end > start, local = trackClock && canSwitch;
  $("now").textContent = track?.live ? "Live" : clock(local ? at - start : at);
  $("total").textContent = track?.live || !d ? "" : ` / ${clock(local ? end - start : d)}`;
  const digits = $("now").textContent.length + $("total").textContent.length + $("tracks").lastElementChild.textContent.length;
  $("clock").parentNode.classList.toggle("compact", list.length > 0 && digits >= 21);
  $("clock").disabled = !canSwitch;
  $("clock").title = !canSwitch ? "" : local ? "Track time · Show full mix time" : "Mix time · Show track time";
  $("clock").setAttribute("aria-pressed", String(local));
  $("clock").setAttribute("aria-label", [canSwitch ? (local ? "Track time" : "Mix time") : "", $("now").textContent, $("total").textContent].join(" ").trim());
  root.style.setProperty("--orbit-angle", (part*360)+"deg");
  $("seek").disabled = !d || !!(track?.live || track?.ad || track?.error);
  if (!dragging) $("seek").value = Math.round(part * 1000);
  $("seek").setAttribute("aria-valuetext", track?.live ? "Live" : `${clock(at)} of ${clock(d)}`);
}

let ticking = 0;
function tick() {
  clearTimeout(ticking);
  if (!track?.playing || document.hidden || root.dataset.mode === "browse") return;
  if (!dragging) drawTime();
  if (chapterAt(chapters(), seconds()) !== chapter) { studio.update(track,settings); showWords(); fit(); deck.current(chapter); move(words, "enter"); }
  ticking = setTimeout(tick, 1000);
}
document.addEventListener("visibilitychange", tick);

/* ---------- what the app tells us ---------- */
const icon = (el, name) => el.querySelector("use").setAttribute("href", `#i-${name}`);

/** Name and artist. In a mix the chapter is the song, and the mix is where it comes from. */
let chapter = -1;
function names() {
  const video = tidyTitle(track.title || "", track.author || "");
  const list = chapters();
  chapter = chapterAt(list, seconds());
  if (chapter < 0) return video;
  const song = tidyTitle(list[chapter].title, "");
  return { title: song.title, author: song.author, remark: video.title };
}

function showWords() {
  const w = names(), list = chapters(), wide = root.dataset.mode !== "widget";
  const what = w.title || (settings.waking || track.stuck ? "Opening" : "Untitled video");
  $("title").textContent = what;
  $("title").title = list[chapter]?.title || track.title;
  const waiting = settings.waking || (track.stuck && track.t < 1) ? "Starting" : "Waiting for the internet";
  $("author").textContent = track.error ? track.reason || "YouTube could not play this"
    : track.ad ? "Skipping an ad" : root.dataset.state === "wait" ? waiting
    : [w.author, wide && w.remark].filter(Boolean).join(" · ");
  $("author").title = $("author").textContent;
  $("bar-title").textContent = `Playing: ${what}`;
  const [number, name] = list.length ? [`${chapter + 1} / ${list.length}`, "chapters"] : track.list?.count ? [`${track.list.index} / ${track.list.count}`, track.list.title] : ["", ""];
  $("place").firstElementChild.textContent = number;
  $("place").lastElementChild.textContent = name;
  $("tracks").hidden = !list.length;
  $("tracks").lastElementChild.textContent = chapter < 0 ? list.length : `${chapter + 1}/${list.length}`;
  $("tracks").setAttribute("aria-label", chapter < 0 ? "Show tracks" : `Show tracks, ${chapter + 1} of ${list.length}`);
  const after = list[chapter + 1]?.title ?? track.next?.[0]?.title;
  peeks[0].title = track.next?.[0]?.title ? "Play video: " + track.next[0].title : "Next video";
  peeks[1].title = "Open the deck";
  document.querySelector(".side[data-cmd=next]").title = after ? `Next: ${tidyTitle(after, "").title}` : "Next";
}

/** The name is as large as its length allows: one line while that stays easy to read, then two smaller ones. */
function fit() {
  const h = $("title"), [large, small, two, least] = root.dataset.mode === "widget" ? [15, 13, 12.5, 11.5] : [22, 16, 15, 13];
  const set = (size) => { h.style.fontSize = `${size}px`; };
  h.classList.remove("long");
  let size = large;
  set(size);
  if (h.scrollWidth > h.clientWidth) size = Math.floor((large * h.clientWidth / h.scrollWidth) * 2) / 2;
  for (set(size); size >= small && h.scrollWidth > h.clientWidth; set(size)) size -= 0.5;
  if (size >= small) return;
  h.classList.add("long");
  for (set(size = two); size > least && h.scrollHeight > h.clientHeight; set(size)) size -= 0.5;
}
new ResizeObserver(() => { if (track?.id) fit(); }).observe(words);

function render() {
  const has = !!track?.id;
  root.dataset.state = !has ? "empty" : track.error ? "error" : settings.waking || (track.stuck && track.playing) ? "wait" : "ready";
  alignTools(has);
  if (!has) {
    if (root.dataset.deck) dealCards();
    $("title").textContent = "Tunestill";
    $("author").textContent = root.dataset.mode === "widget" ? "Choose on YouTube" : "Paste a YouTube link or drop one here";
    $("bar-title").textContent = "Click a video to play it in Tunestill";
    return;
  }
  showWords();
  const active = track.playing || settings.waking;
  icon($("toggle"), track.error ? "again" : active ? "pause" : "play");
  $("toggle").title = track.error ? "Try again" : active ? "Pause" : "Play";
  const like = $("like");
  like.hidden = track.liked === null || track.liked === undefined;
  like.classList.toggle("on", track.liked === true);
  like.title = track.liked ? "Remove like" : "Like";
  $("on-repeat").hidden = !track.repeat;
  $("on-repeat").title = chapters().length ? "This mix repeats" : "This song repeats";
  $("on-sleep").hidden = settings.sleep === null || settings.sleep === undefined;
  const endOf = chapters().length ? "this mix" : "this song";
  $("on-sleep").lastElementChild.textContent = settings.sleep === "song" ? "after " + endOf : `${settings.sleep} min`;
  $("on-sleep").title = settings.sleep === "song" ? "Music stops after " + endOf : `Music stops in ${settings.sleep} ${settings.sleep === 1 ? "minute" : "minutes"}`;
  const silent = track.muted || track.volume === 0;
  icon($("mute"), silent ? "muted" : "sound");
  $("mute").title = silent ? "Unmute" : "Mute";
  if (!$("volume").matches(":active")) showVolume(track.muted ? 0 : track.volume);
  showStack((track.next ?? []).map((n) => n.id));
  fit();
  if (track.id !== shownId) { move(words, "enter"); showSong(track.id); }
  drawMarks();
  drawTime();
  tick();
  if (root.dataset.deck) dealCards();
}

function showVolume(v) {
  $("volume").value = v;
  $("volume").style.setProperty("--fill", `${v}%`);
}

let levelTimer = 0;
/** The widget has no slider, so it shows the level while it changes. */
function showLevel() {
  if (root.dataset.mode !== "widget" || !track) return;
  const v = track.muted ? 0 : track.volume, el = $("level");
  icon(el, v ? "sound" : "muted");
  el.style.setProperty("--fill", `${v}%`);
  el.lastElementChild.textContent = v;
  el.classList.add("show");
  clearTimeout(levelTimer);
  levelTimer = setTimeout(() => el.classList.remove("show"), 1100);
}

/* ---------- the deck ---------- */
import {createLineup} from "./lineup.js";
import {createStudio} from "./studio.js";
const lineup=createLineup(send,items=>{if(track){track.next=items;render()}});
const deck = createDeck(small, put, lineup.decorate);
const studio=createStudio({send,seconds,volume:setVolume,seek:seekTo,chapters,notify:showNote,closeDeck:()=>openDeck(false)});
window.studio=studio;
function dealCards() { deck.show(track, chapters(), chapter, past); }

let keyboard = false;
document.addEventListener("pointerdown", () => { keyboard = false; });
let wantsDeck = false;
function openDeck(open) {
  // It needs the room above the panel. Where the picture is folded away or lies beside, that has to be made first.
  const aside = root.dataset.place !== "up";
  if (open && (!inPlayer() || settings.folded || aside)) { wantsDeck = true; send(!inPlayer() ? { cmd: "player" } : aside ? { cmd: "deck", open } : { cmd: "fold" }); return; }
  wantsDeck = false;
  if (open === !!root.dataset.deck) return;
  $("tracks").setAttribute("aria-expanded", String(open));
  if (open) {
    root.dataset.deck = "open";
    $("deck").inert = false;
    dealCards();
    $("words").focus({ preventScroll: true });
  } else {
    delete root.dataset.deck;
    document.activeElement?.blur();
    if (settings.beside) send({ cmd: "deck", open });
    $("deck").inert = true;
    deck.close();
    if (inPlayer() && keyboard) (track?.id ? $("toggle") : document.querySelector(".choose")).focus({ preventScroll: true });
  }
}

let noteTimer = 0;
function showNote(text) {
  const note=$("note");
  clearTimeout(noteTimer);
  note.textContent=text;
  note.classList.toggle("show",!!text);
  if(text)noteTimer=setTimeout(()=>note.classList.remove("show"),3500);
}
const card = $("card");
window.tunestill = {
  /** The window is about to change its size: the old view leaves before that. */
  swap() { card.classList.add("swap"); setTimeout(() => card.classList.remove("swap"), 400); },
  apply(m) {
    if (m.past) past = m.past;
    if (m.marks) marks = m.marks;
    if (m.settings) {
      const before = root.dataset.mode + root.dataset.theme + root.dataset.place;
      settings = m.settings;
      root.dataset.mode = settings.mode;
      root.dataset.theme = settings.theme;
      root.dataset.place = settings.place ?? "up";
      if (before !== settings.mode + settings.theme + root.dataset.place) {
        if (!inPlayer()) openDeck(false);
        drawLine();
        if (onScreen) paintAccent(onScreen);
        setTimeout(() => card.classList.remove("swap"), 60);
        if (wantsDeck && inPlayer()) setTimeout(() => openDeck(true), 120);
      }
      showLooks();
    }
    if (m.note && !studio.notify(m.note)) showNote(m.note);
    if (m.track) {
      if (track?.id !== m.track.id) { dragging = false; trackClock = false; }
      const turned = track?.id === m.track.id && track.muted !== m.track.muted;
      track = m.track;
      lineup.hear(track);
      heardAt = performance.now();
      if (turned) showLevel();
    }
    render();
    studio.update(track,settings);
  },
};

/* ---------- what the person does ---------- */
let foldedAt = -Infinity;
// A drag can begin and end on the same row while the list scrolls. Chromium
// still sends a click in that case. Never replace the song under the pointer.
let pressedRow = null;
document.addEventListener("pointerdown", (e) => {
  pressedRow = e.button === 0 && e.target.closest("#cards button") ? { x: e.clientX, y: e.clientY } : null;
});
document.addEventListener("pointercancel", () => { pressedRow = null; });
document.addEventListener("click", (e) => {
  const down = pressedRow;
  pressedRow = null;
  if (down && e.detail && e.target.closest("#cards") && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 7) return;
  const b = e.target.closest("[data-cmd], .sleeve, [data-chapter], [data-resume]");
  if (!b) return;
  if (b.dataset.chapter !== undefined) {
    const mark = chapters()[b.dataset.chapter];
    if (mark) { seekTo(mark.t); openDeck(false); }
    return;
  }
  if (b.dataset.resume) { send({ cmd: "resume", id: b.dataset.resume }); openDeck(false); return; }
  if (b.song) {
    const { id, title, author, list } = b.song;
    send({ cmd: "song", id, title, author, list });
    openDeck(false);
    return;
  }
  const ours = { deck: () => openDeck(!root.dataset.deck), card: () => track?.next?.[0] && send({ cmd: "song", ...track.next[0] }) }[b.dataset.cmd];
  if (b.dataset.cmd === "fold") foldedAt = performance.now();
  if (ours) ours(); else send({ cmd: b.dataset.cmd });
  if (e.detail && b.dataset.cmd !== "deck") b.blur();
});
$("find").addEventListener("submit", (e) => {
  e.preventDefault();
  const text = $("words").value.trim();
  if (text) { send({ cmd: "find", text }); openDeck(false); }
});

/* a link from anywhere */
const isLink = (t) => /(?:youtu\.be|youtube\.com)\//i.test(t);
document.addEventListener("paste", (e) => {
  const text = e.clipboardData?.getData("text") ?? "", typing = e.target.closest?.("input[type=text]");
  if (!text.trim() || (typing && !isLink(text))) return; // words belong in the field
  e.preventDefault();
  send({ cmd: "link", text });
  openDeck(false);
});
const held = (on) => { if (on) root.dataset.drop = "on"; else delete root.dataset.drop; };
for (const name of ["dragenter", "dragover"]) document.addEventListener(name, (e) => { e.preventDefault(); e.dataTransfer.dropEffect = e.dataTransfer.effectAllowed.includes("ink") && !/copy/i.test(e.dataTransfer.effectAllowed) ? "link" : "copy"; held(true); });
document.addEventListener("dragleave", (e) => { if (!e.relatedTarget) held(false); });
document.addEventListener("drop", (e) => {
  e.preventDefault();
  held(false);
  const text = e.dataTransfer.getData("text/uri-list") || e.dataTransfer.getData("text/plain");
  if (text) { send({ cmd: "link", text }); openDeck(false); }
});
document.addEventListener("dragstart", (e) => e.preventDefault()); // nothing of ours can be dragged out

document.addEventListener("contextmenu", (e) => { e.preventDefault(); send({ cmd: "menu" }); });
// Moving starts only after a few pixels, so a double click is never taken for one.
let grip = null;
document.addEventListener("pointerdown", (e) => { grip = e.button === 0 && !e.target.closest("button, input, .deck") ? { x: e.screenX, y: e.screenY } : null; });
document.addEventListener("pointermove", (e) => {
  if (!grip || !(e.buttons & 1) || Math.hypot(e.screenX - grip.x, e.screenY - grip.y) < 4) return;
  grip = null;
  send({ cmd: "drag" });
});
document.addEventListener("dblclick", (e) => {
  if (performance.now() - foldedAt < 700) return; // the second click fell on what had just moved there
  if (!e.target.closest("button, input, .deck")) send({ cmd: root.dataset.mode === "widget" ? "player" : "widget" });
});

const seek = $("seek");
$("tracks").addEventListener("click", () => root.dataset.deck ? deck.locate() : openDeck(true));
$("clock").addEventListener("click", () => { trackClock = !trackClock; drawTime(); });

function seekTo(t) {
  if (!track) return;
  track.t = t;
  heardAt = performance.now();
  showWords();
  fit();
  drawTime(t);
  deck.current(chapter);
  studio.seek();
  send({ cmd: "seek", t });
}
const wanted = () => (seek.value / 1000) * (track?.d || 0);
seek.addEventListener("input", () => { dragging = true; drawTime(wanted()); });
seek.addEventListener("change", () => {
  const t = wanted();
  dragging = false;
  seekTo(t);
});
seek.addEventListener("pointermove", (e) => {
  const w = seek.clientWidth, x = Math.max(0, Math.min(w, e.offsetX));
  const tip = $("seek-tip"), t = (x / w) * (track?.d || 0), song = chapters()[chapterAt(chapters(), t)]?.title;
  tip.textContent = song ? `${clock(t)}  ${tidyTitle(song, "").title}` : clock(t);
  const half = tip.offsetWidth / 2, all = sheet.clientWidth;
  tip.style.left = `${Math.max(8, Math.min(all - 8 - 2 * half, radius() + x - half))}px`;
});

/** The two looks of the picture, and whether it is there at all. */
// In the low, horizontal layout use the same title row as the pocket.
// Move the controls themselves so shortcuts and accessible labels stay shared.
const tools = front.querySelector(".tools"), looks = front.querySelector(".looks");
const titleActions = [$("design"), tools.querySelector('[data-cmd="menu"]'), tools.querySelector('[data-cmd="hide"]')];
function alignTools(has) {
  const compact = has && inPlayer() && !settings.folded && settings.place && settings.place !== "up";
  if (!!compact === looks.contains($("design"))) return;
  if (compact) looks.append(...titleActions);
  else {
    tools.prepend(titleActions[0]);
    tools.insertBefore(titleActions[1], $("fold"));
    tools.append(titleActions[2]);
  }
  for (const b of titleActions) b.classList.toggle("quiet", !!compact);
}
function showLooks() {
  const { fade = true, glass = false, folded = false, layers = true, pinned = false, opacity = 65 } = settings;
  const away = folded && inPlayer();
  if (away && root.dataset.deck) openDeck(false);
  if (!away && root.dataset.folded && wantsDeck) setTimeout(() => openDeck(true), 300);
  root.toggleAttribute("data-fade", fade);
  root.toggleAttribute("data-glass", glass);
  root.toggleAttribute("data-bare", !layers);
  icon($("layers"), layers ? "layers" : "bare");
  $("layers").title = layers ? "Hide the next songs behind the picture" : "Show the next songs behind the picture";
  icon($("turn"), root.dataset.place);
  $("turn").title = { up: "Picture to the right of the panel", right: "Picture to the left of the panel", left: "Picture above the panel" }[root.dataset.place];
  icon($("pin"), pinned ? "pinned" : "pin");
  $("pin").setAttribute("aria-pressed", pinned);
  $("pin").title = `Always on top: ${pinned ? "on" : "off"}`;
  if (away) root.dataset.folded = "yes"; else delete root.dataset.folded;
  root.style.setProperty("--clear", opacity / 100);
  for (const [id, on, name] of [["fade", fade, "Progress in black and white"], ["glass", glass, "Frosted glass"]]) {
    $(id).setAttribute("aria-pressed", on);
    $(id).title = `${name}: ${on ? "on" : "off"}`;
  }
  icon($("fold"), away ? "unfold" : "fold");
  $("fold").title = away ? "Show the picture" : "Hide the picture";
}

let volumeTimer = 0;
function setVolume(v) {
  v = Math.max(0, Math.min(100, Math.round(v)));
  showVolume(v);
  if (track) { track.volume = v; track.muted = false; icon($("mute"), v ? "sound" : "muted"); }
  showLevel();
  clearTimeout(volumeTimer);
  volumeTimer = setTimeout(() => send({ cmd: "volume", v }), 30);
}
$("volume").addEventListener("input", (e) => setVolume(+e.target.value));
// One notch of a wheel is 120 here; a touchpad sends many small ones that add up to the same.
let turned = 0;
document.addEventListener("wheel", (e) => {
  if (root.dataset.mode === "browse" || root.dataset.deck || !track) return;
  turned += e.wheelDeltaY / 24;
  const by = Math.trunc(turned);
  turned -= by;
  if (by) setVolume((track.muted ? 0 : track.volume) + by);
}, { passive: true });

document.addEventListener("keydown", (e) => {
  if (e.ctrlKey && !e.altKey && !e.metaKey && e.key.toLowerCase() === "f" && root.dataset.mode !== "browse") {
    e.preventDefault();
    keyboard = true;
    if (root.dataset.deck) $("words").select(); else openDeck(true);
    return;
  }
  if (e.ctrlKey || e.altKey || e.metaKey) return;
  const inButton = e.target.closest?.("button"), inRange = e.target.closest?.("input[type=range]"), typing = e.target.closest?.("input[type=text]");
  const inDeck = {
    Escape: () => openDeck(false), ArrowDown: () => deck.walk(1), ArrowUp: () => deck.walk(-1),
  };
  if (e.isComposing) return;
  keyboard = true;
  if (root.dataset.deck && (e.key === "Escape" || !inRange) && inDeck[e.key]) { inDeck[e.key](); e.preventDefault(); return; }
  if (typing) return;
  if (inButton && e.key === " " && inButton.matches(":focus-visible")) return;
  const keys = {
    " ": () => send({ cmd: "toggle" }),
    ArrowLeft: () => send({ cmd: "skip", by: -10 }),
    ArrowRight: () => send({ cmd: "skip", by: 10 }),
    ArrowUp: () => setVolume(+$("volume").value + 5),
    ArrowDown: () => setVolume(+$("volume").value - 5),
    n: () => send({ cmd: "next" }), p: () => send({ cmd: "prev" }), m: () => send({ cmd: "mute" }),
    r: () => send({ cmd: "repeat" }), l: () => send({ cmd: "like" }), d: () => root.dataset.mode !== "browse" && openDeck(!root.dataset.deck),
    Escape: () => root.dataset.mode === "browse" && send({ cmd: "player" }),
  };
  const f = keys[e.key.length === 1 ? e.key.toLowerCase() : e.key];
  if (!f || (inRange?.id === "volume" && e.key.startsWith("Arrow"))) return;
  if (f() !== false) e.preventDefault();
});

$("card").addEventListener("transitionend", (e) => { if (e.target === e.currentTarget) drawTime(); }); // folding changes the width beside the panel
addEventListener("resize", () => { fit(); drawLine(); drawMarks(); drawTime(); });
drawLine();
drawTime();
send({ cmd: "ready" });
