/** From what was found to documents: which compendium, which folder, what is already there. Free of Foundry. */
import { key } from "./layout.mjs?v=0.1.9";
import { pictureFor } from "./pictures.mjs?v=0.1.9";
import { idFor, note, safe } from "./text.mjs?v=0.1.9";

/** The compendiums, by the kinds they hold. The names are those of the system's own ones. */
export const PACKS = {
  "dnm-origins": ["origin", "archetype", "temperament"], "dnm-talents": ["talent"], "dnm-equipment": ["weapon", "armor", "gear"], "dnm-glifs-patterns": ["glif", "pattern"],
  "dnm-vehicles": ["vehicle"], "dnm-structures": ["structure"], "dnm-npcs": ["npc"], "dnm-npc-parts": ["ability", "action", "injury"], "dnm-hazards": ["hazard"],
  "dnm-settlements": ["settlement"], "dnm-tables": ["table"], "dnm-rules": ["journal"]
};
export const packOf = type => Object.keys(PACKS).find(p => PACKS[p].includes(type)) ?? null;
/** The order the review lists them in. */
export const KINDS = ["character", ...Object.values(PACKS).flat()];

/** A name without what printings differ in: "Adventure 2: The Dream City" is "Dream City". */
const bare = name => key(String(name).replace(/^(part|act|adventure|chapter)\s+[\divx]+\s*:\s*/i, "")).replace(/^the/, "").replace(/s$/, "");
const nameKey = (type, book, name) => `${type}|${book}|${bare(name)}`;
const rollKey = (book, page, formula) => `table|${book}|${page}|${formula}`;

/**
 * What the compendiums and the world hold already.
 * @param {object[]} held  { uuid, id, type, name, book, page, importId, formula, place, where }
 */
