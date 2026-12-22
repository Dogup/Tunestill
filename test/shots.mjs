// Draws the interface in every state with real stills, in an invisible browser. Usage: node test/shots.mjs <outDir> [name part]
import fs from "node:fs";
import path from "node:path";
import { open, songs, deck, chapters, look, pause } from "./browser.mjs";

const [, , out, only = ""] = process.argv;
fs.mkdirSync(out, { recursive: true });
const past = deck.slice(2);
const openDeck = async (a) => { await a.key("d"); await a.until("[...document.querySelectorAll('.sleeve img')].slice(0, 4).every((i) => i.naturalWidth)"); await pause(500); };
const over = (a) => a.mouse("mouseMoved", 200, 120).then(() => pause(250));
const shots = {
  "player-open": [{ settings: look("player"), track: songs.time }, over],
  "player-calm": [{ settings: look("player", "light", { sleep: 28 }), track: { ...songs.time, repeat: true } }],
  "player-dark": [{ settings: look("player", "dark"), track: songs.long }],
  "player-mix": [{ settings: look("player"), track: songs.mix, marks: chapters }, (a) => a.mouse("mouseMoved", 210, 317).then(() => pause(250))],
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
  await a.show(message);
  if (then) await then(a);
  await a.shot(path.join(out, `${name}.png`));
}
console.log("console errors:", a.errors.length ? a.errors : "none");
await a.close();
process.exit(0);
