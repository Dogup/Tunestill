// Clicks, keys, pasted and dropped links, touchpad and movement, in an invisible browser. Usage: node test/page.mjs
import assert from "node:assert/strict";
import { open, songs, deck, chapters, look, pause } from "./browser.mjs";

const a = await open();
const player = { settings: look("player"), track: songs.time, past: deck.slice(2) }, widget = { ...player, settings: look("widget") };
const text = (s) => a.js(`document.querySelector(${JSON.stringify(s)}).textContent.trim()`);
const isOpen = () => a.js("document.documentElement.dataset.deck === 'open'");
let bad = 0;
async function check(name, run) {
  try { await run(); console.log("PASS ", name); } catch (e) { bad++; console.log("FAIL ", name, "\n   ", String(e.message).split("\n").slice(0, 14).join("\n    ")); }
}

await a.show({ ...player, settings: look("player", "light", { fade: true, glass: false, opacity: 60, folded: false }) }, 1);
await check("the picture loses its colour as far as the song has come, and the line steps aside", async () => {
  const [faded, picture] = await a.js("['#faded', '.picture'].map((s) => document.querySelector(s).getBoundingClientRect().width)");
  assert.ok(Math.abs(faded / picture - 151 / 370) < 0.02, `${faded} of ${picture}`);
  assert.equal(await a.js("getComputedStyle(document.getElementById('line-path')).opacity"), "0");
  await a.mouse("mouseMoved", 210, 345); await pause(250);
  assert.equal(await a.js("getComputedStyle(document.getElementById('line-path')).opacity"), "1", "it is there for whoever wants to jump");
  await a.mouse("mouseMoved", 2, 2);
});
await check("the buttons for the looks and for the picture ask the app", async () => {
  for (const id of ["#fade", "#glass", "#fold", "#layers", "#turn", "#pin"]) await a.click(id);
  assert.deepEqual(await a.sent(), [{ cmd: "fade" }, { cmd: "glass" }, { cmd: "fold" }, { cmd: "layers" }, { cmd: "turn" }, { cmd: "pin" }]);
});
await check("the cards behind are as clear as the picture, and can be put away", async () => {
  const clear = "[...document.querySelectorAll('.picture, .peek')].map((e) => getComputedStyle(e).opacity)";
  await a.show({ settings: look("player", "light", { glass: true, opacity: 50 }), track: songs.time }, 1); await pause(300);
  assert.deepEqual(await a.js(clear), ["0.5", "0.5", "0.5"]);
  await a.apply({ settings: look("player", "light", { glass: true, opacity: 50, layers: false }), track: songs.time }); await pause(300);
  assert.deepEqual((await a.js(clear)).sort(), ["0", "0", "0.5"]);
});
await check("with the look switched off the ordinary line is back", async () => {
  await a.show({ settings: look("player", "light", { fade: false, glass: true, opacity: 60 }), track: songs.time }, 1);
  assert.deepEqual(await a.js("[getComputedStyle(document.getElementById('line-path')).opacity, getComputedStyle(document.getElementById('faded')).display, getComputedStyle(document.querySelector('.picture')).opacity]"), ["1", "none", "0.6"]);
});
await check("folded, a strip of the picture stays and brings it back, and so does the deck", async () => {
  await a.show({ settings: look("player", "light", { folded: true }), track: songs.time }, 1); await pause(400);
  assert.equal(await a.js("document.querySelector('.front').getBoundingClientRect().height"), 152);
  await a.sent();
  assert.ok(await a.js("document.elementFromPoint(120, 330).closest('#unfold') !== null"), "the strip can be clicked anywhere along it");
  await a.click("#unfold", 2);
  assert.deepEqual((await a.sent())[0], { cmd: "fold" });
  assert.equal((await a.sent()).length, 0);
  await a.key("d");
  assert.deepEqual(await a.sent(), [{ cmd: "fold" }]);
  assert.equal(await isOpen(), false);
  await a.apply({ settings: look("player"), track: songs.time });
  assert.ok(await a.until("document.documentElement.dataset.deck === 'open'", 1500));
});

