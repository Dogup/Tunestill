import { clock, searchWords, tidyTitle } from "./format.js";

const $ = (id) => document.getElementById(id);
const make = (tag, text) => Object.assign(document.createElement(tag), { textContent: text ?? "" });
const cards = $("cards"), words = $("words"), switchList = $("switch-list");
const row = ".sleeve, [data-chapter], .resume";

function symbol(name) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg"), use = document.createElementNS(ns, "use");
  use.setAttribute("href", "#i-" + name);
  svg.setAttribute("aria-hidden", "true");
  svg.append(use);
  return svg;
}

/** While open the deck has two sides. Searching looks through both, without leaving the player. */
export function createDeck(small, put, decorate) {
  let hand, dealt, mixId, showTracks = true;
  const seen = new IntersectionObserver((rows) => {
    for (const { isIntersecting, target } of rows) {
      if (!isIntersecting) continue;
      seen.unobserve(target);
      small(target.song.id).then((s) => {
        if (!s || !target.isConnected) return;
        put(target.firstElementChild, s);
        target.parentNode.style.setProperty("--c", s.colour);
      });
    }
  }, { root: cards, rootMargin: "80px" });

  function sleeve(song, resume, i) {
    const box = make("div"), b = make("button"), img = make("img"), text = make("div");
    const w = tidyTitle(song.title, song.author);
    box.className = "record";
    box.style.setProperty("--i", Math.min(i, 7));
    if (!dealt) box.classList.add("arriving");
    b.className = "sleeve";
    b.song = song;
    b.title = resume ? "Play from the start · " + song.title : song.title;
    img.alt = "";
    img.crossOrigin = "anonymous";
    text.append(make("b", w.title || "Next song"), make("i", [w.author, w.remark].filter(Boolean).join(" · ")));
    b.append(img, text);
    box.append(b);
    if (resume) {
      const again = make("button");
      again.className = "resume";
      again.dataset.resume = song.id;
      again.title = "Resume " + w.title + " at " + clock(resume);
      again.setAttribute("aria-label", again.title);
      again.append(symbol("play"), make("span", clock(resume)));
      box.append(again);
    }
    seen.observe(b);
    return box;
  }

  function songInMix(mark, index) {
    const b = make("button"), label = make("div"), w = tidyTitle(mark.title, "");
    const name = w.title || "Track " + (index + 1);
    b.dataset.chapter = index;
    b.title = clock(mark.t) + " · " + (mark.title || name);
    label.append(make("b", name));
    const detail = [w.author, w.remark].filter(Boolean).join(" · ");
    if (detail) label.append(make("i", detail));
    b.append(make("span", String(index + 1).padStart(2, "0")), symbol("current"), label, make("time", clock(mark.t)));
    return b;
  }

  function markCurrent(index) {
    const old = cards.querySelector("[aria-current]"), current = cards.querySelector('[data-chapter="' + index + '"]');
    if (old === current) return;
    old?.removeAttribute("aria-current");
    current?.setAttribute("aria-current", "true");
  }

  function centre() {
    const active = cards.querySelector("[aria-current]");
    if (active) cards.scrollTop += active.getBoundingClientRect().top - cards.getBoundingClientRect().top - (cards.clientHeight - active.offsetHeight) / 2;
  }

  function deal() {
    const { track, list, chapter, past } = hand;
    const query = words.value.trim(), searching = !!query;
    const mix = list.length ? track.id : "";
    const changed = mix !== mixId;
    if (changed) {
      mixId = mix;
      showTracks = true;
      put($("mix-art"), null);
      cards.style.removeProperty("--mix-tone");
      if (mix) small(mix).then((s) => {
        if (mixId !== mix || !s) return;
        put($("mix-art"), s);
        cards.style.setProperty("--mix-tone", s.colour);
      });
    }
    const tracks = mix && showTracks;
    const next = track?.next ?? [], inList = !!track?.list;
    // Time updates never rebuild rows. Even a change of suggestions must leave a reader in place.
    const view = searching ? "search" : tracks ? "tracks" : "songs";
    const key = JSON.stringify([mix, track?.title, view, query, list, view === "tracks" ? null : [track?.id, inList, next, past]]);
    if (key === dealt) { markCurrent(chapter); return; }
    const reset = !dealt || changed || cards.dataset.view !== view || cards.dataset.query !== query;
    $("online").hidden = !searching;
    $("mix").hidden = !mix || searching;
    if (mix) {
      $("mix-name").textContent = tidyTitle(track.title, track.author).title || "This mix";
      $("mix-name").title = track.title;
      $("mix-count").textContent = list.length + (list.length === 1 ? " track" : " tracks") + (tracks ? "" : " in this mix");
      switchList.querySelector("use").setAttribute("href", tracks ? "#i-deck" : "#i-tracks");
      switchList.lastElementChild.textContent = tracks ? "Up next & history" : "Tracks";
      switchList.title = tracks ? "Up next and recently played" : "Back to this mix";
    }
    cards.dataset.view = view;
    cards.dataset.query = query;
    const terms = searchWords(query).split(" ");
    const matches = (s) => {
      if (!searching) return true;
      const name = searchWords([s.title, s.author].join(" "));
      return terms[0] && terms.every((part) => name.includes(part));
    };
    seen.disconnect();
    const all = [];
    if (tracks || searching) {
      const part = make("section");
      if (searching) part.append(make("h2", "In this mix"));
      list.forEach((m, i) => { if (matches(m)) part.append(songInMix(m, i)); });
      if (part.querySelector("button")) all.push(part);
    }
    if (!tracks || searching) {
      const used = new Set([track?.id]);
      const positions = new Map(past.map((s) => [s.id, s.resume]));
      let i = 0;
      const group = (name, songs, recent) => {
        const part = make("section"), heading = make("h2", name);
        part.append(heading);
        if (!recent && !searching) decorate?.(heading);
        for (const s of songs) {
          if ((used.has(s.id) && (recent || !s.list)) || !matches(s)) continue;
          used.add(s.id);
          const row=sleeve(s, positions.get(s.id), i++);
          if (!recent && !searching) decorate?.(heading,row,s);
          part.append(row);
        }
        const canClear = recent && !searching && songs.length;
        if (part.childElementCount === 1 && !canClear && !heading.querySelector(".qe")) return;
        if (canClear) {
          if (part.childElementCount === 1) heading.textContent = "Listening history";
          const clear = make("button", "Clear");
          clear.dataset.cmd = "forget";
          clear.title = "Clear recent songs and their saved positions";
          heading.append(clear);
        }
        all.push(part);
      };
      group(inList ? "Up next" : "Up next and suggested", next, false);
      group("Recently played", past, true);
    }
    if (!all.length) {
      const empty = make("p");
      empty.append(make("b", searching ? "No matches in the deck" : "Your deck is empty"),
        make("span", searching ? "Press Enter to search YouTube." : "Search above or paste a YouTube link."));
      all.push(empty);
    }
    const old = document.activeElement, y = cards.scrollTop;
    const focused = cards.contains(old);
    cards.replaceChildren(...all);
    dealt = key;
    markCurrent(chapter);
    cards.scrollTop = reset ? 0 : y;
    if (reset && tracks && !searching) centre();
    if (focused) {
      const restore = Array.from(cards.querySelectorAll("button")).find((b) =>
        (old.song && old.song.id === b.song?.id) || ["chapter", "resume", "cmd"].some((k) => old.dataset[k] && old.dataset[k] === b.dataset[k]));
      (restore ?? words).focus({ preventScroll: true });
    }
  }

  function walk(by) {
    const rows = [words, ...cards.querySelectorAll(row)];
    let i = rows.indexOf(document.activeElement);
    if (i <= 0 && by > 0 && !words.value.trim()) {
      const here = rows.findIndex((b) => b.hasAttribute("aria-current"));
      if (here > 0) i = here - 1;
    }
    const b = rows[Math.max(0, Math.min(rows.length - 1, Math.max(i, 0) + by))];
    b.focus({ preventScroll: true });
    if (b !== words) (b.closest(".record") ?? b).scrollIntoView({ block: "nearest" });
  }

  words.addEventListener("input", () => { if (hand) deal(); });
  switchList.addEventListener("click", () => { showTracks = !showTracks; deal(); words.focus(); });
  return {
    show(track, list, chapter, past) { hand = { track, list, chapter, past }; deal(); },
    current(chapter) { if (hand) { hand.chapter = chapter; markCurrent(chapter); } },
    locate() {
      words.value = "";
      showTracks = true;
      deal();
      centre();
      words.focus();
    },
    walk,
    close() {
      hand = dealt = mixId = null;
      delete cards.dataset.query;
      words.value = "";
      seen.disconnect();
      setTimeout(() => { if (!hand) { cards.replaceChildren(); put($("mix-art"), null); } }, 200);
    },
  };
}
