/** What the compendium browser knows about an entry, and how it searches, filters and sorts. No Foundry globals. */
import { BOOKS } from "../config.mjs?v=0.1.6";

/** One shelf for each kind of entry, in the order they are offered. `gm` shelves hold the GM's things and are drawn in plum. */
export const SHELVES = {
  origin: {}, archetype: {}, temperament: {}, talent: {}, weapon: {}, armor: {}, gear: {}, glif: {}, pattern: {}, vehicle: {}, structure: {}, injury: {},
  npc: { gm: true }, ability: { gm: true }, action: { gm: true }, hazard: { gm: true }, settlement: { gm: true },
  table: { gm: true }, scene: { gm: true }, journal: { gm: true, sort: "book" }
};
const OF_DOCUMENT = { RollTable: "table", Scene: "scene", JournalEntry: "journal", JournalEntryPage: "journal" };
export const shelfOf = (documentName, type) => OF_DOCUMENT[documentName] ?? ((type in SHELVES) ? type : null);

/** Fields a compendium's index has to hold for all of this to work. */
export const INDEX_FIELDS = {
  Item: ["source", "category", "kind", "stock", "qualities", "damage", "protection", "tier", "group", "from", "requires", "complexity", "difficulty",
    "techLevel", "scale", "coinOverride", "threatCost", "price", "truth", "rating"].map(f => `system.${f}`),
  Actor: ["source", "tier", "role", "truths", "stock", "price", "qualities", "techLevel"].map(f => `system.${f}`),
  RollTable: ["flags.dreamsandmachines.source"], Scene: ["flags.dreamsandmachines.source"], JournalEntry: ["flags.dreamsandmachines.source"]
};
/** The field that holds an entry's text. It is long, so it is read after the list is on screen. */
export const TEXT_FIELD = { Item: "system.description", Actor: "system.description", RollTable: "description" };

/** Number scales, picked by lighting hexagons. */
export const LEVELS = { tech: [0, 7], rarity: [1, 8], complexity: [1, 4], difficulty: [0, 5] };
/** Lists to pick one from. Each is offered on a shelf only when its entries differ in it. */
export const PICKS = ["category", "gearKind", "mode", "archetypeTier", "talentGroup", "from", "patternKind", "npcTier", "role", "section", "journal"];

