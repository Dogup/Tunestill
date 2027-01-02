// Opens the interface in an invisible Chrome and drives it: used by shots.mjs and page.mjs.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawn } from "node:child_process";

export const songs = {
  time: { id: "iHzGIVI81H4", title: "Khruangbin  - Time (You And I) (6 Music Festival 2022)", author: "BBC Music", t: 151, d: 370, playing: true, stuck: false, ad: false, live: false, muted: false, error: false, reason: "", volume: 62, liked: false, repeat: false, shuffle: false, list: { id: "PLx", title: "Evening list", index: 3, count: 18 } },
};
const card = (id, title, author) => ({ id, title, author });
export const deck = [
  card("FyQ_5uLyFMo", "Altın Gün - Goca Dünya (Live on KEXP)", "KEXP"), card("5qChxU4BHVE", "Altın Gün - Süpürgesi Yoncadan", "Altın Gün"),
  card("YqlLjeM0l_4", "Khruangbin - Maria También (Official Video)", "Khruangbin"), card("aRsi3SHma6c", "Barış Manço - Dönence", "barismancotv"),
  card("83jc_3yjhsU", "Barış Manço - Gülpembe", "barismancotv"), card("WXTIJzPg1H4", "Barış Manço - Sarı Çizmeli Mehmet Ağa", "barismancotv"), card("jNQXAC9IVRw", "Me at the zoo", "jawed"),
];
songs.time.next = deck.slice(0, 2);
songs.long = { ...songs.time, id: "FyQ_5uLyFMo", title: "Altın Gün - Goca Dünya, the complete live performance recorded at KEXP", author: "KEXP", t: 175, d: 265, playing: false, liked: true, next: [deck[2], card("iHzGIVI81H4", songs.time.title, "BBC Music")], list: null };
songs.boxed = { ...songs.time, id: "aRsi3SHma6c", title: "Dönence", author: "barismancotv", t: 12, d: 405, liked: null, list: null, next: deck.slice(4, 6) };
songs.old = { ...songs.time, id: "jNQXAC9IVRw", title: "Me at the zoo", author: "jawed", t: 8, d: 19, liked: null, list: null, next: deck.slice(4, 6) };
songs.mix = { ...songs.time, id: "lTRiuFIWV54", title: "1 A.M Study Session 📚 [lofi hip hop]", author: "Lofi Girl", t: 260, d: 3674, liked: null, list: null, next: deck.slice(1, 3) };
export const chapters = { id: "lTRiuFIWV54", list: [[0, "Intro"], [15, "WYS - Snowman"], [205, "Fatb - Cotton Cloud"], [328, "rook1e x tender spring - the places we used to walk"], [560, "Kupla - Owls of the Night"], [905, "Mondo Loops - Lunar Eclipse"], [1290, "goosetaf - 5:32pm"], [1702, "Dontcry x Glimlip - Jiro Dreams"], [2210, "Leavv - Cloud Shapes"], [2850, "Sleepermane - Transcendence"]].map(([t, title]) => ({ t, title })) };
export const look = (mode, theme = "light", more = {}) => ({ mode, theme, waking: false, sleep: null, ...more });
export const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const size = { player: [420, 500], widget: [240, 270], browse: [1180, 44] };

