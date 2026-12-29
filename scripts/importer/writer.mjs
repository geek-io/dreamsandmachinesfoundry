/** Puts reviewed entries into compendiums or into this world. The only part of the importer that writes. */
import { BOOKS, SYSTEM_ID, iconFor } from "../config.mjs?v=0.1.7";
import { loc } from "../util.mjs?v=0.1.7";
import { Held, PACKS, WANTED, packOf, pathOf, simpleItem, toDocument } from "./plan.mjs?v=0.1.7";
import { idFor } from "./text.mjs?v=0.1.7";

/** Where things can go: compendiums of this world, the system's own ones, or the sidebar's tabs. */
export const PLACES = ["packs", "system", "world"];
const TYPES = { Item: () => game.items, Actor: () => game.actors, RollTable: () => game.tables, JournalEntry: () => game.journal };
const FIELDS = { Item: ["system.source"], Actor: ["system.source"], RollTable: [`flags.${SYSTEM_ID}.source`, "formula"], JournalEntry: [`flags.${SYSTEM_ID}.source`] };
const BATCH = 50;

const placeOf = pack => (pack.metadata.packageType === "world") && (pack.metadata.name in PACKS) ? "packs" : (pack.metadata.packageName === SYSTEM_ID) ? "system" : pack.collection;
const note = (raw, documentName, uuid, place, where) => {
  const s = raw.system?.source ?? raw.flags?.[SYSTEM_ID]?.source ?? {};
  return { uuid, id: raw._id, type: documentName === "RollTable" ? "table" : documentName === "JournalEntry" ? "journal" : raw.type, name: raw.name, book: s.book ?? "", page: String(s.page ?? ""), importId: s.importId ?? "", formula: raw.formula, place, where };
};

/** Everything the compendiums and this world hold, to tell what is new. */
export async function readHeld() {
  const out = [];
  await Promise.all(game.packs.filter(p => p.documentName in TYPES).map(async pack => {
    try { for ( const raw of await pack.getIndex({ fields: FIELDS[pack.documentName] }) ) out.push(note(raw, pack.documentName, raw.uuid ?? pack.getUuid(raw._id), placeOf(pack), pack.title)); }
    catch ( err ) { console.warn(`Dreams and Machines | could not read ${pack.collection}`, err); }
  }));
  for ( const [documentName, collection] of Object.entries(TYPES) ) for ( const doc of collection() ) out.push(note(doc._source, documentName, doc.uuid, "world", loc("Browser.world")));
  return new Held(out);
}

/* -------------------------------------------- */
/*  Compendiums and folders                     */
/* -------------------------------------------- */

const systemPack = name => game.packs.get(`${SYSTEM_ID}.${name}`);

/** The compendium for a kind. One of this world is made when it is first needed, with the label and the readers of the system's own. */
async function packFor(name, place) {
  if ( place === "system" ) return systemPack(name);
  const there = game.packs.get(`world.${name}`);
  if ( there ) return there;
  const model = systemPack(name).metadata, pack = await foundry.documents.collections.CompendiumCollection.createCompendium({ name, label: model.label, type: model.type });
  let shelf = game.folders.find(f => (f.type === "Compendium") && f.getFlag(SYSTEM_ID, "imported"));
  shelf ??= await foundry.documents.Folder.implementation.create({ name: loc("Importer.folder"), type: "Compendium", sorting: "a", flags: { [SYSTEM_ID]: { imported: true } } });
  await pack.configure({ ownership: model.ownership, folder: shelf.id });
  return pack;
}

/** Folder ids by path, made where they are missing. */
class Folders {
  #known = new Map();
  constructor(documentName, pack) {
    this.type = documentName;
    this.pack = pack;
    this.all = pack ? pack.folders : game.folders.filter(f => f.type === documentName);
  }
  async at(path) {
    let parent = null, at = "";
    for ( const name of path ) {
      at += `/${name}`;
      if ( !this.#known.has(at) ) {
        const there = this.all.find(f => (f.name === name) && ((f._source.folder ?? null) === parent));
        this.#known.set(at, there?.id ?? (await foundry.documents.Folder.implementation.create({ name, type: this.type, folder: parent, sorting: "a" }, { pack: this.pack?.collection })).id);
      }
      parent = this.#known.get(at);
    }
    return parent;
  }
}

/* -------------------------------------------- */
/*  Writing                                     */
/* -------------------------------------------- */

/** Codes of books that are not among the game's own, so that the browser can name them. */
async function nameBook({ code, name }) {
  if ( !code || (code in BOOKS) ) return;
  const books = game.settings.get(SYSTEM_ID, "books");
  if ( books[code] !== name ) await game.settings.set(SYSTEM_ID, "books", { ...books, [code]: name });
}

/**
 * @param {object[]} books     { code, name, rows }  rows as review made them; the ones that are on get written
 * @param {object} options     { place, held, step(done, total) }
 * @returns {Promise<{ made: number, replaced: number, failed: object[], simple: string[], filed: boolean, characters: string[] }>}
 */
