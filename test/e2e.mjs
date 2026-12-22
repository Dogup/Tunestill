// Drives an invisible, muted copy of the real app against the real YouTube.
// Usage: node test/e2e.mjs <exe built with --features probe> <empty data folder>
//        node test/e2e.mjs <exe> <a data folder used before> second
//        node test/e2e.mjs <exe> <a data folder used before> third
import { start as launch, pause, song, playing } from "./app.mjs";
const [, , exe, data, part] = process.argv, video = "iHzGIVI81H4", mix = "lTRiuFIWV54";
const results = [];
const check = (name, ok, more = "") => { results.push(ok); console.log(`${ok ? "PASS " : "FAIL "} ${name}${more ? "  (" + more + ")" : ""}`); };
const start = () => launch(exe, data);
let a = start();
async function second() {
  await a.until((n) => n.mode && n.track, 8000); const first = song(a.now)?.id;
  a.say({ cmd: "hide" }); a.say({ cmd: "toggle" });
  check("started while hidden in the tray", await a.until((n) => playing(n) && n.on === false, 25000)); await pause(2500);
  a.say("tray"); a.say({ cmd: "player" }); await a.until((n) => n.mode === "player", 2000);
  a.say("minimise"); check("became a widget when minimised", await a.until((n) => n.mode === "widget", 3000));
  a.say('js window.__tunestill.run({cmd:"fade",s:2})'); check("sleep faded out and stopped", await a.until((n) => song(n)?.playing === false, 5000)); await pause(700);
  check("the faded volume came back", (await a.ask("document.querySelector('#movie_player').getVolume()")) === song(a.now)?.volume, `volume=${song(a.now)?.volume}`);
  const at = song(a.now)?.t; a.say("rest"); check("a long pause let the page go", await a.until((n) => n.page === false && song(n)?.id === first, 4000));
  a.say({ cmd: "toggle" }); check("came back from rest where it was", await a.until((n) => song(n)?.id === first && playing(n) && song(n).t >= at - 2 && n.on === false, 20000), `${at} -> ${song(a.now)?.t}`);
  const id = song(a.now)?.id, stop = song(a.now)?.t;
  a.say(`js window.ipc.postMessage(JSON.stringify({type:"state",id:"${id}",title:"x",t:0,d:0,volume:5,error:true}))`);
  check("opened the page again after an error", await a.until((n) => n.on === true && n.waking, 3000));
  check("went on where it was", await a.until((n) => song(n)?.id === id && playing(n) && song(n).t >= stop - 5 && n.on === false, 20000), `t=${song(a.now)?.t}`);
  await pause(5000); const later = song(a.now)?.t; a.say(`js window.ipc.postMessage(JSON.stringify({type:"state",id:"${id}",title:"x",t:0,d:0,volume:5,error:true}))`);
  check("opened it again after a second break as well", await a.until((n) => n.on === true && n.waking, 3000) && await a.until((n) => song(n)?.id === id && playing(n) && song(n).t >= later - 5 && n.on === false, 20000), `t=${song(a.now)?.t}`);
  // Opened near its end: seeking in a new session can wait a long time for YouTube.
  a.say({ cmd: "link", text: `https://youtu.be/${video}?t=356` }); await a.until((n) => song(n)?.id === video && playing(n) && n.on === false, 20000);
  check("moved on by itself while hidden when the song ended", await a.until((n) => song(n)?.id !== video && playing(n), 25000), song(a.now)?.title);
  a.say({ cmd: "link", text: `https://youtu.be/${video}?t=358` }); await a.until((n) => song(n)?.id === video && playing(n) && n.on === false, 20000);
  a.say("menu sleep:song"); check("stopped when this song ended, did not play the next", await a.until((n) => song(n)?.id !== video && !song(n)?.playing, 20000) && (await pause(3000), !song(a.now).playing), a.notes.at(-1));
  a.say({ cmd: "toggle" }); check("went on when play was pressed afterwards", await a.until(playing, 15000));
  a.say({ cmd: "browse" }); await a.until((n) => n.mode === "browse", 2000); await pause(1500);
  a.say("js location.href='https://www.youtube.com/'"); check("does not claim to play after leaving the video", await a.until((n) => song(n)?.playing === false, 5000));
  await pause(1500); a.say({ cmd: "player" }); check("coming back without a song closed the page", await a.until((n) => n.mode === "widget" && n.on === false, 3000));
  check("quit cleanly", await a.end());
}
/** What the person stopped stays stopped. */
async function third() {
  await a.until((n) => n.mode, 8000);
  a.say({ cmd: "link", text: `https://youtu.be/${mix}` }); await pause(500); a.say({ cmd: "toggle" }); await pause(7000);
  const real = await a.ask("document.querySelector('#movie_player video')?.paused");
  check("a song paused while loading did not start", song(a.now)?.id === mix && !song(a.now).playing && real !== false && a.now.on === false, `paused on the page=${real}`);
  a.say({ cmd: "toggle" }); check("played when play was pressed", await a.until((n) => song(n)?.id === mix && playing(n) && n.on === false, 20000)); await pause(4000);
  a.say({ cmd: "toggle" }); await pause(1200); const at = song(a.now)?.t, broken = `js window.ipc.postMessage(JSON.stringify({type:"state",id:"${mix}",title:"x",t:0,d:0,volume:5,error:true}))`;
  a.say(broken); await pause(6000);
  check("a page that broke while paused did not start the music", !song(a.now)?.playing && !song(a.now)?.error && !a.now.waking && a.now.page === false, `t=${at}`);
  a.say({ cmd: "toggle" }); check("went on from the same place when play was pressed", await a.until((n) => song(n)?.id === mix && playing(n) && song(n).t >= at - 2, 20000), `${at} -> ${song(a.now)?.t}`);
  check("quit cleanly", await a.end());
}
try {
  await (part === "third" ? third() : part ? second() : firstPart());
} catch (e) { check("unexpected error: " + e.message, false); } finally { await a.end(); }
console.log(`${results.filter(Boolean).length}/${results.length}`); process.exit(results.every(Boolean) ? 0 : 1);
async function firstPart() {
  check("start", await a.until((n) => n.mode === "player" && !n.track, 8000), `${Date.now() - a.t0} ms`);
  let t = Date.now(); a.say(`open https://www.youtube.com/watch?v=${video}`);
  await pause(300); a.say({ cmd: "volume", v: 41 }); // the page is still on its way
  check("the music started", await a.until(playing, 30000), `${((Date.now() - t) / 1000).toFixed(1)} s, notes: ${a.notes.join("; ")}`);
  check("the page closed once there was sound", await a.until((n) => n.on === false, 3000));
  await pause(4000); // a brand new profile makes YouTube reload once
  check("volume changed while the page loaded was kept", song(a.now)?.volume === 41 && (await a.ask("document.querySelector('#movie_player').getVolume()")) === 41, `volume=${song(a.now)?.volume}`);
  a.say({ cmd: "widget" }); check("switched to the widget", await a.until((n) => n.mode === "widget", 2000));
  a.say({ cmd: "seek", t: 100 }); check("moved forward", await a.until((n) => song(n)?.t >= 99.5 && song(n).playing, 5000), `t=${song(a.now)?.t}`);
  a.say({ cmd: "volume", v: 35 }); check("the volume changed", await a.until((n) => song(n)?.volume === 35, 3000));
  a.say({ cmd: "toggle" }); check("paused", await a.until((n) => song(n)?.playing === false, 3000));
  a.say({ cmd: "toggle" }); check("went on", await a.until((n) => song(n)?.playing, 3000));
  a.say({ cmd: "repeat" }); check("repeat went on", await a.until((n) => song(n)?.repeat, 3000)); a.say({ cmd: "repeat" });
  a.say("front desktop"); await pause(200); a.say("front other"); await pause(200);
  check("knows what is next", song(a.now)?.next?.length > 1 && song(a.now).next.every((n) => n.id && n.title), song(a.now)?.next?.map((n) => n.title).join(" | "));
  const second = song(a.now)?.next?.slice(1).find((n) => !/mix|playlist|hour|saat|full/i.test(n.title)) ?? song(a.now)?.next?.[1]; t = Date.now(); a.say({ cmd: "song", ...second }); await pause(150);
  check("a song chosen from the deck shows at once", song(a.now)?.id === second?.id, song(a.now)?.title);
  // YouTube sometimes sends an anonymous session nothing for up to 19 seconds.
  check("a song chosen from the deck played", await a.until((n) => song(n)?.id === second?.id && playing(n) && n.on === false, 32000), `${((Date.now() - t) / 1000).toFixed(1)} s`);
  await pause(2500); const from = song(a.now)?.t; a.say({ cmd: "next" }); // in a record with chapters, next is the next chapter
  check("moved to the next one while hidden", await a.until((n) => (song(n)?.id !== second?.id || (n.marks > 0 && song(n).t > from + 15)) && playing(n), 25000), `${song(a.now)?.title} on=${a.now.on}`);
  a.say({ cmd: "browse" }); await a.until((n) => n.mode === "browse", 2000); await pause(1500); const before = song(a.now)?.t; a.say({ cmd: "find", text: "khruangbin time" }); await pause(8000);
  check("the search page opened", (await a.ask("location.pathname")) === "/results", await a.ask("location.pathname+location.search"));
  check("the music goes on while searching", song(a.now)?.playing && song(a.now).t > before, `${before} -> ${song(a.now)?.t}`);
  a.say({ cmd: "player" }); check("went back to the widget", await a.until((n) => n.mode === "widget" && n.on === false, 3000), `mode=${a.now.mode} on=${a.now.on}`);
  a.say({ cmd: "browse" }); await a.until((n) => n.mode === "browse", 2000);
  a.say({ cmd: "link", text: `listen:\nhttps://youtu.be/${mix}` }); check("a link given while browsing went back to Tunestill", await a.until((n) => n.mode === "widget" && song(n)?.id === mix, 2000));
  check("the link played and its chapters were found", await a.until((n) => song(n)?.id === mix && playing(n) && n.marks > 0 && n.on === false, 25000), `${a.now.marks} chapters`);
  a.say({ cmd: "next" }); check("next went to the next chapter of a long mix", await a.until((n) => song(n)?.id === mix && playing(n) && song(n).t >= 14.5, 8000), `t=${song(a.now)?.t}`);
  a.say({ cmd: "volume", v: 30 }); // and quit at once
  check("quit cleanly", await a.end());
  const lastId = song(a.now)?.id, lastT = song(a.now)?.t;
  a = start(); check("the last song is there after a restart", await a.until((n) => song(n)?.id === lastId && !song(n).playing && n.on === null, 8000), `mode=${a.now?.mode} volume=${song(a.now)?.volume}`);
  t = Date.now(); a.say({ cmd: "toggle" }); check("went on where it was", await a.until((n) => song(n)?.id === lastId && playing(n) && song(n).t >= lastT - 3, 25000), `${((Date.now() - t) / 1000).toFixed(1)} s, ${lastT} -> ${song(a.now)?.t}`);
  check("the volume was kept", song(a.now)?.volume === 30, `volume=${song(a.now)?.volume}`);
}