await check("the picture beside the panel shows the whole cover, on either side, and folds to a strip", async () => {
  const box = (s) => a.js(`(() => { const r = document.querySelector("${s}").getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })()`);
  for (const [place, panel, faded, strip] of [["right", 20, 400 + 224 * 151 / 370, 408], ["left", 254, 30 + 224 * 151 / 370, 240]]) {
    await a.show({ settings: look("player", "light", { place, beside: true }), track: songs.time }, 1);
    assert.deepEqual(await box(".sheet"), [panel, 14, 380, 126], "the panel keeps its size");
    const seen = await box(".front");
    assert.deepEqual([seen[2] - 380, seen[3]], [224, 126]);
    const [x, , w] = await box("#faded");
    assert.ok(Math.abs(x + w - faded) < 2, `${place}: colour ends at ${x + w}, not ${faded}`);
    await a.sent();
    await a.key("d");
    assert.deepEqual(await a.sent(), [{ cmd: "deck", open: true }], "the deck asks for room first");
    await a.apply({ settings: look("player", "light", { place, beside: true, folded: true }), track: songs.time }); await pause(400);
    assert.deepEqual(await box(".sheet"), [panel, 14, 380, 126], "folding does not move the panel");
    assert.equal((await box(".front"))[2], 406);
    assert.ok(await a.js(`document.elementFromPoint(${strip}, 100).closest("#unfold") !== null`));
  }
});

const long = ["Neon", "Neon (Slowed and Reverb Mix)", "Neon Lights Over The Old Harbour In November", "Neon Lights Over The Old Harbour In November And The Long Way Home", "Gjpqy lights over the old harbour in november and the long way home again, complete concert with every encore we played that night"];
await check("the name gets smaller with its length and the line under it never touches the buttons", async () => {
  for (const mode of ["player", "widget"]) for (const liked of [null, true]) {
    const sizes = [];
    await a.show({ settings: look(mode), track: songs.time }, 1);
    for (const title of long) {
      await a.apply({ settings: look(mode), track: { ...songs.time, title, author: "Gypsy Jpqy", liked } });
      await pause(60);
      const [size, wide, under, gap, over] = await a.js(`(() => { const h = document.getElementById("title"), p = document.getElementById("author").getBoundingClientRect(), t = document.getElementById("toggle").getBoundingClientRect(), s = document.querySelector(".sheet").getBoundingClientRect();
        return [parseFloat(getComputedStyle(h).fontSize), h.scrollWidth <= h.clientWidth, p.top - h.getBoundingClientRect().bottom, (${mode === "player"} ? t.top : s.bottom) - p.bottom, h.getBoundingClientRect().top - s.top]; })()`);
      sizes.push(size);
      assert.ok(wide && under >= -2.1 && gap >= 6 && over >= 5, `${mode} ${title}: ${JSON.stringify([size, wide, under, gap, over])}`);
    }
    assert.ok(sizes[0] > sizes.at(-1) && sizes.every((s, i) => !i || s <= sizes[i - 1]), sizes.join());
    console.log("      ", mode, liked ? "with heart" : "", sizes.join(" "));
  }
});

