// Starts an invisible, muted copy of the real app (built with --features probe) and talks to it.
import { spawn } from "node:child_process";
export const pause = (ms) => new Promise((r) => setTimeout(r, ms));
export const song = (n) => n.track, playing = (n) => n.track?.playing && !n.track.ad && !n.track.stuck && n.track.t > 0.1;

export function start(exe, data, more = {}) {
  const p = spawn(exe, { env: { ...process.env, TUNESTILL_DATA: data, ...more }, stdio: ["pipe", "pipe", "inherit"], windowsHide: true });
  const app = { p, now: null, notes: [], t0: Date.now(), answers: [] };
  let rest = "";
  p.stdout.on("data", (d) => {
    const lines = (rest + d).split(/\r?\n/);
    rest = lines.pop();
    for (const l of lines) try {
      const m = JSON.parse(l);
      if ("read" in m) { app.answers.push(m.read); continue; }
      app.now = m;
      if (m.note) app.notes.push(m.note);
    } catch { console.log("  output:", l.slice(0, 200)); }
  });
  app.say = (m) => p.stdin.write((typeof m === "string" ? m : JSON.stringify(m)) + "\n");
  app.until = async (test, ms) => { for (const t = Date.now(); Date.now() - t < ms; await pause(100)) if (app.now && test(app.now)) return true; return false; };
  /** One script per line on the probe's input. */
  app.ask = async (code, view = "read", pollMs = 100) => {
    if (/[\r\n]/.test(code)) throw Error("Probe scripts must fit on one line");
    const n = app.answers.length;
    app.say(view + " " + code);
    for (const deadline = Date.now() + 5000; app.answers.length === n && Date.now() < deadline;) await pause(pollMs);
    try { return JSON.parse(app.answers[n]); } catch { return app.answers[n]; }
  };
  // Close requests now show a decision card. Explicitly choose the tray in
  // first-run tests. A visible decision card must not count as tray playback.
  app.hideInTray = async () => {
    app.say({cmd:"hide"});
    for (let i = 0; i < 30; i++) {
      const picked = await app.ask("(() => {if (document.documentElement.dataset.studio !== 'close') return false; document.querySelector('[data-confirm=tray]').click(); return true})()", "readui");
      if (picked) return;
      await pause(100);
    }
    throw Error("Close card did not become ready on the fresh profile");
  };
  app.end = async () => { if (p.exitCode !== null) return p.exitCode === 0; app.say({ cmd: "quit" }); for (let i = 0; i < 40 && p.exitCode === null; i++) await pause(100); const ok = p.exitCode === 0; if (p.exitCode === null) p.kill(); return ok; };
  return app;
}