/** Text as people type it: no case, no accents, plain quotes, no tags. */
export const fold = text => String(text ?? "").normalize("NFD").replace(/\p{M}/gu, "").replace(/[‘’]/g, "'").replace(/[“”]/g, "\"").toLowerCase();
const ENTITIES = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: "\"", "#39": "'" };
export const plain = html => String(html ?? "").replace(/@\w+\[[^\]]*\]\{([^}]*)\}/g, "$1").replace(/<[^>]+>/g, " ")
  .replace(/&(nbsp|amp|lt|gt|quot|#39);/g, (_, name) => ENTITIES[name]).replace(/\s+/g, " ").trim();

/**
 * Turn what an index or a document holds into one line of the browser.
 * @param {object} raw       name, type, system, flags and so on
 * @param {object} where     { documentName, uuid, path (folder names), origin (the compendium's title, or "" for this world), journal (a page's journal) }
 */
export function describe(raw, { documentName, uuid, path = [], origin = "", journal = "" }) {
  const shelf = shelfOf(documentName, raw.type);
  if ( !shelf ) return null;
  const s = raw.system ?? {}, source = s.source ?? raw.flags?.dreamsandmachines?.source ?? {}, stock = s.stock ?? {};
  const list = v => Array.isArray(v) ? v : [];
  const damage = shelf === "weapon" ? list(s.damage) : [];
  const own = path[0] === BOOKS[source.book] ? path.slice(1) : path;
  const picks = {
    category: s.category, gearKind: shelf === "gear" && s.kind, mode: [...new Set(damage.map(d => d.mode))], archetypeTier: shelf === "archetype" && s.tier,
    talentGroup: shelf === "talent" && s.group, from: shelf === "talent" && s.from, patternKind: shelf === "pattern" && s.kind, npcTier: shelf === "npc" && s.tier, role: shelf === "npc" && s.role,
    section: (SHELVES[shelf].gm || (shelf === "pattern")) && own.at(-1), journal
  };
  for ( const key of PICKS ) picks[key] = [picks[key]].flat().filter(Boolean);
  // Coin and S-Cards are counted alike: a Conduit pays in one and everyone else in the other.
  const coin = shelf === "structure" ? (s.coinOverride ?? 3 * (s.techLevel ?? 0)) : (stock.coin ?? s.price?.coin ?? null);
  const scards = stock.scards ?? s.price?.scards ?? null;
  return {
    uuid, documentName, shelf, name: raw.name, img: raw.thumb || raw.img || "", gm: !!SHELVES[shelf].gm, world: !origin, origin,
    copyOf: raw._stats?.compendiumSource ?? null,
    book: source.book || "", page: String(source.page ?? ""),
    levels: {
      tech: stock.techLevel ?? (["structure", "settlement"].includes(shelf) ? s.techLevel : null) ?? null, rarity: stock.rarity ?? s.price?.rarity ?? null,
      complexity: shelf === "glif" ? s.complexity ?? null : null, difficulty: shelf === "pattern" ? s.difficulty ?? null : null
    },
    price: coin ?? scards, currency: coin !== null ? "coin" : (scards !== null ? "scards" : ""),
    qualities: [...new Set([...list(s.qualities).map(q => q.key), ...damage.flatMap(d => list(d.qualities))])].filter(Boolean),
    picks, damage, protection: shelf === "armor" ? s.protection : null, threatCost: s.threatCost, requires: s.requires, truths: [s.truth, ...list(s.truths).map(t => t.text)].filter(t => typeof t === "string" && t),
    key: fold(raw.name), more: fold([...damage.map(d => d.injury), s.from, typeof s.truth === "string" ? s.truth : "", ...list(s.truths).map(t => t.text), journal].filter(Boolean).join(" ")),
    text: "", low: ""
  };
}

/** Give an entry its text, once it has been read. */
export function addText(entry, html) { entry.text = plain(html); entry.low = fold(entry.text); return entry; }

/* -------------------------------------------- */

export const emptyFilters = () => ({ shelf: "", words: "", inText: false, books: [], place: "", coin: null, levels: {}, qualities: [], picks: {} });

const split = words => fold(words).split(/\s+/).filter(Boolean);

/** Everything but the shelf's own filters: this is what the numbers on the shelves count. */
export function matchesCommon(entry, f) {
  if ( f.books.length && !f.books.includes(entry.book) ) return false;
  if ( f.place && ((f.place === "world") !== entry.world) ) return false;
  return split(f.words).every(w => entry.key.includes(w) || entry.more.includes(w) || (f.inText && entry.low.includes(w)));
}

export function matches(entry, f) {
  if ( f.shelf && (entry.shelf !== f.shelf) ) return false;
  for ( const [key, wanted] of Object.entries(f.levels) ) if ( wanted.length && !wanted.includes(entry.levels[key]) ) return false;
  if ( (f.coin !== null) && ((entry.price === null) || (entry.price > f.coin)) ) return false;
  if ( !f.qualities.every(q => entry.qualities.includes(q)) ) return false;
  for ( const [key, value] of Object.entries(f.picks) ) if ( value && !entry.picks[key].includes(value) ) return false;
  return matchesCommon(entry, f);
}

/** What a shelf can be filtered by: only things on which its entries differ. Over `everything`, only what several kinds share. */
export function offers(entries, everything = false) {
  const count = values => { const n = new Map(); for ( const v of values ) n.set(v, (n.get(v) ?? 0) + 1); return n; };
  const levels = {}, picks = {};
  for ( const key of everything ? ["tech", "rarity"] : Object.keys(LEVELS) ) {
    const n = count(entries.map(e => e.levels[key]).filter(v => v !== null));
    if ( n.size > 1 ) levels[key] = n;
  }
  for ( const key of everything ? [] : PICKS ) {
    const n = count(entries.flatMap(e => e.picks[key]));
    // A list is also worth having when it splits those that have a value from those that do not.
    if ( (n.size > 1) || (n.size && entries.some(e => !e.picks[key].length)) ) picks[key] = n;
  }
  return { levels, picks, qualities: count(entries.flatMap(e => e.qualities)), books: count(entries.map(e => e.book)), coin: count(entries.map(e => e.price).filter(p => p !== null)).size > 1 };
}

/** Drop what the shelf in view does not offer, so no filter works out of sight. */
export function trim(f, offer) {
  const keep = (from, allowed) => Object.fromEntries(Object.entries(from).filter(([k]) => k in allowed));
  return { ...f, levels: keep(f.levels, offer.levels), picks: Object.fromEntries(Object.entries(f.picks).filter(([k, v]) => offer.picks[k]?.has(v))), qualities: f.qualities.filter(q => offer.qualities.has(q)), coin: offer.coin ? f.coin : null };
}

export const anyFilter = f => !!(f.words || f.books.length || f.place || (f.coin !== null) || f.qualities.length || Object.values(f.levels).some(l => l.length) || Object.values(f.picks).some(Boolean));

/** A copy in the world stands behind its original, unless only the world is asked for. */
export function withoutCopies(entries, f) {
  if ( f.place === "world" ) return entries;
  const here = new Set(entries.filter(e => !e.world).map(e => e.uuid));
  return entries.filter(e => !(e.world && here.has(e.copyOf)));
}

/* -------------------------------------------- */

const BOOK_ORDER = Object.keys(BOOKS);
const byName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }) || a.uuid.localeCompare(b.uuid);
const VALUE = {
  tech: e => e.levels.tech, rarity: e => e.levels.rarity, complexity: e => e.levels.complexity, difficulty: e => e.levels.difficulty, price: e => e.price,
  book: e => (BOOK_ORDER.includes(e.book) ? BOOK_ORDER.indexOf(e.book) : BOOK_ORDER.length) * 10000 + (parseInt(e.page) || 0)
};

