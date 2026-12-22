// The app without a connection: says so, does not hang, and starts once asked again. Usage: node test/offline.mjs <test exe> <empty data folder>
import assert from "node:assert/strict";
import { start, pause, song } from "./app.mjs";

const [, , exe, data] = process.argv;
const a = start(exe, data, { TUNESTILL_ARGS: '--host-resolver-rules="MAP * ~NOTFOUND"' });
let bad = 0;
const check = (name, ok, more = "") => { if (!ok) bad++; console.log(ok ? "PASS " : "FAIL ", name, more); };
await a.until((n) => n.mode, 8000);
const t = Date.now();
a.say({ cmd: "link", text: "https://youtu.be/iHzGIVI81H4" });
await pause(150);
check("says at once that it is starting", a.now.waking && song(a.now)?.id === "iHzGIVI81H4");
check("says within seconds that YouTube is out of reach", await a.until((n) => song(n)?.error, 12000), `${Date.now() - t} ms · ${song(a.now)?.reason}`);
check("stops waiting and leaves no page behind", await a.until((n) => !n.waking && n.on !== true, 3000), JSON.stringify([a.now.waking, a.now.on]));
a.say({ cmd: "toggle" });
check("try again tries again", await a.until((n) => n.waking && !song(n)?.error, 2000));
check("says so again, does not wait forever", await a.until((n) => song(n)?.error && !n.waking, 15000));
a.say({ cmd: "song", id: "FyQ_5uLyFMo", title: "Goca Dünya", author: "KEXP" });
check("another song does not inherit the error", await a.until((n) => song(n)?.id === "FyQ_5uLyFMo" && !song(n).error, 1500));
await a.until((n) => song(n)?.error, 12000);
a.say({ cmd: "next" });
check("next does something after an error too", await a.until((n) => n.waking && !song(n)?.error, 1500));
await a.until((n) => song(n)?.error, 12000);
check("quits cleanly", await a.end());
assert.equal(bad, 0);
process.exit(0);
