// A stand-in for the YouTube watch page, served from this computer. Nothing here reaches the network:
// the probe is told to look for every address on 127.0.0.1. The page has no media of its own, only a
// clock that can be told to break, so a test says exactly when the "stream" fails and sees what the real
// app does about it. It shows how the app recovers; it says nothing about how often YouTube breaks off.
import { createServer } from "node:https";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** Runs in the page. `plan` is what this load of the page does:
 *  start: ms until the first sound · cut: seconds of sound before it breaks · kind: "error" | "stall"
 *  heals: a seek to the same second gets a stall going again · dead: fails before any sound
 *  at: starts at this second whatever the link says · deaf: seeks never finish · slow: ms a seek takes */
function pageScript(plan) {
  const id = new URLSearchParams(location.search).get("v");
  const box = document.querySelector("#movie_player"), v = document.createElement("video");
  const tell = (what, more = {}) => fetch("/event", { method: "POST", body: JSON.stringify({ what, load: plan.n, wall: Date.now(), t: now(), ...more }) }).catch(() => {});
  let base = plan.at ?? parseFloat(new URLSearchParams(location.search).get("t") || 0), since = 0;
  let running = false, paused = true, ready = 0, seeking = false, rested = 0, seekNo = 0, broken = false;
  const now = () => (running ? base + (performance.now() - since) / 1000 : base);
  const say = (...names) => names.forEach((n) => v.dispatchEvent(new Event(n)));
  const stop = () => { base = now(); running = false; };
  const go = () => { since = performance.now(); running = true; paused = false; ready = 4; seeking = false; say("playing"); tell("sound"); };
  const panel = () => { const e = document.createElement("div"); e.className = "ytp-error-content-wrap-reason"; e.textContent = "Something went wrong"; box.append(e); tell("panel"); };
  const mine = (o) => { for (const [k, get] of Object.entries(o)) Object.defineProperty(v, k, { get, set: () => {}, configurable: true }); };
  mine({ currentTime: now, paused: () => paused, ended: () => false, readyState: () => ready, seeking: () => seeking, duration: () => 1800, muted: () => false, playbackRate: () => 1 });
  v.pause = () => { stop(); paused = true; say("pause"); };
  box.append(v);
  function seekTo(t) {
    const no = ++seekNo, asked = performance.now();
    stop(); base = t; seeking = true; ready = 1; say("seeking"); tell("seek", { to: t });
    if (plan.deaf || (broken && !plan.heals)) return;
    wait(plan.slow ?? 150, () => { if (no !== seekNo) return; broken = false; seeking = false; ready = 4; say("seeked"); if (!paused) go(); tell("landed", { took: performance.now() - asked }); });
  }
  Object.assign(box, {
    getPlayerState: () => (running ? 1 : 2), getVideoData: () => ({ video_id: id, title: "Test tone", author: "Tunestill", isLive: false }),
    getPlayerResponse: () => ({ playabilityStatus: { status: "OK" } }), getCurrentTime: now, getDuration: () => 1800,
    isMuted: () => false, getVolume: () => 50, setVolume() {}, mute() {}, unMute() {}, getPlaylist: () => null, getPlaylistIndex: () => 0, getPlaylistId: () => "",
    pauseVideo: () => v.pause(), playVideo: () => { if (!running && !broken) go(); }, seekTo, stopVideo: stop, nextVideo() {}, previousVideo() {},
  });
  window.ytcfg = { get: (k) => (k === "LOGGED_IN" ? !!plan.member : null) };
  // Timers of a hidden page come late; media events of a real player do not. A worker keeps the time.
  const jobs = [];
  const wait = (ms, f) => jobs.push({ at: performance.now() + ms, f });
  const clock = new Worker(URL.createObjectURL(new Blob(["setInterval(() => postMessage(0), 20)"])));
  clock.onmessage = () => {
    for (const j of jobs.filter((j) => j.at <= performance.now())) { jobs.splice(jobs.indexOf(j), 1); j.f(); }
    if (!running) { rested = 0; return; }
    if (performance.now() - (rested || 0) > 250) { rested = performance.now(); say("timeupdate"); }
    if (plan.cut && !broken && !plan.done && (performance.now() - since) / 1000 >= plan.cut) {
      plan.done = broken = true;
      tell("cut");
      stop();
      if (plan.kind === "stall") { ready = 2; say("waiting"); return; }
      base = 0; paused = true; ready = 0; say("emptied", "pause");
      wait(plan.paint ?? 300, panel);
    }
  };
  if (plan.dead) wait(plan.start ?? 500, () => { base = 0; tell("dead"); panel(); }); else wait(plan.start ?? 500, go);
}

/** `plans[n]` is for the nth load; the last one stands for all that follow. */
export async function fakeYouTube(folder, plans) {
  mkdirSync(folder, { recursive: true });
  const key = join(folder, "key.pem"), cert = join(folder, "cert.pem");
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=www.youtube.com", "-keyout", key, "-out", cert], { stdio: "ignore", windowsHide: true });
  const events = [];
  let n = 0;
  const server = createServer({ key: readFileSync(key), cert: readFileSync(cert) }, (q, a) => {
    if (q.url === "/event") {
      let body = "";
      q.on("data", (d) => { body += d; }).on("end", () => { events.push(JSON.parse(body)); a.end(); });
      return;
    }
    if (!q.url.startsWith("/watch")) { a.writeHead(404).end(); return; }
    const plan = { ...plans[Math.min(n, plans.length - 1)], n: n++ };
    events.push({ what: "load", load: plan.n, wall: Date.now(), url: q.url });
    a.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
    a.end(`<!doctype html><title>Fake</title><div id="movie_player"></div><script>(${pageScript})(${JSON.stringify(plan)})</script>`);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address();
  return {
    events,
    args: `--host-resolver-rules="MAP www.youtube.com:443 127.0.0.1:${port}, MAP * ~NOTFOUND, EXCLUDE 127.0.0.1" --ignore-certificate-errors`,
    close: () => { server.closeAllConnections(); server.close(); },
  };
}
