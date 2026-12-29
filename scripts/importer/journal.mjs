/** The rest of a book as journals: one for each chapter, one page for each printed section, with links where an entry was found. */
import { entry, ref } from "./book.mjs?v=0.1.7";
import { ends, glue, key, plain, toHtml } from "./layout.mjs?v=0.1.7";
import { titleCase } from "./text.mjs?v=0.1.7";

const DROP = /^(credits|index|contents|table of contents)$/i;
/** Read a page either side: a heading at the foot of a page has its text on the next. */
const NEAR = [0, 1, -1];

/** What the entries of each page already say, as bare letters. */
function said(book, entries) {
  const at = new Map(), text = new Map();
  const words = v => typeof v === "string" ? ` ${key(plain(v))}` : Array.isArray(v) ? v.map(words).join("") : v && (typeof v === "object") ? Object.values(v).map(words).join("") : "";
  for ( const e of entries ) {
    const p = Number(e.page);
    if ( !at.has(p) ) { at.set(p, []); text.set(p, ""); }
    at.get(p).push(e);
    text.set(p, text.get(p) + words([e.name, e.system, e.items, e.results, e.description]));
  }
  const near = (map, n) => NEAR.map(d => map.get(n + d)).filter(Boolean);
  return {
    names: new Set(entries.filter(e => e.kind !== "RollTable").map(e => key(e.name.replace(/\s*\(.*$/, "")))),
    on: n => at.get(n) ?? [],
    named: (heading, n) => {
      const k = key(heading.replace(/\[.*?\]|\(TL ?\d\)|^[A-Z ]+(?:ARCHETYPE|ORIGIN):/g, "")), bare = t => t.replace(/^the(?=.{4})/, "").replace(/s$/, "");
      if ( k.length < 3 ) return null;
      return near(at, n).flat().find(e => (e.kind !== "RollTable") && (bare(key(e.name)) === bare(k))) ?? null;
    },
    has: (html, n) => {
      const k = key(plain(html).replace(/^•\s*/, ""));
      if ( k.length < 5 ) return false;
      // A paragraph over two pages begins or ends elsewhere, so either end will do.
      return near(text, n).some(t => t.includes(k.slice(0, 44)) && ((k.length < 90) || t.includes(k.slice(-40)) || t.includes(k.slice(50, 88))));
    }
  };
}

const cellHtml = list => (list ?? []).map(t => t.trim()).join("<br>");
function tableHtml(t) {
  const keys = t.columns;
  return `<table><thead><tr>${keys.map(c => `<th>${titleCase(c.label)}</th>`).join("")}</tr></thead><tbody>${t.rows.map(r => `<tr>${keys.map(c => `<td>${cellHtml(r[c.key])}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
}
const boxHtml = b => `<p>${Object.entries(b.values).map(([k, v]) => `<b>${titleCase(k.toUpperCase())}:</b> ${v}`).join(" · ")}</p>`;

export function readJournal(book, entries) {
  const known = said(book, entries), linked = new Set(), chapters = [], nice = t => titleCase(book.speller.spaced(t.replace(/\u00ad/g, ""))).replace(/[’‘]/g, "'").replace(/^((?:Adventure|Part|Chapter) \d+) (?=\w)(t?)/, (_, a, b) => `${a}: ${b.toUpperCase()}`);
  let chapter = null, page = null, drop = false, aside = null, mute = null, lastHead = null;
  const link = e => { linked.add(e.importId); return `• ${ref(e)}`; };
  const shut = () => {
    if ( aside?.list.length ) page.list.push(`<aside class="dnm-aside"><h3>${aside.title}</h3>${toHtml(aside.list)}</aside>`);
    aside = null;
  };
  const open = (title, level, n) => {
    if ( aside ) shut();
    if ( !chapter ) { chapter = { title: book.name, n, pages: [] }; chapters.push(chapter); }
    page = { title, level, n, list: [] };
    chapter.pages.push(page);
  };
  const put = html => { if ( !page ) open(book.name, 1, book.pages[0].n); (aside?.list ?? page.list).push(html); };
  for ( const p of book.pages ) {
    // The empty lines of a printed form repeat one label over and over.
    const count = new Map();
    for ( const b of p.blocks ) if ( b.kind === "text" ) count.set(b.text, (count.get(b.text) ?? 0) + 1);
    for ( const b of p.blocks ) if ( !(count.get(b.text) > 3) ) take(p, b);
  }
  shut();
  return chapters.map(c => finish(book, c, known, linked)).filter(Boolean);

  function take(p, b) {
    const n = Number(book.label(p.n));
    if ( b.kind === "head" ) {
      const text = plain(b.text), size = b.s;
      if ( !/[A-Za-z]{2}/.test(text) ) return;
      const again = lastHead && (lastHead.n === p.n) && (Math.abs(lastHead.s - size) < .6) && (b.y - lastHead.y < size * 2.4) && (b.y > lastHead.y);
      lastHead = { n: p.n, s: size, y: b.y };
      mute = null;
      if ( size >= 40 ) {
        drop = DROP.test(text);
        if ( drop || (size > 60) ) return;
        // A title over several lines.
        if ( again && chapter && !chapter.pages.some(q => q.list.length) ) { chapter.title += ` ${nice(text)}`; chapter.pages[0].title = chapter.title; return; }
        shut();
        // A first section that was read before the title of its own page comes along.
        const early = [];
        while ( chapter?.pages.length > 1 && (chapter.pages.at(-1).n === p.n) ) early.unshift(chapter.pages.pop());
        chapter = { title: nice(text), n: p.n, pages: [] };
        chapters.push(chapter);
        open(chapter.title, 1, p.n);
        chapter.pages.push(...early);
        return;
      }
      if ( size >= 20.5 ) {
        if ( DROP.test(text) ) { drop = true; return; }
        if ( size >= 28 ) drop = false;
        if ( drop ) return;
        if ( again && page && !page.list.length ) { page.title += ` ${nice(text)}`; return; }
        const hit = known.named(nice(text), n);
        open(hit?.name ?? nice(text), size >= 28 ? 1 : 2, p.n);
        if ( hit ) put(link(hit));
        return;
      }
      if ( drop ) return;
      // Numbered places of a map get a page each.
      const place = text.match(/^(\d{1,2})\s*[-–—:.]\s*([A-Z].*)$/);
      if ( place && !/^(act|adventure)\b/i.test(chapter?.title ?? "") ) { open(`${place[1]}. ${nice(place[2])}`, 2, p.n); return; }
      const hit = known.named(text, n);
      if ( hit ) { if ( !linked.has(hit.importId) || !page?.list.includes(`• ${ref(hit)}`) ) put(link(hit)); mute = hit; return; }
      if ( (size >= 19) && (size < 20.5) ) { shut(); if ( !page ) open(book.name, 1, p.n); aside = { title: nice(text), list: [], f: null }; return; }
      if ( aside && (size > 11.4) ) shut();
      put(`<h${size > 13 ? 3 : 4}>${nice(text)}</h${size > 13 ? 3 : 4}>`);
      return;
    }
    if ( drop ) return;
    if ( b.kind === "table" ) {
      // A price list of things that came in as entries.
      const names = b.rows.map(r => key(plain((r.name ?? []).join(" ")).replace(/\(.*$/, ""))).filter(Boolean);
      if ( (names.length > 1) && (names.filter(k => known.names.has(k)).length > names.length * .6) ) return;
      const tables = known.on(n).filter(e => (e.kind === "RollTable") && !linked.has(e.importId)), cells = b.rows.flatMap(r => Object.entries(r).filter(([k]) => !["roll", "tech", "rarity", "cost"].includes(k)).flatMap(([, v]) => v)).filter(t => key(plain(t)).length > 5);
      const roll = b.columns.some(c => c.key === "roll") && tables.find(e => cells.some(t => key(e.results.map(r => r.name + r.description).join(" ")).includes(key(plain(t)).slice(0, 30))));
      if ( roll ) put(link(roll));
      else if ( !cells.length || (cells.filter(t => known.has(t, n)).length < cells.length * .5) ) { if ( b.rows.length ) put(tableHtml(b)); }
      return;
    }
    if ( b.kind === "box" ) { if ( !mute ) put(boxHtml(b)); return; }
    if ( known.has(b.html, n) || (mute && /^[A-Z][\w ]{2,20}: ?.{0,20}$/.test(b.text)) ) return;
    // Page furniture and lone numbers.
    if ( !/[A-Za-z]{2}/.test(b.text) || ((b.text.length < 4) && !/\w/.test(b.text)) ) return;
    if ( aside ) { aside.f ??= b.f.replace(/-.*/, "") + Math.round(b.s); if ( aside.f !== b.f.replace(/-.*/, "") + Math.round(b.s) ) shut(); }
    const read = b.html.match(/^<i>((?:(?!<\/?i>).)*)<\/i>$/);
    put(read && (b.text.length > 60) ? `<blockquote><p>${read[1]}</p></blockquote>` : b.html);
  }

}

/** A paragraph that a side note or a page parted finds its end again. */
function rejoin(list) {
  const out = [];
  for ( const html of list ) {
    const text = plain(html), block = /^<(?:h\d|table|aside|blockquote)/.test(html);
    if ( !block && !text.startsWith("•") && /^[a-z(]/.test(text) ) {
      const i = out.findLastIndex((h, j) => (j > out.length - 5) && !/^<(?:h\d|table|aside|blockquote)/.test(h) && !ends(h) && !/^• @REF/.test(h));
      if ( i >= 0 ) { out[i] = glue(out[i], html); continue; }
    }
    out.push(html);
  }
  // A heading with nothing under it says nothing.
  return out.filter((h, i) => !/^<h[34]/.test(h) || (out[i + 1] && !(/^<h3/.test(out[i + 1]) || (/^<h4/.test(h) && /^<h4/.test(out[i + 1])))));
}

function finish(book, chapter, known, linked) {
  const last = book.pages.at(-1).n;
  let pages = chapter.pages.map((p, i) => {
    const list = rejoin(p.list), until = Math.max(p.n, (chapter.pages[i + 1]?.n ?? Math.min(p.n + 1, last + 1)) - 1);
    // Cards stand beside the text rather than under a heading of their own.
    const more = [];
    for ( let n = p.n; n <= until; n++ ) for ( const e of known.on(Number(book.label(n))) ) if ( ["Actor", "RollTable"].includes(e.kind) && !linked.has(e.importId) ) { linked.add(e.importId); more.push(`• ${ref(e)}`); }
    if ( more.length ) list.push("<h4>On these pages</h4>", ...more);
    return { name: p.title, level: p.level, page: String(book.label(p.n)), html: toHtml(list) };
  });
  // A section without text stays only as a heading over smaller ones.
  pages = pages.filter((p, i, all) => p.html || ((p.level === 1) && (all[i + 1]?.level === 2)));
  if ( !pages.length || !pages.some(p => p.html) ) return null;
  return entry(book, "JournalEntry", "journal", chapter.title, chapter.n, [], { pages });
}
