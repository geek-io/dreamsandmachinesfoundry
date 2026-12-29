/** Everything the importer can find in one book or file. Free of Foundry, so it runs in tests. */
import { openBook } from "./book.mjs?v=0.1.6";
import { readCast } from "./cards.mjs?v=0.1.6";
import { readEquipment } from "./equipment.mjs?v=0.1.6";
import { readJournal } from "./journal.mjs?v=0.1.6";
import { key } from "./layout.mjs?v=0.1.6";
import { pagesFromText } from "./plain-text.mjs?v=0.1.6";
import { readSheets } from "./sheet.mjs?v=0.1.6";
import { readPeople } from "./people.mjs?v=0.1.6";
import { readWorld } from "./world.mjs?v=0.1.6";

/** Parsers must not stop each other: one that fails leaves a warning and the rest goes on. */
function attempt(warnings, what, run) {
  try { return run() ?? []; }
  catch ( err ) { warnings.push({ what, message: err.message }); return []; }
}

/**
 * @param {object[]} pages  what a reader made of a file
 * @param {object} about    { title, code, name, first }
 * @returns {{ book: object, entries: object[], warnings: object[] }}
 */
export function readBook(pages, about = {}) {
  const warnings = [];
  let sheets = { entries: [], used: new Set() };
  attempt(warnings, "sheet", () => { sheets = readSheets(pages); });
  // Only character sheets: there is no book to read.
  if ( sheets.used.size === pages.length ) return { book: { code: "", name: "", known: false, pages: pages.length }, entries: sheets.entries, warnings };
  const book = openBook(pages.filter(p => !sheets.used.has(p.n)), about);
  const equipment = attempt(warnings, "equipment", () => readEquipment(book));
  const people = attempt(warnings, "people", () => readPeople(book, { equipment }));
  const cast = attempt(warnings, "cast", () => readCast(book, { equipment }));
  const world = attempt(warnings, "world", () => readWorld(book, { equipment }));
  const actors = new Map(cast.filter(e => e.kind === "Actor").map(e => [bare(e.name), e]));
  // A price list names mounts and vehicles too: their price goes on the card, not into an item of the same name.
  const goods = equipment.filter(e => {
    const actor = actors.get(bare(e.name));
    if ( !actor || (e.type !== "gear") ) return true;
    const stock = actor.system.stock;
    if ( stock ) for ( const k of ["coin", "rarity"] ) stock[k] ??= e.system.stock?.[k] ?? null;
    return false;
  });
  const entries = unique([...people, ...goods, ...cast, ...world]);
  entries.push(...attempt(warnings, "journal", () => readJournal(book, entries)));
  entries.push(...sheets.entries);
  return { book: { code: book.code, name: book.name, known: book.known, pages: pages.length }, entries, warnings };
}

/** Text that was pasted or came from a file. */
export const readText = (text, about = {}) => readBook(pagesFromText(text), about);
const bare = name => key(name).replace(/s$/, "");

/** The same thing printed twice, such as in a chapter and in the quick reference, comes in once. */
function unique(entries) {
  const seen = new Map();
  for ( const e of entries ) {
    const old = seen.get(e.importId);
    if ( !old ) { seen.set(e.importId, e); continue; }
    if ( JSON.stringify(e.system ?? e.results ?? "").length > JSON.stringify(old.system ?? old.results ?? "").length ) seen.set(e.importId, { ...e, page: old.page });
  }
  return [...seen.values()];
}
