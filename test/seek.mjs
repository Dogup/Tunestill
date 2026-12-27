// node test/seek.mjs <probe exe> <isolated test folder>
// A seek changes currentTime immediately even when the stream is stuck.
// Count a landing only after audio bytes AND the media clock advance there.
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { start, pause } from "./app.mjs";

const [, , exe, profile] = process.argv;
assert.ok(exe && profile && !Object.hasOwn(process.env, "TUNESTILL_SOUND"), "Use a muted probe and a test profile");
const id = "3FBijeNg_Gs"; // one hour of test tone
const app = start(resolve(exe), resolve(profile));
const read = () => app.ask(`(() => {
  const p = document.getElementById("movie_player"), v = p?.querySelector("video");
  if (!v || p.getVideoData?.().video_id !== "${id}" || p.classList.contains("ad-showing")) return null;
  return { page: performance.timeOrigin, t: v.currentTime, audio: v.webkitAudioDecodedByteCount,
    paused: v.paused, ready: !v.seeking && !v.paused && v.readyState >= 3 };
})()`.replace(/\s*\n\s*/g, " "), "read", 5);

async function landing(t, limit = 6500) {
  const start = performance.now();
  let prev, firstPage;
  while (performance.now() - start < limit) {
    await pause(40);
    if (!app.now?.page) continue;
    const m = await read();
    if (m) firstPage ??= m.page;
    const ms = performance.now() - start;
    if (!m?.ready || !m.audio || m.t < t - 0.6 || m.t > t + ms / 1000 + 1) { prev = null; continue; }
    if (prev && m.page === prev.page && m.t > prev.t + 0.04 && m.audio > prev.audio) {
      console.log("PASS", t, "at", m.t.toFixed(2), Math.round(ms), "ms", m.page !== firstPage ? "recovered" : "direct");
      return;
    }
    if (!prev || prev.page !== m.page) prev = m;
  }
  assert.fail("Audio did not advance at " + t + " s within " + limit + " ms");
}

try {
  assert.ok(await app.until(n => n.mode === "player", 15000), "app ready");
  app.say({ cmd: "link", text: "https://youtu.be/" + id + "?t=2" });
  await landing(2, 45000);
  await pause(1300);
  for (const t of [1980, 3480, 1000, 420, 110, 1260]) {
    app.say({ cmd: "seek", t });
    await landing(t);
    await pause(650);
  }
  for (const t of [1550, 540]) {
    app.say({ cmd: "seek", t });
    await pause(140);
  }
  app.say({ cmd: "seek", t: 2100 });
  await landing(2100);
  const before = await read();
  app.say({ cmd: "seek", t: 880 });
  app.say({ cmd: "toggle" });
  await pause(2000);
  const after = await read();
  assert.ok(after && after.page === before.page && !after.ready && !app.now.track?.playing, "pause must cancel recovery");
  assert.ok(after.paused, "media stays paused");
  console.log("PASS pause during seek");
  app.say({ cmd: "toggle" });
  await landing(880);
} finally {
  assert.ok(await app.end(), "clean exit");
}
