import test from "node:test";
import assert from "node:assert/strict";
import { shrink, isDark, alike, findBars, findBarsInBox, pickAccent, sleeveColour, contrast, isPlaceholder } from "../ui/frame.js";
import { clock, tidyTitle, chapterAt } from "../ui/format.js";

const picture = (w, h, at) => { const px = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px.set([...at(x, y), 255], (y * w + x) * 4); return px; };

test("finds black bars at the sides", () => {
  const px = picture(320, 180, (x) => (x < 70 || x >= 250 ? [3, 3, 3] : [200, 40, 40]));
  assert.deepEqual(findBars(px, 320, 180), { left: 70 / 320, top: 0, right: 70 / 320, bottom: 0 });
});
test("finds cinema bars", () => {
  const px = picture(320, 180, (x, y) => (y < 22 || y >= 158 ? [0, 0, 0] : [90, 80, 70]));
  assert.deepEqual(findBars(px, 320, 180), { left: 0, top: 22 / 180, right: 0, bottom: 22 / 180 });
});
test("does not crop a scene with one dark side", () => {
  const px = picture(320, 180, (x) => (x > 230 ? [8, 8, 8] : [180, 120, 60]));
  assert.deepEqual(findBars(px, 320, 180), { left: 0, top: 0, right: 0, bottom: 0 });
});
test("leaves an all black still alone and uses the spare accent", () => {
  const px = picture(320, 180, () => [0, 0, 0]);
  const b = findBars(px, 320, 180);
  assert.ok(1 - b.left - b.right > 0.15 && 1 - b.top - b.bottom > 0.15);
  assert.deepEqual(pickAccent(px, [251, 251, 250]), [211, 64, 47]);
});
test("takes the accent from the still and keeps it readable", () => {
  const px = picture(160, 90, (x) => (x < 60 ? [250, 220, 60] : [120, 120, 120]));
  for (const sheet of [[251, 251, 250], [27, 30, 32]]) {
    const c = pickAccent(px, sheet);
    assert.ok(c[0] > c[2] && c[1] > c[2], `should stay yellow: ${c}`);
    assert.ok(contrast(c, sheet) >= 3, `contrast: ${contrast(c, sheet)}`);
  }
});
test("knows YouTube's empty cover", () => {
  assert.equal(isPlaceholder(120, 90), true);
  assert.equal(isPlaceholder(320, 180), false);
});
test("writes times", () => {
  assert.equal(clock(151.9), "2:31");
  assert.equal(clock(4205), "1:10:05");
  assert.equal(clock(NaN), "0:00");
});
test("splits the artist from the title and drops needless labels", () => {
  const tidy = (t, a) => { const { title, author } = tidyTitle(t, a); return [title, author]; };
  assert.deepEqual(tidy("Khruangbin - Time (You and I) (Official Video)", "Khruangbin"), ["Time (You and I)", "Khruangbin"]);
  assert.deepEqual(tidy("Barış Manço - Dönence", "Anadolu Rock"), ["Dönence", "Barış Manço"]);
  assert.deepEqual(tidy("Dönence", "barismancotv"), ["Dönence", "barismancotv"]);
  assert.deepEqual(tidy("(Official Video)", "X - Topic"), ["(Official Video)", "X"]);
});
test("takes where and how it was recorded, keeps brackets that belong to the name", () => {
  const tidy = (t) => { const { title, remark } = tidyTitle(t, ""); return [title, remark]; };
  assert.deepEqual(tidy("Khruangbin - Time (You And I) (6 Music Festival 2022)"), ["Time (You And I)", "6 Music Festival 2022"]);
  assert.deepEqual(tidy("Gülpembe (Canlı)"), ["Gülpembe", "Canlı"]);
  assert.deepEqual(tidy("Time (You And I)"), ["Time (You And I)", ""]);
  assert.deepEqual(tidy("Alive (Olive)"), ["Alive (Olive)", ""], "live inside a word does not count");
  assert.deepEqual(tidy("(Live 1999)"), ["(Live 1999)", ""], "the name never ends up empty");
});
test("finds the chapter playing now", () => {
  const m = [{ t: 0 }, { t: 15 }, { t: 205 }];
  assert.deepEqual([0, 14, 15, 204, 9999].map((t) => chapterAt(m, t)), [0, 0, 1, 1, 2]);
  assert.equal(chapterAt([{ t: 30 }], 3), -1);
});
test("crops only the built-in bars of an old 4:3 still", () => {
  const wide = picture(320, 180, (x, y) => (y < 23 || y >= 157 ? [2, 2, 2] : y < 40 ? [9, 9, 9] : [160, 90, 60]));
  const cut = findBarsInBox(wide, 320, 180);
  assert.ok(cut.top > 0.12 && cut.top < 0.14 && cut.bottom > 0.12 && cut.bottom < 0.14, "a dark sky is not a bar");
  assert.deepEqual(findBarsInBox(picture(320, 180, () => [160, 90, 60]), 320, 180), { left: 0, top: 0, right: 0, bottom: 0 });
});
test("colours a card from its still, dark enough for white words", () => {
  for (const at of [() => [250, 220, 60], () => [255, 255, 255], (x) => (x < 80 ? [200, 30, 40] : [240, 240, 240]), () => [20, 90, 200]]) {
    const c = sleeveColour(picture(64, 36, at));
    assert.ok(contrast([255, 255, 255], c) > 9, `${c}`);
  }
  const red = sleeveColour(picture(64, 36, () => [200, 30, 40]));
  assert.ok(red[0] > red[1] * 2, `should stay red: ${red}`);
});

test("pictures of different sizes can be compared", () => {
  const paint = (w, h, colour) => { const px = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < px.length; i += 4) px.set([...colour(((i / 4) % w) / w), 255], i); return shrink(px, w, h); };
  const half = (x) => (x < 0.5 ? [200, 40, 40] : [20, 20, 90]), other = (x) => (x < 0.5 ? [20, 20, 90] : [200, 40, 40]);
  assert.ok(alike(paint(320, 180, half), paint(160, 90, half)));
  assert.ok(!alike(paint(320, 180, half), paint(320, 180, other)));
  assert.ok(isDark(paint(160, 90, () => [4, 4, 6])) && !isDark(paint(160, 90, half)));
});
