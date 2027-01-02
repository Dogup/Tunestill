// What the real app does when the stream breaks, measured against a fake page on this computer. No network, no sound.
// Usage: node test/recovery.mjs <probe exe> <empty test folder> [--measure] [name ...]
// --measure prints the numbers without judging them, to compare an older build.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { start, pause, playing } from "./app.mjs";
import { fakeYouTube } from "./fake.mjs";

const [, , exe, folder, ...rest] = process.argv;
assert.ok(exe && folder, "probe exe and an empty test folder");
const measure = rest.includes("--measure"), only = rest.filter((r) => r !== "--measure");

/** The silences between a break and the next sound, and how often the page was loaded. */
function silences(events) {
  const out = [];
  let from = null;
  for (const e of [...events].sort((a, b) => a.wall - b.wall)) {
    if (e.what === "cut" || e.what === "seek") from ??= e;
    if (e.what === "sound" && from) { out.push({ ms: e.wall - from.wall, lost: +(e.t - (from.to ?? from.t)).toFixed(2) }); from = null; }
  }
  return { gaps: out, open: !!from };
}

const cases = {
  // The stream fails and the next page works.
  cut: { plans: [{ cut: 4, kind: "error" }, {}], run: 14, check: (r) => r.loads === 2 && r.worst < 2500 },
  // The next page fails before its first sound. Waiting for the regular report of the page cost ten seconds here.
  "cut, next page fails": { plans: [{ cut: 4, kind: "error" }, { dead: true }, {}], run: 30, check: (r) => r.loads === 3 && r.worst < 6000 },
  // Data stops coming, and asking the player for the same second is enough.
  "stall that a seek heals": { plans: [{ cut: 4, kind: "stall", heals: true }, {}], run: 14, check: (r) => r.loads === 1 && r.worst < 2200 },
  // Data stops coming for good: only a fresh page helps.
  "stall that stays": { plans: [{ cut: 4, kind: "stall" }, {}], run: 16, check: (r) => r.loads === 2 && r.worst < 4500 },
  // A jump that the page never finishes, and fresh pages that start at the wrong second and never finish one either.
  "seek that never lands": { plans: [{ deaf: true }, { deaf: true, at: 1 }], seek: 900, run: 45, check: (r) => r.loads <= 4 && r.told },
  "seek that lands": { plans: [{}], seek: 900, run: 8, check: (r) => r.loads === 1 && r.worst < 400 },
  // A guest whose stream is cut again and again. The music has to go on without being asked.
  "cut every 40 s": { plans: [{ cut: 40, kind: "error" }], run: 220, check: (r) => r.cuts >= 4 && r.worst < 2500 && !r.stopped },
};

let bad = 0;
for (const [name, c] of Object.entries(cases)) {
  if (only.length && !only.includes(name)) continue;
  mkdirSync(resolve(folder), { recursive: true });
  const run = mkdtempSync(join(resolve(folder), "tunestill-recovery-"));
  let fake, app;
  try {
    fake = await fakeYouTube(run, c.plans);
    app = start(resolve(exe), join(run, "profile"), { TUNESTILL_ARGS: fake.args });
    assert.ok(await app.until((n) => n.mode, 15000), "the app did not start");
    app.say({ cmd: "link", text: "https://youtu.be/aaaaaaaaaaa" });
    assert.ok(await app.until(playing, 20000), "the fake page did not play");
    if (c.seek) { await pause(1500); app.say({ cmd: "seek", t: c.seek }); }
    await pause(c.run * 1000);
    const { gaps, open } = silences(fake.events), of = (w) => fake.events.filter((e) => e.what === w).length;
    const r = { loads: of("load"), cuts: of("cut"), worst: Math.max(0, ...gaps.map((g) => g.ms)), gaps, silentAtEnd: open, stopped: !playing(app.now), told: !!app.now.track?.error };
    const ok = c.check(r);
    if (!ok) bad++;
    console.log(measure ? "    " : ok ? "PASS" : "FAIL", name, JSON.stringify(r));
  } finally {
    try {
      await app?.end();
    } finally {
      fake?.close();
      rmSync(run, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
    }
  }
}
process.exit(measure || !bad ? 0 : 1);
