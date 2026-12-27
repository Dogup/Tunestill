// A muted, two-minute test on a recording that has reproduced mid-stream
// interruptions. Compare elapsed time to actual media progress across reloads.
// node test/continuity.mjs <probe exe> <isolated test folder>
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { start, pause } from "./app.mjs";

const [, , exe, profile] = process.argv;
assert.ok(exe && profile && !Object.hasOwn(process.env, "TUNESTILL_SOUND"), "Use a muted probe and a test profile");
const id = "3FBijeNg_Gs"; // 1 kHz sine wave
const app = start(resolve(exe), resolve(profile));
const sample = () => app.ask(`(() => {
  const p = document.getElementById("movie_player"), v = p?.querySelector("video");
  if (!v || p.getVideoData?.().video_id !== "${id}" || p.classList.contains("ad-showing")) return null;
  return { page: performance.timeOrigin, clock: performance.now(), t: v.currentTime, audio: v.webkitAudioDecodedByteCount,
    ready: v.readyState >= 3 && !v.paused && !v.seeking };
})()`.replace(/\s*\n\s*/g, " "), "read", 4);

try {
  assert.ok(await app.until(n => n.mode, 12000), "app ready");
  if (app.now.track?.id === id) app.say({ cmd: "seek", t: 0 });
  app.say({ cmd: "link", text: "https://youtu.be/" + id });
  let first, last, prev, reloads = 0, rewind = 0, longWait = 0;
  let samples = 0, slips = 0, maxDrift = 0;
  const launch = performance.now();
  while (performance.now() - (first?.at ?? launch) < (first ? 120000 : 70000)) {
    await pause(first ? 30 : 150);
    if (!app.now?.page) continue;
    const m = await sample();
    if (!m?.ready || !m.audio || m.t < .05) { prev = null; continue; }
    const at = performance.now();
    // Sample both clocks in the page, so IPC latency is not counted as a
    // glitch. Exclude reloads and seeks. This cannot measure speaker output.
    if (prev && m.page === prev.page && m.t >= prev.t && m.clock - prev.clock < 250) {
      const drift = m.clock - prev.clock - (m.t - prev.t) * 1000;
      samples++;
      if (drift > 50) slips++;
      maxDrift = Math.max(maxDrift, drift);
    }
    if (prev && m.page === prev.page && m.audio > prev.audio && m.t > prev.t) {
      if (last) {
        longWait = Math.max(longWait, (at - last.at) / 1000);
        if (m.page !== last.page) {
          reloads++;
          rewind = Math.max(rewind, last.t - prev.t);
          console.log("Restart", last.t.toFixed(2), "->", prev.t.toFixed(2));
        }
      }
      last = { ...m, at };
      first ??= last;
    }
    prev = m;
  }
  assert.ok(last, "No advancing decoded audio");
  const elapsed = (performance.now() - first.at) / 1000;
  const progress = last.t - first.t;
  console.log({ elapsed, progress, reloads, rewind, longestSampleGap: longWait, samples, slipsOver50ms: slips, maxDriftMs: maxDrift });
  assert.ok(performance.now() - last.at < 3500, "Playback did not recover");
  assert.ok(rewind < 1, "Lost the playback position");
  assert.ok(Math.abs(progress - elapsed) < 5, "Too much playback time lost");
  console.log(reloads ? "PASS recovered after interruption(s)" : "PASS no page reload");
} finally {
  assert.ok(await app.end(), "clean exit");
}
