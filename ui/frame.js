// Reads the still: finds black bars around the picture and one lively colour for the time line.
// Works on plain RGBA pixels, so it can be tested without a browser.

/** Share of each side taken up by black bars: { left, top, right, bottom }, from 0 to 1. */
export function findBars(px, w, h) {
  const dark = (x, y) => {
    const i = (y * w + x) * 4;
    return px[i] < 26 && px[i + 1] < 26 && px[i + 2] < 26;
  };
  const row = (y) => { let n = 0; for (let x = 0; x < w; x++) n += dark(x, y); return n / w > 0.985; };
  const col = (x, t, b) => { let n = 0; for (let y = t; y < b; y++) n += dark(x, y); return n / (b - t) > 0.985; };
  let top = 0, bottom = h, left = 0, right = w;
  while (top < h * 0.4 && row(top)) top++;
  while (h - bottom < h * 0.4 && row(bottom - 1)) bottom--;
  while (left < w * 0.4 && col(left, top, bottom)) left++;
  while (w - right < w * 0.4 && col(right - 1, top, bottom)) right--;
  // Real bars come in equal pairs. A single dark side is part of the picture.
  const pair = (a, b, size) => (Math.min(a, b) > size * 0.02 && Math.abs(a - b) <= size * 0.03 ? [a, b] : [0, 0]);
  const [l, r] = pair(left, w - right, w);
  const [t, b] = pair(top, h - bottom, h);
  return { left: l / w, top: t / h, right: r / w, bottom: b / h };
}

/** Stills in the old 4:3 shape carry their own black bands above and below a wide picture. Those go first. */
export function findBarsInBox(px, w, h) {
  const band = Math.round(h * 0.125);
  const dark = (from, to) => { let n = 0; for (let i = from * w * 4; i < to * w * 4; i += 4) n += px[i] < 26 && px[i + 1] < 26 && px[i + 2] < 26; return n / ((to - from) * w) > 0.985; };
  if (!dark(0, band - 1) || !dark(h - band + 1, h)) return { left: 0, top: 0, right: 0, bottom: 0 }; // the picture really is 4:3
  const inside = h - 2 * band, b = findBars(px.subarray(band * w * 4, (h - band) * w * 4), w, inside);
  return { left: b.left, right: b.right, top: (band + b.top * inside) / h, bottom: (band + b.bottom * inside) / h };
}

/** Average colours of a 16 x 9 grid, to compare pictures of any size by. */
export function shrink(px, w, h) {
  const sum = new Float64Array(16 * 9 * 3), n = new Uint32Array(16 * 9);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const cell = Math.floor((y * 9) / h) * 16 + Math.floor((x * 16) / w), i = (y * w + x) * 4;
    n[cell]++;
    for (let c = 0; c < 3; c++) sum[cell * 3 + c] += px[i + c];
  }
  return sum.map((v, i) => v / (n[Math.floor(i / 3)] || 1));
}
export const isDark = (tiny) => tiny.reduce((a, v) => a + v, 0) / tiny.length < 12;
export const alike = (a, b) => a.reduce((d, v, i) => d + Math.abs(v - b[i]), 0) / a.length < 12;

const channel = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
export const luminance = ([r, g, b]) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
export const contrast = (a, b) => {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};

/** Averages of a photo are dull; stretch the colour around its own grey until it is lively. */
function vivid(c) {
  const mid = (Math.max(...c) + Math.min(...c)) / 2, spread = Math.max(...c) - Math.min(...c);
  const room = Math.min(mid, 255 - mid) * 2, k = Math.max(1, (room * 0.68) / spread);
  return c.map((v) => mid + (v - mid) * k);
}

/** The strongest colour of the picture, or nothing when it is all grey. */
function strongest(px) {
  const bins = new Map();
  for (let i = 0; i < px.length; i += 16) {
    const [r, g, b] = [px[i], px[i + 1], px[i + 2]];
    const hi = Math.max(r, g, b), lo = Math.min(r, g, b);
    if (hi < 60 || hi - lo < 48) continue;
    const d = hi - lo;
    const hue = hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4;
    const key = Math.floor(hue * 4);
    const bin = bins.get(key) ?? [0, 0, 0, 0];
    const weight = d * d;
    bin[0] += r * weight; bin[1] += g * weight; bin[2] += b * weight; bin[3] += weight;
    bins.set(key, bin);
  }
  const best = [...bins.values()].sort((a, b) => b[3] - a[3])[0];
  return best ? best.slice(0, 3).map((v) => v / best[3]) : null;
}

/** That colour, nudged until it stands out against the sheet. */
export function pickAccent(px, sheet, fallback = [211, 64, 47]) {
  const own = strongest(px);
  let c = own ? vivid(own) : fallback.slice();
  const goal = luminance(sheet) > 0.4 ? 0 : 255;
  for (let i = 0; i < 24 && contrast(c, sheet) < 3; i++) c = c.map((v) => v + (goal - v) * 0.08);
  return c.map(Math.round);
}

/** The same colour as a sleeve: dark enough for white words on it. */
export function sleeveColour(px) {
  let c = strongest(px);
  if (!c) return [42, 47, 50];
  while (luminance(c) > 0.035) c = c.map((v) => v * 0.92);
  return c.map(Math.round);
}

/** Names to try for the middle still, sharpest first; the last two are the ordinary cover. */
export const stillNames = ["maxres2", "sd2", "hq2", "mq2", "hqdefault_live", "hqdefault"];
/** Small ones for the cards of the open deck. */
export const smallNames = ["mq2", "mqdefault"];
export const inOldShape = (name) => /^(sd|hq)/.test(name);

/** YouTube answers a missing picture with a grey 120 px placeholder. */
export const isPlaceholder = (w, h) => w <= 120 && h <= 90;