await a.show(player, 1);
await check("the deck opens, shortcuts are off while typing, Esc closes it", async () => {
  await a.click(".peek.far", 1, 5);
  assert.equal(await isOpen(), true);
  for (const k of ["n", " ", "m"]) await a.key(k);
  assert.equal(await a.js("document.getElementById('words').value"), "n m");
  assert.deepEqual(await a.sent(), []);
  await a.key("Escape");
  assert.equal(await isOpen(), false);
});
await check("the deck lists what is next and what was played, no song twice", async () => {
  await a.key("d");
  assert.deepEqual(await a.js("[...document.querySelectorAll('.sleeve b')].map((b) => b.textContent)"), ["Goca Dünya", "Süpürgesi Yoncadan", "Maria También", "Dönence", "Gülpembe", "Sarı Çizmeli Mehmet Ağa", "Me at the zoo"]);
  assert.equal(await text(".sleeve i"), "Altın Gün · Live on KEXP");
});
await check("arrows move, Enter chooses and closes the deck", async () => {
  for (let i = 0; i < 3; i++) await a.key("ArrowDown");
  await a.key("ArrowUp");
  await a.key("Enter");
  assert.deepEqual(await a.sent(), [{ cmd: "song", ...deck[1] }]);
  assert.equal(await isOpen(), false);
  await pause(300);
  assert.equal(await a.js("document.querySelectorAll('.sleeve').length"), 0, "its stills are not kept while it is closed");
});
await check("in the deck the wheel does not change the volume and a card does not drag the window", async () => {
  await a.key("d"); await pause(450);
  await a.mouse("mouseWheel", 200, 250, { deltaX: 0, deltaY: 120 });
  await a.mouse("mousePressed", 200, 130, { button: "left", buttons: 1, clickCount: 1 });
  await a.mouse("mouseMoved", 230, 160, { buttons: 1 });
  await a.mouse("mouseReleased", 230, 160, { button: "left" });
  assert.deepEqual(await a.sent(), []);
  assert.ok(await a.until("document.getElementById('cards').scrollTop > 0", 2000), "the list should scroll");
});
await check("search, and forgetting what was played", async () => {
  await a.js("document.getElementById('words').value='barış manço'; document.getElementById('words').focus()");
  await a.key("Enter");
  assert.deepEqual(await a.sent(), [{ cmd: "find", text: "barış manço" }]);
  await a.key("d");
  await a.js("document.querySelector('[data-cmd=forget]').click()");
  assert.deepEqual(await a.sent(), [{ cmd: "forget" }]);
  await a.apply({ past: [] });
  assert.equal(await a.js("document.querySelectorAll('.sleeve').length"), 2);
  await a.key("Escape"); await a.apply({ past: deck.slice(2) });
});
await check("the volume lies under the time and reaches the edge", async () => {
  await a.show(player, 1);
  const r = await a.js("(() => { const b = (s) => document.querySelector(s).getBoundingClientRect(); return { time: b('.time').bottom, vol: b('#volume').top, w: b('#volume').width, low: b('.sheet').height, main: b('#toggle').height }; })()");
  assert.ok(r.vol >= r.time - 2 && r.w > 150, JSON.stringify(r));
  assert.deepEqual([r.low, r.main], [126, 48]);
});
await check("the near card plays its song at once", async () => {
  await a.click(".peek.near", 1, 6);
  assert.deepEqual(await a.sent(), [{ cmd: "song", ...deck[0] }]);
});
const paste = (t, where = "document.body") => a.js(`(() => { const d = new DataTransfer(); d.setData("text", ${JSON.stringify(t)}); return ${where}.dispatchEvent(new ClipboardEvent("paste", { clipboardData: d, bubbles: true, cancelable: true })); })()`);
await check("a pasted link plays, pasting text into the field still works", async () => {
  await paste("https://youtu.be/iHzGIVI81H4");
  assert.deepEqual(await a.sent(), [{ cmd: "link", text: "https://youtu.be/iHzGIVI81H4" }]);
  await a.key("d");
  assert.equal(await paste("barış manço", "document.getElementById('words')"), true);
  assert.equal(await paste("youtube.com/watch?v=iHzGIVI81H4", "document.getElementById('words')"), false);
  assert.equal((await a.sent()).length, 1);
  assert.equal(await isOpen(), false);
});
await check("a dropped link plays", async () => {
  const data = { items: [{ mimeType: "text/uri-list", data: "https://www.youtube.com/watch?v=aRsi3SHma6c" }], dragOperationsMask: 1 };
  for (const type of ["dragEnter", "dragOver"]) await a.call("Input.dispatchDragEvent", { type, x: 200, y: 150, data });
  assert.equal(await a.js("document.documentElement.dataset.drop"), "on");
  await a.call("Input.dispatchDragEvent", { type: "drop", x: 200, y: 150, data });
  assert.deepEqual(await a.sent(), [{ cmd: "link", text: "https://www.youtube.com/watch?v=aRsi3SHma6c" }]);
  assert.equal(await a.js("document.documentElement.dataset.drop"), undefined);
});
await check("a double click shrinks and is no drag; pulling a few pixels is", async () => {
  await a.mouse("mouseMoved", 200, 200);
  for (const clickCount of [1, 2]) { await a.mouse("mousePressed", 200, 200, { button: "left", buttons: 1, clickCount }); await a.mouse("mouseReleased", 200, 200, { button: "left", clickCount }); }
  assert.deepEqual(await a.sent(), [{ cmd: "widget" }]);
  await a.mouse("mousePressed", 200, 200, { button: "left", buttons: 1, clickCount: 1 });
  await a.mouse("mouseMoved", 202, 200, { buttons: 1 });
  assert.deepEqual(await a.sent(), []);
  await a.mouse("mouseMoved", 210, 204, { buttons: 1 });
  await a.mouse("mouseMoved", 220, 208, { buttons: 1 });
  await a.mouse("mouseReleased", 220, 208, { button: "left" });
  assert.deepEqual(await a.sent(), [{ cmd: "drag" }], "one drag starts");
});
await check("the time does not jump back on a setting or a note, and stops when stuck", async () => {
  await a.apply({ settings: player.settings, track: { ...songs.time, t: 100 } });
  await a.apply({ settings: player.settings, track: { ...songs.time, t: 160 }, note: "Link copied" });
  assert.match(await text("#now"), /^2:4/);
  await a.apply({ settings: player.settings, track: { ...songs.time, t: 160, stuck: true } });
  await pause(1300);
  assert.equal(await text("#now"), "2:40");
  assert.equal(await text("#author"), "Waiting for the internet");
});
await check("the tip on the line names the chapter, and the title follows the chapter", async () => {
  await a.show({ settings: look("player"), track: { ...songs.mix, t: 203.6 }, marks: chapters }, 1);
  assert.deepEqual([await text("#title"), await text("#place b")], ["Snowman", "2 / 10"]);
  assert.ok(await a.until("document.getElementById('title').textContent === 'Cotton Cloud'", 3000));
  await a.mouse("mouseMoved", 210, 344);
  await pause(120);
  assert.equal(await a.js("getComputedStyle(document.getElementById('seek-tip')).opacity"), "1");
  assert.match(await text("#seek-tip"), /^30:\d\d {2}Jiro Dreams$/);
  assert.equal(await a.js("document.querySelector('.side[data-cmd=next]').title"), "Next: the places we used to walk");
});
await check("next comes out of the deck, previous is laid on top", async () => {
  await a.show(player, 1);
  await a.js("window.ways=[]; new MutationObserver(() => { const c = document.querySelector('.front').className; if (/next|back/.test(c)) ways.push(c.match(/next|back/)[0]); }).observe(document.querySelector('.front'), { attributeFilter: ['class'] })");
  await a.apply({ settings: player.settings, track: { ...songs.long, playing: true } });
  assert.ok(await a.until("ways.includes('next')"));
  await a.apply({ settings: player.settings, track: songs.time });
  assert.ok(await a.until("ways.includes('back')"));
});
await a.show(widget, 1);
await check("small touchpad steps change the volume gently on the widget, and the level shows", async () => {
  await a.js("for (let i = 0; i < 12; i++) document.dispatchEvent(new WheelEvent('wheel', { deltaY: -4, wheelDeltaY: 10, bubbles: true }))");
  await pause(100);
  assert.deepEqual((await a.sent()).at(-1), { cmd: "volume", v: 67 });
  assert.equal(await a.js("document.getElementById('level').classList.contains('show')"), true);
  assert.equal(await text("#level b"), "67");
});
await check("asking for the deck on the widget opens the player with the deck", async () => {
  await a.key("d");
  assert.deepEqual(await a.sent(), [{ cmd: "player" }]);
  await a.apply({ settings: look("player"), track: songs.time });
  assert.ok(await a.until("document.documentElement.dataset.deck === 'open'", 1000));
  await a.apply({ settings: look("widget"), track: songs.time });
  assert.equal(await isOpen(), false);
});
await check("the console is clean", async () => assert.deepEqual(a.errors, []));
console.log(bad ? `${bad} failed` : "all passed");
await a.close();
process.exit(bad ? 1 : 0);