/** Sort by a column. Entries without a value always come last, and pages of a journal keep the order of the book. */
export function sortEntries(entries, { by = "name", down = false } = {}) {
  const way = down ? -1 : 1, value = VALUE[by];
  if ( !value ) return entries.toSorted((a, b) => way * byName(a, b));
  return entries.toSorted((a, b) => {
    const x = value(a), y = value(b);
    if ( (x === null) || (y === null) ) return ((x === null) - (y === null)) || byName(a, b);
    return (way * (x - y)) || (by === "book" ? 0 : byName(a, b));
  });
}

/** Bring forward what is named after the search, over what only mentions it. Among every kind at once, pages of the books come after things. */
export function nearestFirst(entries, f) {
  const words = split(f.words), rank = e => (words.every(w => e.key.includes(w)) ? 0 : 2) + ((!f.shelf && (e.shelf === "journal")) ? 1 : 0);
  return entries.map(e => [rank(e), e]).sort((a, b) => a[0] - b[0]).map(([, e]) => e);
}

/** The words around the first hit in an entry's text, when its name alone does not explain why it was found. */
export function snippet(entry, words, around = 46) {
  const missing = split(words).find(w => !entry.key.includes(w) && !entry.more.includes(w));
  if ( !missing ) return "";
  // Folding can change a text's length, so look for the place in the original as well.
  let at = entry.text.toLowerCase().indexOf(missing);
  if ( at < 0 ) at = entry.low.indexOf(missing);
  if ( at < 0 ) return "";
  let from = Math.max(0, at - around), to = Math.min(entry.text.length, at + missing.length + around);
  if ( from ) from = entry.text.indexOf(" ", from) + 1;
  if ( to < entry.text.length ) to = Math.max(entry.text.lastIndexOf(" ", to), at + missing.length);
  return `${from ? "…" : ""}${entry.text.slice(Math.min(from, at), to)}${to < entry.text.length ? "…" : ""}`;
}
