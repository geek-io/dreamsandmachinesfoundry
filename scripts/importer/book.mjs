/** A whole book, ready for the parsers: pages in blocks, cut into sections by their headings. Free of Foundry. */
import { ends, glue, key, mend, plain, readBlocks } from "./layout.mjs?v=0.1.7";
import { slug, Speller, titleCase } from "./text.mjs?v=0.1.7";

/** The books this game has, by their titles. Any other book gets a code of its own. */
export const BOOKS = {
  PG: { name: "Player's Guide", match: /player.?s guide/i },
  GM: { name: "Gamemaster's Guide", match: /gamem?a?s?ters?.?s?.? guide/i },
  EV: { name: "Emerta Valo", match: /emerta.?valo/i },
  BS: { name: "Broken Steppes", match: /broken steppes/i },
  EC: { name: "Echoes of an Ancient Enemy", match: /echoes of an ancient/i }
};

/** Which book this is: by its file name, by the title written inside the file, or else by the title it repeats most on its first pages. */
export function whichBook(title, pages) {
  const [first, ...more] = [title].flat(), file = String(first ?? "").replace(/\.[a-z0-9]{2,5}$/i, "").replace(/[_+]+/g, " ").trim();
  for ( const [code, b] of Object.entries(BOOKS) ) if ( (file.toUpperCase() === code) || [file, ...more].some(t => b.match.test(t ?? "")) ) return { code, name: b.name, known: true };
  // Another book's title may be mentioned, so a title only counts among few pages when it stands in a heading.
  const front = pages.slice(0, 12).flatMap(p => p.blocks ?? []).filter(b => b.kind === "head").map(b => b.text).join(" ¶ ");
  const hits = Object.entries(BOOKS).map(([code, b]) => [code, (front.match(new RegExp(b.match.source, "gi")) ?? []).length]).filter(h => h[1]).sort((a, b) => b[1] - a[1]);
  if ( hits.length ) return { code: hits[0][0], name: BOOKS[hits[0][0]].name, known: true };
  const words = file.replace(/-+/g, " "), name = titleCase(words === words.toLowerCase() ? words.toUpperCase() : words) || "My book";
  return { code: (name.match(/\b[\p{L}\d]/gu) ?? ["X"]).join("").slice(0, 4).toUpperCase() || "X", name, known: false };
}

/**
 * @param {object[]} pages  what a reader made: [{ n, w, h, runs }]
 * @param {object} about    { title, code, name, first }  `first` is the printed number of the first page, when known
 */
export function openBook(pages, about = {}) {
  const read = pages.map(readBlocks);
  read.forEach((p, i) => { p.photo = pages[i].photo; });
  const which = about.code ? { code: about.code, name: about.name ?? BOOKS[about.code]?.name ?? about.code, known: about.code in BOOKS } : whichBook(about.title, read);
  // The printed page number is a steady step away from the page's place in the file.
  const steps = new Map();
  for ( const p of read ) if ( p.printed !== null ) steps.set(p.n - p.printed, (steps.get(p.n - p.printed) ?? 0) + 1);
  const [step, votes] = [...steps].sort((a, b) => b[1] - a[1])[0] ?? [0, 0];
  const steady = votes >= Math.max(3, read.length * .3);
  for ( const p of read ) p.label = steady ? Math.max(1, p.n - step) : (p.printed ?? (about.first ? about.first + p.n - 1 : p.n));
  const speller = new Speller(read.flatMap(p => p.blocks.filter(b => b.kind === "text").map(b => b.html)));
  return { ...which, pages: read, speller, sections: sections(read), label: n => read.find(p => p.n === n)?.label ?? n };
}

/**
 * Cut the pages at their headings.
 * @returns {object[]} { title, size, n, blocks, above }  `above` are the larger headings it stands under, nearest first
 */
function sections(pages) {
  const out = [];
  let open = { title: "", size: 99, n: pages[0]?.n ?? 1, blocks: [], above: [] };
  out.push(open);
  for ( const p of pages ) for ( const b of p.blocks ) {
    if ( b.kind !== "head" ) { open.blocks.push(b); continue; }
    // A heading over two lines or two pieces.
    if ( !open.blocks.length && (Math.abs(open.size - b.s) < .6) && (b.s > 15) && (open.n === p.n) && (b.y - open.y < b.s * 2.2) && (b.y > open.y) && (Math.abs(b.x - open.x) < 60) ) {
      open.title = plain(glue(open.title, b.text)); open.y = b.y; continue;
    }
    const above = [];
    for ( let q = open; q; q = q.above[0] ) if ( (q.size > b.s + .6) && (!above.length || (q.size > above.at(-1).size + .6)) && q.title ) above.push(q);
    open = { title: b.text, size: b.s, n: p.n, x: b.x, y: b.y, blocks: [], above, photo: p.photo };
    out.push(open);
  }
  out.forEach((s, i) => { s.at = i; });
  return out;
}

export const textOf = s => mend(s.blocks.filter(b => b.kind === "text").map(b => b.html));
/** The sections under a heading: up to the next heading as large, or larger. */
export function under(book, s, size = s.size - .6) {
  const out = [];
  for ( let i = s.at + 1; i < book.sections.length; i++ ) { if ( book.sections[i].size > size ) break; out.push(book.sections[i]); }
  return out;
}

/** One found entry. The writer turns it into a document. */
export function entry(book, kind, type, name, n, folder, data = {}) {
  const page = String(book.label(n)), importId = `${book.code}-${type}-${slug(name)}`;
  return { kind, type, name, page, folder, importId, notes: [], ...data };
}
/** A link that the writer fills in once it knows where the entries go. */
export const ref = (e, label = e.name) => `@REF[${e.importId}]{${label}}`;
export { ends, key, plain };
