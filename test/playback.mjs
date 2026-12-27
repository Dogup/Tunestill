// Real playback in a muted WebView2 with a test tone and speech. Use an empty test profile.
// node test/playback.mjs <probe exe> <test folder>
import { start, pause, playing } from "./app.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const [, , exe, profile] = process.argv;
const tone = "gXvDA_nTyFw", speech = "jNQXAC9IVRw";
assert.ok(exe && profile && !Object.hasOwn(process.env, "TUNESTILL_SOUND"), "Use a muted probe and a test profile");
const app = start(resolve(exe), resolve(profile));
const ui = (code) => app.ask(code, "readui");
const read = () => app.ask(`(() => {
  const p = document.querySelector("#movie_player"), v = p?.querySelector("video");
  return { id: p?.getVideoData?.().video_id, time: v?.currentTime, paused: v?.paused,
    audio: v?.webkitAudioDecodedByteCount, video: v?.webkitVideoDecodedByteCount, hidden: document.hidden };
})()`.replace(/\s*\n\s*/g, " "));
const test = (ok, name) => { assert.ok(ok, name); console.log("PASS", name); };
async function sample(id, from, limit = 100000) {
  let prev, now;
  for (const t = Date.now(); Date.now() - t < limit; await pause(450)) {
    if (!app.now?.page || app.now.track?.id !== id) continue;
    now = await read();
    if (!playing(app.now) || now?.id !== id || now.paused || !(now.audio > 0) || !(now.time >= from - 1) || !now.hidden) { prev = null; continue; }
    if (prev && now.time > prev.time + 1.8 && now.audio > prev.audio) {
      console.log("MEASURED", id, Date.now() - t, prev, now);
      return now;
    }
    if (!prev || now.time < prev.time) prev = now;
  }
  throw Error("Playback did not advance: " + JSON.stringify([now, app.now?.track?.reason, app.notes.slice(-2)]));
}
try {
  test(await app.until(n => n.mode === "player", 10000), "app ready");
  app.say({ cmd: "link", text: "https://youtu.be/" + tone + "?t=75" });
  const first = await sample(tone, 75);
  test(first.time < 95, "timestamped link starts near 1:15");
  test(await ui('document.getElementById("toggle").title === "Pause"'), "panel follows playback");
  await ui('document.getElementById("toggle").click()');
  await pause(750);
  const p = await read();
  await pause(1200);
  const q = await read();
  test(p?.paused && q?.paused && Math.abs(q.time - p.time) < .1, "actual media pauses");
  app.say({ cmd: "seek", t: 123 }); await pause(1200);
  const seek = await read();
  test(seek?.paused && Math.abs(seek.time - 123) < .6, "paused seek to 2:03");
  app.say({ cmd: "widget" }); await pause(550);
  await ui('document.getElementById("toggle").click()');
  const resumed = await sample(tone, 123);
  test(app.now.mode === "widget" && resumed.time > 123, "audio advances in widget");
  app.say({ cmd: "player" }); await pause(600);
  app.say({ cmd: "song", id: speech, title: "Me at the zoo", author: "jawed" });
  const spoken = await sample(speech, 0);
  test(spoken.time < 15, "a second recording plays");
  await ui('document.getElementById("toggle").click()');
  await pause(650);
  const bookmark = JSON.parse(readFileSync(join(profile, "history.json"), "utf8")).find(s => s.id === tone)?.resume;
  test(bookmark >= 123 && bookmark < 150, "history saved when leaving the recording");
  await ui('document.querySelector(".tools [data-cmd=deck]").click()'); await pause(400);
  const button = '.resume[data-resume="' + tone + '"]';
  const stamp = await ui("document.querySelector(" + JSON.stringify(button) + ")?.textContent");
  test(stamp === "2:" + String(bookmark % 60).padStart(2, "0"), "time button visible: " + stamp);
  await ui("document.querySelector(" + JSON.stringify(button) + ").click()");
  const back = await sample(tone, bookmark);
  test(back.time < bookmark + 15, "history resumes the real stream at its saved time");
  app.say({ cmd: "hide" }); await pause(2200);
  const tray = await read();
  test(tray?.time > back.time + 1 && tray.audio > back.audio, "tray playback");
  app.say({ cmd: "toggle" }); await pause(500);
} catch (error) {
  console.error(error.message, app.now?.track?.reason, await read()); process.exitCode = 1;
} finally {
  test(await app.end(), "clean exit");
}
