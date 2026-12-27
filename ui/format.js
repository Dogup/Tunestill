export function clock(s) {
  s = Math.max(0, Math.floor(Number.isFinite(s) ? s : 0));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${r}` : `${m}:${r}`;
}

const LABEL = /\s*[([](?:official|resmi|lyric|lyrics|audio|video|music video|clip|klip|hd|4k|remaster(?:ed)?)[^)\]]*[)\]]/giu;
// Where and how it was recorded: worth knowing, but not part of the name.
const REMARK = /\s*[([]([^)\]]*(?:(?<!\p{L})(?:live|canlı|konser|concert|session|sessions|festival|remix|cover|akustik|acoustic|unplugged|demo|version|versiyon|edit|performans)(?!\p{L})|(?<!\d)(?:19|20)\d\d(?!\d))[^)\]]*)[)\]]\s*$/iu;

/** YouTube titles repeat the artist and carry labels nobody needs in a small window. */
export function tidyTitle(title, author) {
  let t = title.replace(LABEL, "").replace(/\s{2,}/g, " ").trim(), remark = "";
  const note = t.match(REMARK);
  if (note && note.index > 0) { remark = note[1].trim(); t = t.slice(0, note.index).trim(); }
  const who = author.replace(/\s*-\s*Topic$|VEVO$/u, "").trim();
  const cut = t.match(/^(.{1,60}?)\s+[-–—|]\s+(.+)$/u);
  if (cut) return { title: cut[2].trim(), author: cut[1].trim(), remark };
  return { title: t || title, author: who, remark };
}

/** The chapter of a mix that is playing at this second, or -1. */
export const chapterAt = (marks, t) => marks.findLastIndex((m) => m.t <= t);

/** Fold accents, dotted and dotless I, and punctuation on either side of a search. */
export function searchWords(text) {
  return text.normalize("NFD").toLowerCase().replace(/\p{M}/gu, "").replace(/ı/g, "i")
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}