export async function open({ offline = false } = {}) {
  const ui = new URL("../ui/", import.meta.url), type = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
  const server = http.createServer((q, r) => {
    const f = q.url === "/" ? "index.html" : q.url.slice(1).split("?")[0];
    try { const b = fs.readFileSync(new URL(f, ui)); r.writeHead(200, { "content-type": `${type[path.extname(f)]}; charset=utf-8` }); r.end(b); } catch { r.writeHead(404); r.end(); }
  }).listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tunestill-chrome-"));
  const chrome = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", ["--headless=new", "--disable-gpu", ...(offline ? ["--disable-background-networking", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"] : []), "--no-first-run", `--user-data-dir=${dir}`, "--remote-debugging-port=0", "about:blank"], { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
  const address = await new Promise((r) => { let s = ""; chrome.stderr.on("data", (d) => { s += d; const m = s.match(/ws:\/\/(127\.0\.0\.1:\d+)/); if (m) r(m[1]); }); });
  const page = (await (await fetch(`http://${address}/json`)).json()).find((t) => t.type === "page");
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let n = 0;
  const wait = new Map(), errors = [];
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id) { wait.get(d.id)?.(d.result ?? d); wait.delete(d.id); }
    if (d.method === "Runtime.exceptionThrown") errors.push(d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text);
    if (d.method === "Log.entryAdded" && d.params.entry.level === "error" && !/404/.test(d.params.entry.text)) errors.push(d.params.entry.text);
  };
  const call = (method, params = {}) => new Promise((r) => { const id = ++n; wait.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
  const js = async (e) => { const r = await call("Runtime.evaluate", { expression: e, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) errors.push(r.exceptionDetails.exception?.description ?? e); return r.result?.value; };
  for (const part of ["Page", "Runtime", "Log"]) await call(`${part}.enable`);
  await call("Page.addScriptToEvaluateOnNewDocument", { source: "window.__sent=[];window.ipc={postMessage:m=>__sent.push(JSON.parse(m))};addEventListener('DOMContentLoaded',()=>document.body.style.background='linear-gradient(#8b979b 0 46%,#5d6b70 46% 64%,#465257 64%)')" });
  // Windows may have its animations turned off; the pictures and checks must not depend on that.
  await call("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
  if (offline) {
    // Keep layout and colour extraction real, without asking YouTube for a picture.
    const receive = ws.onmessage;
    ws.onmessage = (event) => {
      const { method, params } = JSON.parse(event.data);
      if (method !== "Fetch.requestPaused") return receive(event);
      const hue = (new URL(params.request.url).pathname.charCodeAt(4) * 29) % 360;
      const art = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="hsl(${hue} 60% 45%)"/><circle cx="160" cy="90" r="45" fill="#ffdfa0"/></svg>`;
      call("Fetch.fulfillRequest", { requestId: params.requestId, responseCode: 200, responseHeaders: [
        { name: "Content-Type", value: "image/svg+xml" }, { name: "Access-Control-Allow-Origin", value: "*" },
      ], body: Buffer.from(art).toString("base64") });
    };
    await call("Fetch.enable", { patterns: [{ urlPattern: "https://i.ytimg.com/*" }] });
  }
  const mouse = (type, x, y, more = {}) => call("Input.dispatchMouseEvent", { type, x, y, ...more });
  const app = {
    errors, call, js, mouse,
    apply: (m) => js(`tunestill.apply(${JSON.stringify(m)})`),
    /** A fresh page of the right size, showing this. */
    async show(message, scale = 2) {
      const beside = message.settings.mode === "player" && (message.settings.place ?? "up") !== "up";
      const [width, height] = beside ? [654, 170] : size[message.settings.mode];
      await call("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile: false });
      await mouse("mouseMoved", 1, 1);
      // Wait for this navigation's module, including on a busy Windows desktop.
      await js("window.__oldTestPage = true");
      await call("Page.navigate", { url: `http://127.0.0.1:${server.address().port}/` });
      if (!await app.until("!window.__oldTestPage && typeof window.tunestill?.apply === 'function'")) {
        throw Error("The new player UI did not become ready");
      }
      await app.apply(message);
      if (message.track && message.settings.mode !== "browse") await app.until("document.getElementById('still').complete && document.getElementById('still').naturalWidth > 0");
      await pause(420);
    },
    async until(test, ms = 6000) { for (const t = Date.now(); Date.now() - t < ms; await pause(60)) if (await js(test)) return true; return false; },
    /** `down`: how far below its upper edge; the middle when left out. */
    async click(selector, count = 1, down = null) {
      const at = await js(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return [r.x + r.width / 2, r.y + (${down} ?? r.height / 2)]; })()`);
      await mouse("mouseMoved", ...at);
      for (let i = 1; i <= count; i++) { await mouse("mousePressed", ...at, { button: "left", buttons: 1, clickCount: i }); await mouse("mouseReleased", ...at, { button: "left", clickCount: i }); }
    },
    async key(key, text) {
      const code = { Escape: 27, Enter: 13, ArrowUp: 38, ArrowDown: 40, ArrowLeft: 37, ArrowRight: 39, " ": 32 }[key] ?? key.toUpperCase().charCodeAt(0);
      const typed = text ?? (key.length === 1 ? key : key === "Enter" ? "\r" : undefined);
      await call("Input.dispatchKeyEvent", { type: "keyDown", key, windowsVirtualKeyCode: code, text: typed });
      await call("Input.dispatchKeyEvent", { type: "keyUp", key, windowsVirtualKeyCode: code });
    },
    /** What was sent since the last question, without the first "ready". */
    sent: async () => (await js("__sent.splice(0)")).filter((m) => m.cmd !== "ready"),
    async shot(file) { fs.writeFileSync(file, Buffer.from((await call("Page.captureScreenshot", { format: "png" })).data, "base64")); },
    async close() { ws.close(); chrome.kill(); server.close(); await pause(300); try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* Chrome lets go late */ } },
  };
  return app;
}
