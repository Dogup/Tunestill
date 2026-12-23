// Draws the interface in every state with real stills, in an invisible browser. Usage: node test/shots.mjs <outDir> [name part]
import fs from "node:fs";
import path from "node:path";
import { open, songs, deck, chapters, look, pause } from "./browser.mjs";

const [, , out, only = ""] = process.argv;
fs.mkdirSync(out, { recursive: true });
const past = deck.slice(2);
const openDeck = async (a) => { await a.key("d"); await a.until("[...document.querySelectorAll('.sleeve img')].slice(0, 4).every((i) => i.naturalWidth)"); await pause(500); };
const over = (a) => a.mouse("mouseMoved", 200, 120).then(() => pause(250));
// Windows draws the real glass; here a soft pattern stands in for what lies behind.
const behind = (a) => a.js("document.body.style.background='linear-gradient(120deg,#e9a23b,#2d6cdf 55%,#1b1e20)'").then(() => pause(250));
const shots = {
  "player-open": [{ settings: look("player"), track: songs.time }, over],
  "player-line": [{ settings: look("player", "light", { fade: false }), track: songs.time }],
  "player-seek": [{ settings: look("player"), track: songs.mix, marks: chapters }, (a) => a.mouse("mouseMoved", 210, 345).then(() => pause(250))],
  "player-bare": [{ settings: look("player", "light", { layers: false }), track: songs.time }, over],
  "widget-tools": [{ settings: look("widget"), track: songs.time }, over],
  "player-glass": [{ settings: look("player", "light", { glass: true, opacity: 75 }), track: songs.time }, behind],
  "side-right": [{ settings: look("player", "light", { place: "right" }), track: { ...songs.time, liked: true } }],
  "side-right-hover": [{ settings: look("player", "light", { place: "right" }), track: songs.time }, (a) => a.mouse("mouseMoved", 500, 100).then(() => pause(250))],
  "side-left": [{ settings: look("player", "dark", { place: "left", fade: false }), track: songs.long }],
  "side-left-hover": [{ settings: look("player", "light", { place: "left", pinned: true }), track: songs.long }, (a) => a.mouse("mouseMoved", 150, 100).then(() => pause(250))],
  "side-glass": [{ settings: look("player", "light", { place: "right", glass: true }), track: songs.time }, behind],
  "side-folded": [{ settings: look("player", "light", { place: "right", folded: true }), track: songs.long }],
  "side-folded-hover": [{ settings: look("player", "light", { place: "left", folded: true }), track: songs.long }, (a) => a.mouse("mouseMoved", 400, 60).then(() => pause(300))],
  "side-empty": [{ settings: look("player", "light", { place: "right" }), track: null }],
  "player-folded": [{ settings: look("player", "light", { folded: true }), track: songs.long }],
  "player-folded-hover": [{ settings: look("player", "dark", { folded: true }), track: songs.long }, (a) => a.mouse("mouseMoved", 200, 400).then(() => pause(300))],
  "widget-glass": [{ settings: look("widget", "dark", { glass: true, opacity: 65 }), track: songs.time }, behind],
  ...Object.fromEntries(["Neon (Slowed)", "Neon (Slowed and Reverb Mix)", "Neon Lights Over The Old Harbour In November", "Gjpqy lights over the old harbour in november and the long way home again, complete concert"].flatMap((title, i) => ["player", "widget"].map((mode) => [`title-${mode}-${i}`, [{ settings: look(mode), track: { ...songs.time, title, author: "Melodix", liked: null } }]]))),
  "player-calm": [{ settings: look("player", "light", { sleep: 28 }), track: { ...songs.time, repeat: true } }],
  "player-dark": [{ settings: look("player", "dark"), track: songs.long }],
  "player-mix": [{ settings: look("player"), track: songs.mix, marks: chapters }, (a) => a.mouse("mouseMoved", 210, 345).then(() => pause(250))],
  "player-waiting": [{ settings: look("player", "light", { waking: true }), track: { ...songs.time, playing: false } }],
  "player-black-bars": [{ settings: look("player"), track: songs.boxed }],
  "player-old-shape": [{ settings: look("player"), track: songs.old }],
  "player-empty": [{ settings: look("player"), track: null }],
  "player-error": [{ settings: look("player"), track: { ...songs.time, error: true, playing: false, reason: "Cannot reach YouTube. Are you online?" } }],
  "player-drop": [{ settings: look("player"), track: songs.time }, (a) => a.js("document.documentElement.dataset.drop='on'").then(() => pause(250))],
  "deck-open": [{ settings: look("player"), track: songs.time, past }, openDeck],
  "deck-dark": [{ settings: look("player", "dark"), track: songs.long, past }, openDeck],
  "deck-empty": [{ settings: look("player"), track: null, past: [] }, openDeck],
  "widget-open": [{ settings: look("widget"), track: songs.time }],
  "widget-hover": [{ settings: look("widget", "light", { sleep: "song" }), track: songs.time }, over],
  "widget-volume": [{ settings: look("widget"), track: { ...songs.time, repeat: true } }, async (a) => { await a.mouse("mouseWheel", 5, 5, { deltaX: 0, deltaY: -100 }); await pause(300); }],
  "widget-dark": [{ settings: look("widget", "dark"), track: songs.long }],
  "widget-error": [{ settings: look("widget"), track: { ...songs.time, error: true, playing: false, reason: "Video unavailable" } }],
  "widget-empty": [{ settings: look("widget"), track: null }],
  browse: [{ settings: look("browse"), track: songs.time }],
};
const a = await open();
for (const [name, [message, then]] of Object.entries(shots)) {
  if (!name.includes(only)) continue;
  await a.js("document.body.style.background=''");
  await a.show(message);
  if (then) await then(a);
  await a.shot(path.join(out, `${name}.png`));
}
console.log("console errors:", a.errors.length ? a.errors : "none");
await a.close();
process.exit(0);