export async function write(books, { place, held, step = () => {} }) {
  const out = { made: 0, replaced: 0, failed: [], simple: [], filed: false, characters: [] };
  const all = books.flatMap(b => b.rows.filter(r => r.on).map(r => ({ ...r, bookName: b.name }))), things = all.filter(r => r.entry.type !== "character"), people = all.filter(r => r.entry.type === "character");
  let done = 0;
  step(0, all.length);
  for ( const b of books ) if ( b.rows.some(r => r.on && r.book === b.code) ) await nameBook(b);

  // Every address is known before anything is written, because entries link to each other.
  const uuids = new Map(), stacks = new Map();
  for ( const row of things ) {
    const pack = place === "world" ? null : await packFor(packOf(row.entry.type), place), documentName = row.entry.kind, where = pack?.collection ?? documentName;
    if ( !stacks.has(where) ) stacks.set(where, { pack, documentName, rows: [], taken: new Set() });
    const stack = stacks.get(where), known = row.state === "here" ? row.held.id : null;
    row.id = known ?? idFor(row.entry.importId);
    // Two of the same name in one book each keep a place of their own.
    for ( let n = 2; stack.taken.has(row.id); n++ ) row.id = idFor(row.entry.importId, n);
    stack.taken.add(row.id);
    stack.rows.push(row);
    uuids.set(row.entry.importId, foundry.utils.buildUuid({ documentName, id: row.id, pack: pack?.collection }));
  }
  for ( const b of books ) for ( const r of b.rows ) if ( !uuids.has(r.entry.importId) && r.held ) uuids.set(r.entry.importId, r.held.uuid);
  const uuidOf = id => uuids.get(id) ?? null, icon = (name, type) => name ? `systems/${SYSTEM_ID}/assets/icons/${name}.svg` : iconFor(type);

  for ( const { pack, documentName, rows } of stacks.values() ) {
    const cls = foundry.utils.getDocumentClass(documentName), locked = pack?.locked, folders = new Folders(documentName, pack), collection = pack ?? TYPES[documentName]();
    if ( locked ) await pack.configure({ locked: false });
    try {
      for ( let i = 0; i < rows.length; i += BATCH ) {
        const some = rows.slice(i, i + BATCH), docs = [], old = [];
        for ( const row of some ) {
          try {
            const doc = toDocument(row, { id: row.id, uuidOf, icon }), there = pack ? pack.index.get(row.id) : collection.get(row.id);
            // What is already filed somewhere stays there; what players may see stays so.
            doc.folder = there ? (pack ? there.folder : there._source.folder) ?? null : await folders.at(pathOf(row.entry, row.bookName, { kindName: pack ? "" : loc(`Browser.shelf.${row.entry.type}`) }));
            if ( there && !pack ) doc.ownership = there._source.ownership;
            new cls(foundry.utils.deepClone(doc), { pack: pack?.collection, strict: true });
            docs.push(doc);
            if ( there ) old.push(row.id);
          }
          catch ( err ) { out.failed.push({ name: row.entry.name, message: err.message }); console.error(`Dreams and Machines | could not import ${row.entry.name}`, err); }
        }
        const last = i + BATCH >= rows.length, how = { pack: pack?.collection, render: last };
        if ( old.length ) await cls.deleteDocuments(old, { ...how, render: false });
        if ( docs.length ) await cls.createDocuments(docs, { ...how, keepId: true, dnmKeepParts: true });
        out.made += docs.length - old.length;
        out.replaced += old.length;
        done += some.length;
        step(done, all.length);
      }
    }
    finally { if ( locked ) await pack.configure({ locked: true }); }
    out.filed = true;
  }

  if ( people.length ) {
    const now = things.length ? await readHeld() : held;
    for ( const row of people ) {
      try { out.characters.push((await writeCharacter(row, now, { uuidOf, icon, simple: out.simple })).name); out.made++; }
      catch ( err ) { out.failed.push({ name: row.entry.name, message: err.message }); console.error(`Dreams and Machines | could not import ${row.entry.name}`, err); }
      step(++done, all.length);
    }
  }
  return out;
}

/** A printed sheet becomes an actor in this world. What it names is taken from the compendiums, and what they lack becomes a simple item. */
async function writeCharacter(row, held, { uuidOf, icon, simple }) {
  const { entry } = row, cls = foundry.utils.getDocumentClass("Actor"), doc = toDocument(row, { id: foundry.utils.randomID(), uuidOf, icon });
  doc.items ??= [];
  for ( const want of entry.wants ?? [] ) {
    const there = held.named(WANTED[want.type], want.name), found = there && await fromUuid(there.uuid);
    const item = found ? game.items.fromCompendium(found) : simpleItem(want);
    if ( !found && !["injury"].includes(want.type) ) simple.push(want.name);
    if ( item.system.stock ) {
      if ( want.quantity ) item.system.stock.quantity = want.quantity;
      if ( ["weapon", "armor"].includes(item.type) ) item.system.stock.equipped = true;
    }
    item.sort = (doc.items.length + 1) * 100;
    delete item._id;
    delete item.folder;
    doc.items.push(item);
  }
  // The sheet prints the totals. What the items do not explain is written down as a bonus.
  if ( entry.sheet ) {
    const s = new cls(foundry.utils.deepClone(doc)).system, more = (printed, now) => printed === null ? 0 : printed - now;
    doc.system.spirit.bonus = more(entry.sheet.spirit, s.spirit.max);
    doc.system.supply.bonus = more(entry.sheet.supply, s.supply.max);
    doc.system.techLevel.bonus = more(entry.sheet.techLevel, s.techLevel.value);
  }
  doc.folder = await new Folders("Actor", null).at([loc("Importer.characters")]);
  return cls.create(doc, { keepId: true });
}