export class Held {
  #ids = new Map();
  #names = new Map();
  constructor(held) {
    const put = (map, k, h) => { if ( !map.has(k) ) map.set(k, []); map.get(k).push(h); };
    for ( const h of held ) {
      if ( h.importId ) put(this.#ids, h.importId, h);
      put(this.#names, nameKey(h.type, h.book ?? "", h.name), h);
      put(this.#names, nameKey(h.type, "*", h.name), h);
      if ( h.type === "table" && h.page ) put(this.#names, rollKey(h.book, h.page, h.formula), h);
    }
  }

  /** Where an entry already is: at the place it would go to, if it is there, else anywhere. */
  find(entry, book, place) {
    const list = [
      ...(this.#ids.get(entry.importId) ?? []).filter(h => h.type === entry.type), ...(this.#names.get(nameKey(entry.type, book, entry.name)) ?? []),
      ...(entry.type === "table" ? this.#names.get(rollKey(book, entry.page, entry.formula)) ?? [] : [])
    ];
    return list.find(h => h.place === place) ?? list[0] ?? null;
  }

  /** Something by its name alone, whichever book it is from. */
  named(types, name) { return types.map(t => this.#names.get(nameKey(t, "*", name))?.[0]).find(h => h) ?? null; }
}

/**
 * Mark what is new and what is there already. New things are ticked.
 * @returns {object[]}  { entry, book, state: "new"|"here"|"elsewhere", held, like, on }
 */
export function review(entries, { code = "" } = {}, held, place) {
  return entries.map(entry => {
    const book = entry.book ?? (entry.type === "character" ? "" : code), there = held.find(entry, book, entry.type === "character" ? "world" : place);
    const state = !there ? "new" : (there.place === (entry.type === "character" ? "world" : place)) ? "here" : "elsewhere";
    // Another book may have something by the same name. It is new, but worth knowing.
    const like = there || (entry.kind === "JournalEntry") ? null : held.named([entry.type], entry.name);
    return { entry, book, state, held: there, like, on: state === "new" };
  });
}

/** The folders of an entry, from the top. In the world, kinds share a tab, so each gets a folder. */
export function pathOf(entry, bookName, { kindName = "", depth = 4 } = {}) {
  const own = entry.folder.filter(Boolean), kind = kindName && (own[0] !== kindName) ? [kindName] : [];
  return [...(bookName ? [bookName] : []), ...(entry.type === "character" ? own : [...kind, ...own])].slice(0, depth);
}

/* -------------------------------------------- */
/*  Documents                                   */
/* -------------------------------------------- */

const REF = /@REF\[([^\]]+)\](?:\{([^}]*)\})?/g;
/** Links to entries that came along or were there become real; the rest become plain words. */
export const linked = (html, uuidOf) => String(html ?? "").replace(REF, (all, id, label) => {
  const uuid = uuidOf(id);
  return uuid ? `@UUID[${uuid}]${label ? `{${label}}` : ""}` : (label ?? "");
});
const refIn = (text, uuidOf) => { const id = String(text ?? "").match(/@REF\[([^\]]+)\]/)?.[1]; return id ? uuidOf(id) ?? "" : text ?? ""; };

/** Every text in a system object with its links made real. A field that is nothing but a link keeps only the address. */
function resolve(value, uuidOf) {
  if ( typeof value === "string" ) return /^@REF\[[^\]]+\]$/.test(value) ? refIn(value, uuidOf) : value.includes("@REF[") ? linked(value, uuidOf) : value;
  if ( Array.isArray(value) ) return value.map(v => resolve(v, uuidOf));
  if ( value && (typeof value === "object") ) return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, resolve(v, uuidOf)]));
  return value;
}

const FLAG = "dreamsandmachines";
const flagged = flags => flags?.waker ? { [FLAG]: { waker: flags.waker } } : {};

/**
 * The document an entry becomes.
 * @param {object} row      from review
 * @param {object} how      { id, uuidOf, icon(name, type) }  `icon` gives the path of a picture
 */
export function toDocument({ entry, book }, { id, uuidOf, icon }) {
  const img = (type, name) => icon(pictureFor(type, name), type), source = { book, page: entry.page, importId: entry.importId };
  if ( entry.doc ) return fromRaw(entry, source, id);
  const doc = { _id: id, name: entry.name };
  if ( entry.kind === "JournalEntry" ) return {
    ...doc, flags: { [FLAG]: { source } },
    pages: entry.pages.map((p, i) => ({
      _id: idFor(entry.importId, "page", i), name: p.name, type: "text", sort: (i + 1) * 1000, title: { show: true, level: Math.min(3, Math.max(1, p.level)) },
      text: { format: 1, content: linked(p.html, uuidOf) }, flags: { [FLAG]: { source: { book, page: p.page } } }
    }))
  };
  if ( entry.kind === "RollTable" ) return {
    ...doc, img: img("table", entry.name), description: linked(entry.description, uuidOf), formula: entry.formula, replacement: true, flags: { [FLAG]: { source } },
    results: entry.results.map((r, i) => {
      const uuid = refIn(r.link, uuidOf);
      return { _id: idFor(entry.importId, "result", i), type: uuid ? "document" : "text", name: r.name ?? "", description: linked(r.description, uuidOf), range: r.range, weight: r.range[1] - r.range[0] + 1, ...(uuid ? { documentUuid: uuid } : {}) };
    })
  };
  const system = resolve(entry.system, uuidOf);
  if ( entry.type !== "character" ) system.source = source;
  Object.assign(doc, { type: entry.type, img: img(entry.type, entry.name), system });
  if ( entry.kind === "Item" ) return { ...doc, flags: flagged(entry.flags) };
  if ( entry.notes.length ) system.gmNotes = `${system.gmNotes ?? ""}${note(...entry.notes)}`;
  return {
    ...doc,
    items: (entry.items ?? []).map((i, n) => ({
      _id: idFor(entry.importId, "item", i.type, i.name, n), name: i.name, type: i.type, img: img(i.type, i.name), sort: (n + 1) * 100, system: { ...resolve(i.system, uuidOf), source: { book, page: entry.page, importId: "" } }, flags: flagged(i.flags)
    })),
    ...(entry.type === "character" ? {} : { prototypeToken: { name: entry.name, texture: { src: doc.img }, actorLink: entry.type !== "npc", disposition: entry.type !== "npc" ? 1 : (entry.folder.at(-1) === "People") && !/hostile|bandit/i.test(entry.name) ? 0 : -1 } })
  };
}

/** A document that was exported from Foundry stays as it is, but for where it lies and the note where it came from. */
function fromRaw(entry, source, id) {
  const doc = { ...structuredClone(entry.doc), _id: id };
  if ( ["Item", "Actor"].includes(entry.kind) ) { if ( entry.type !== "character" ) doc.system = { ...doc.system, source: { ...source, ...doc.system?.source, importId: entry.importId } }; }
  else doc.flags = { ...doc.flags, [FLAG]: { ...doc.flags?.[FLAG], source: { ...source, ...doc.flags?.[FLAG]?.source, importId: entry.importId } } };
  return doc;
}

/* -------------------------------------------- */
/*  Character sheets                            */
/* -------------------------------------------- */

/** What a printed sheet names but no compendium holds becomes a simple item with that name. */
export function simpleItem(want) {
  const c = want.cells ?? {}, text = [want.text, ...Object.entries(c).filter(([k, v]) => v && (k !== "name")).map(([k, v]) => `${k[0].toUpperCase()}${k.slice(1)}: ${v}`)].filter(Boolean);
  const injury = String(c.damage ?? "").match(/^(.*?)\s*(\d+)/), system = { description: text.map(t => `<p>${safe(t)}</p>`).join("") };
  if ( want.type === "weapon" ) Object.assign(system, { damage: [{ mode: /range/i.test(Object.values(c).join(" ")) ? "ranged" : "melee", injury: injury?.[1] ?? "", rating: Number(injury?.[2] ?? 1) }] });
  if ( want.type === "injury" ) system.rating = want.rating ?? 1;
  if ( want.type === "gear" ) system.stock = { quantity: want.quantity ?? 1 };
  if ( want.type === "talent" ) system.group = "general";
  return { name: want.name, type: want.type, system };
}
/** Kinds a line on a sheet may turn out to be. */
export const WANTED = { weapon: ["weapon"], gear: ["gear", "armor", "weapon"], talent: ["talent"], origin: ["origin"], archetype: ["archetype"], temperament: ["temperament"], injury: ["injury"] };

/* -------------------------------------------- */
/*  Numbers to look over                        */
/* -------------------------------------------- */

const stock = [["stock.techLevel", "Field.techLevel"], ["stock.rarity", "Field.rarity"], ["stock.coin", "Field.coin"]], shield = [["protection.value", "Field.protection"], ["protection.breaker", "Field.protectionBreaker"]];
const scores = ["might", "quickness", "insight", "resolve"].map(k => [`attributes.${k}.value`, `Attribute.${k}`]), trained = ["move", "fight", "sneak", "talk", "operate", "study", "survive"].map(k => [`skills.${k}.value`, `Skill.${k}`]);
const NUMBERS = {
  weapon: stock, armor: [...shield, ...stock], gear: stock, vehicle: [["speed", "Field.speed"], ["scale", "Field.scale"], ...shield, ["passengers", "Field.passengers"], ...stock],
  glif: [["complexity", "Field.complexity"]], pattern: [["difficulty", "Field.difficulty"], ["atoma", "Field.atoma"]], hazard: [["threatCost", "Field.threatCost"]],
  structure: [["techLevel", "Field.structureTech"], ["scale", "Field.scale"], ["rpCost", "Field.rpCost"], ["coinCost", "Field.coinCost"]], character: [...scores, ...trained],
  npc: s => [
    ...(s.tier === "normal" ? [["primary.attributeValue", "Importer.primaryAttribute"], ["primary.skillValue", "Importer.primarySkill"], ["default.attributeValue", "Importer.defaultAttribute"], ["default.skillValue", "Importer.defaultSkill"]] : [...scores, ...trained]),
    ["injuriesToDefeat.max", "Field.injuriesMax"], ["personalThreat.max", "Field.personalThreat"], ...shield
  ]
};
const at = (o, path) => path.split(".").reduce((v, k) => v?.[k], o);

/** The numbers of an entry that a reader may want to correct before it is written: { path, label, value }. */
export function numbersOf({ type, system, doc }) {
  if ( doc || !system ) return [];
  const list = NUMBERS[type] ?? [], damage = (system.damage ?? []).map((d, i) => [`damage.${i}.rating`, "Importer.damage"]);
  return [...damage, ...(typeof list === "function" ? list(system) : list)].map(([path, label]) => ({ path, label, value: at(system, path) ?? null }));
}
export function setNumber(entry, path, value) {
  const parts = path.split("."), last = parts.pop(), host = parts.reduce((o, k) => o[k] ??= {}, entry.system);
  host[last] = value;
  // Personal Threat starts full.
  if ( parts[0] === "personalThreat" ) host.value = value;
}
