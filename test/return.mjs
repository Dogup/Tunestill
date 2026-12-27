// Usage: node test/return.mjs <probe exe>. Only a new, isolated folder is used.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { start, pause } from "./app.mjs";

const exe = resolve(process.argv[2]), data = mkdtempSync(join(tmpdir(), "Tunestill dönüş "));
const id = "lTRiuFIWV54", other = "FyQ_5uLyFMo";
const last = { id, title: "Kıyıda", author: "Meltem", t: 905, d: 3600, list: "PLx" };
const read = (f) => JSON.parse(readFileSync(join(data, f), "utf8"));
const write = (f, x) => writeFileSync(join(data, f), JSON.stringify(x));
const profile = { TUNESTILL_ARGS: '--host-resolver-rules="MAP * ~NOTFOUND" --disable-background-networking' };
let a;
const ui = (code) => a.ask(code, "readui");
async function launch() {
  a = start(exe, data, profile);
  assert.ok(await a.until((n) => n.mode === "player", 10000), "player ready");
  // A mode notification can precede the page's ready message.
  for (let i = 0; i < 35; i++) {
    if (await ui("!!window.tunestill && document.documentElement.dataset.place !== undefined")) return;
    await pause(100);
  }
  assert.fail("WebView2 UI did not load");
}
async function quit() {
  assert.ok(await a.end(), "quit");
  a = null;
}
try {
  await launch();
  assert.equal(await ui("document.documentElement.dataset.state"), "empty");
  await quit();
  write("settings.json", { ...read("settings.json"), last });
  write("history.json", [last, { id: other, title: "Dönence" }]);
  await launch();
  a.say({ cmd: "seek", t: 1234.5 });
  assert.ok(await a.until((n) => n.track?.t === 1234.5, 2000));
  await quit();
  assert.equal(read("history.json")[0].resume, 1234);
  assert.equal(read("settings.json").last.t, 1234.5);
  console.log("PASS  old files, seek while paused, save on quit");

  // A failed change of song can leave settings older than the last history checkpoint.
  write("settings.json", { ...read("settings.json"), last });
  await launch();
  await quit();
  assert.equal(read("history.json")[0].resume, 1234, "an idle restart cannot overwrite a later bookmark");
  write("settings.json", { ...read("settings.json"), last: { id: other, list: "PLx", title: "Dönence", t: 8, d: 320 } });
  await launch();
  await ui("document.querySelector('.tools [data-cmd=deck]').click()");
  assert.equal(await ui("document.querySelector('.resume')?.textContent.trim()"), "20:34");
  await ui("document.querySelector('.resume').click()");
  assert.ok(await a.until((n) => n.track?.id === id && n.track.t === 1234 && n.waking, 3000), "resume at 20:34");
  assert.ok(await a.until((n) => n.track?.error, 12000), "no connection");
  a.say("state " + JSON.stringify({ type: "state", id, t: 0, error: true }));
  assert.ok(await a.until((n) => n.waking && n.track?.t === 1234 && n.track.list?.id === "PLx", 2500), "retry keeps the requested position and list");
  a.say("state " + JSON.stringify({ type: "state", id, t: 0.4, d: 3600, playing: true }));
  assert.ok(await a.until((n) => n.waking && n.track?.stuck && n.track.t === 1234, 2000), "keep the page awake during the recovery seek");
  a.say("state " + JSON.stringify({ type: "state", id, t: 1234.2, d: 3600, playing: true }));
  assert.ok(await a.until((n) => !n.waking && !n.on && n.track?.playing && Math.abs(n.track.t - 1234.2) < .5, 2000), "hide only when playback reaches the bookmark");
  a.say("state " + JSON.stringify({ type: "state", id, t: 1234.2, d: 3600, playing: false }));
  assert.ok(await a.until((n) => !n.track?.playing && !n.on, 2000), "paused page stays hidden");
  await quit();
  assert.equal(read("history.json")[0].resume, 1234);
  console.log("PASS  WebView2 deck resumes at the saved second and survives a failed first play");

  await launch();
  const report = (t, extra = {}) => a.say("state " + JSON.stringify({ type: "state", id, d: 3600, playing: true, t, ...extra }));
  report(120);
  assert.ok(await a.until(n => n.track?.playing, 2500));
  a.say({ cmd: "seek", t: 2300 });
  report(2300, { stuck: true });
  a.say({ cmd: "seek", t: 460 });
  report(2300);
  report(460, { stuck: true });
  assert.ok(await a.until(n => n.waking && n.track?.t === 460, 3500), "only the latest stalled target should reopen");
  await quit();

  // The offline navigation above will fail asynchronously. Test pause on
  // its own player so a late navigation event cannot masquerade as a retry.
  await launch();
  report(460.3);
  assert.ok(await a.until(n => n.track?.playing && !n.waking && !n.track.stuck, 2000));
  a.say({ cmd: "seek", t: 1520 });
  report(1520, { stuck: true });
  a.say({ cmd: "toggle" });
  report(1520, { playing: false });
  await pause(1500);
  assert.ok(!a.now.waking && !a.now.track?.playing, "pause cancels a pending retry");
  await quit();
  console.log("PASS  a delayed seek honors the last click and never undoes pause");

  await launch();
  a.say({ cmd: "forget" });
  for (let i = 0; i < 30 && read("history.json").length; i++) await pause(80);
  await quit();
  assert.deepEqual(read("history.json"), []);
  console.log("PASS  clearing removes the positions too");
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  if (a) await a.end();
  await pause(350);
  assert.equal(dirname(resolve(data)), resolve(tmpdir()));
  await rm(data, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
