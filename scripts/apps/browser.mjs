/** The compendium browser: a lit console that searches every compendium and this world, and lays what it finds on paper. */
import { BOOKS, QUALITIES, SYSTEM_ID } from "../config.mjs?v=0.1.7";
import * as B from "../rules/browse.mjs?v=0.1.7";
import { attackParts, enrich, loc, template } from "../util.mjs?v=0.1.7";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const ID = "dnm-browser", STEP = 120;
const WORLD = { Item: () => game.items, Actor: () => game.actors, RollTable: () => game.tables, Scene: () => game.scenes, JournalEntry: () => game.journal };
const NO_PICTURE = `systems/${SYSTEM_ID}/assets/icons/scroll-unfurled.svg`;

/** Names for what the filters hold: the part of the language file each list is named in. */
const PICK_NAMES = {
  category: "Category", gearKind: "GearKind", mode: "Mode", archetypeTier: "ArchetypeTier", talentGroup: "TalentGroup", patternKind: "PatternKind", npcTier: "Tier", role: "Role"
};
const pickName = (key, value) => (PICK_NAMES[key] && game.i18n.has(`DNM.${PICK_NAMES[key]}.${value}`)) ? loc(`${PICK_NAMES[key]}.${value}`) : value;
const quality = (key, value) => Object.values(QUALITIES).some(set => key in set)
  ? { name: loc(`Quality.${key}.name`) + (value ? ` ${value}` : ""), tip: loc(`Quality.${key}.tip`) } : { name: key, tip: loc("Quality.other") };
/** Books beyond the game's own were named when they were imported. */
const bookName = code => BOOKS[code] ?? game.settings.get(SYSTEM_ID, "books")[code] ?? (code || loc("Browser.noBook"));
const price = e => e.price === null ? "" : (e.currency === "scards" ? loc("Browser.inScards", { n: e.price }) : String(e.price));

/* -------------------------------------------- */
/*  Reading                                     */
/* -------------------------------------------- */

/** What was read of each compendium, by its id. */
const packs = new Map();
const entryOf = (pack, raw, folder) => B.describe(raw, { documentName: pack.documentName, uuid: raw.uuid ?? pack.getUuid(raw._id), path: folder, origin: pack.title });

function pathOf(folder) {
  const names = [];
  for ( let f = folder; f; f = f.folder ) names.unshift(f.name);
  return names;
}

const pagesOf = (journal, place) => journal.pages.contents.toSorted((a, b) => a.sort - b.sort).map(page => {
  const source = journal.getFlag(SYSTEM_ID, "source"), from = journal._stats.compendiumSource;
  const entry = B.describe({ name: page.name, flags: { [SYSTEM_ID]: { source: page.getFlag(SYSTEM_ID, "source") ?? source } } }, { documentName: "JournalEntryPage", uuid: page.uuid, path: pathOf(journal.folder), journal: journal.name, ...place });
  if ( from ) entry.copyOf = `${from}.JournalEntryPage.${page.id}`;
  return B.addText(entry, page.text?.content);
});
const tableText = table => table.results.map(r => `${r.name ?? ""} ${r.description ?? ""}`).join(" ");

/** Only compendiums this user may look into: the GM's hold spoilers. */
const openPacks = () => game.packs.filter(p => p.visible && (p.documentName in WORLD));

async function readPack(pack) {
  const index = await pack.getIndex({ fields: B.INDEX_FIELDS[pack.documentName] });
  return { entries: index.contents.map(raw => entryOf(pack, raw, pathOf(pack.folders.get(raw.folder)))).filter(e => e), full: false };
}

/** The long part, read once the list is up: descriptions, table results and journal pages. */
async function readTexts(pack, held) {
  if ( pack.documentName === "JournalEntry" ) held.entries = (await pack.getDocuments()).sort((a, b) => a.sort - b.sort).flatMap(j => pagesOf(j, { origin: pack.title }));
  else if ( pack.documentName === "RollTable" ) {
    const tables = new Map((await pack.getDocuments()).map(t => [t.uuid, t]));
    for ( const e of held.entries ) if ( tables.has(e.uuid) ) B.addText(e, tableText(tables.get(e.uuid)));
  }
  else if ( pack.documentName in B.TEXT_FIELD ) {
    const field = B.TEXT_FIELD[pack.documentName], index = await pack.getIndex({ fields: [...B.INDEX_FIELDS[pack.documentName], field] });
    const raws = new Map(index.contents.map(raw => [raw.uuid ?? pack.getUuid(raw._id), raw]));
    for ( const e of held.entries ) B.addText(e, foundry.utils.getProperty(raws.get(e.uuid) ?? {}, field));
  }
  held.full = true;
}

function readWorld() {
  const out = [];
  for ( const [documentName, collection] of Object.entries(WORLD) ) {
    for ( const doc of collection() ) {
      if ( !doc.testUserPermission(game.user, "OBSERVER") ) continue;
      if ( documentName === "JournalEntry" ) { out.push(...pagesOf(doc, {}).filter(e => fromUuidSync(e.uuid)?.testUserPermission(game.user, "OBSERVER"))); continue; }
      const entry = B.describe(doc._source, { documentName, uuid: doc.uuid, path: pathOf(doc.folder) });
      if ( entry ) out.push(B.addText(entry, documentName === "RollTable" ? tableText(doc) : doc.system?.description));
    }
  }
  return out;
}

/* -------------------------------------------- */
/*  The card                                    */
/* -------------------------------------------- */

const named = (prefix, key) => key ? loc(`${prefix}.${key}`) : "";
const pair = p => `${p.value} / ${p.breaker}`;
const bought = s => [
  ["techLevel", s.stock.techLevel], ["rarity", s.stock.rarity],
  s.stock.foundOnly ? ["coin", loc("Browser.found"), "foundOnly"] : ["coin", s.stock.coin], ["scards", s.stock.scards],
  ["batch", s.stock.batch > 1 ? s.stock.batch : null]
];
const powered = s => ["recharge", s.power.recharge === "none" ? null : named("Recharge", s.power.recharge)];

/** The numbers on a card, by kind: the field each is named after, what it says, and another field to take the tooltip from. */
const CELLS = {
  origin: s => [["supplyKind", named("SupplyKind", s.supplyKind)], ["currency", named("Currency", s.currency)]],
  archetype: s => [["archetypeTier", named("ArchetypeTier", s.tier)], ["startCoin", s.coin || null], ["growthCost", s.growthCost]],
  temperament: s => [["fixedAttribute", named("Attribute", s.attribute)], ["bondKind", named("Bond", s.bondKind)], ["exhaustion", named("ExhaustionName", s.exhaustion)]],
  talent: s => [["group", named("TalentGroup", s.group)], ["from", s.from], ["costSpirit", s.cost.spirit || null], ["costMomentum", s.cost.momentum || null], ["costThreat", s.cost.threat || null], ["rankMax", s.ranks.max > 1 ? s.ranks.max : null], ["requiresText", s.requires]],
  weapon: s => [["category", named("Category", s.category)], ...bought(s), powered(s)],
  armor: s => [["protection", pair(s.protection)], ["category", named("Category", s.category)], ...bought(s), powered(s)],
  gear: s => [["gearKind", named("GearKind", s.kind)], ["category", named("Category", s.category)], ...bought(s), ["price", s.price], powered(s)],
  glif: s => [["complexity", s.complexity], ["combination", s.combination.join(", ")]],
  pattern: s => [["patternKind", named("PatternKind", s.kind)], ["difficulty", s.difficulty], ["atoma", s.atoma], ["attribute", named("Attribute", s.nanogram.attribute)], ["skill", named("Skill", s.nanogram.skill)], ["fragmentsNeeded", s.fragments.needed || null]],
  vehicle: s => [["speed", s.speed], ["scale", s.scale], ["protection", pair(s.protection)], ["passengers", s.passengers], ["cover", named("Cover", s.cover.type)], ...bought(s)],
  structure: s => [["structureTech", s.techLevel], ["scale", s.scale], ["rpCost", s.rpCost], ["coinCost", s.coinCost], ["buildTime", s.buildTime], ["requiresText", s.requires]],
  injury: s => [["injuryRating", s.rating]],
  npc: s => [["tier", named("Tier", s.tier)], ["role", named("Role", s.role)], ["personalThreat", s.personalThreat.max || null], ["injuriesMax", s.injuriesToDefeat.max], ["protection", (s.protection.value || s.protection.breaker) ? pair(s.protection) : null], ["coin", s.price.coin], ["scards", s.price.scards], ["rarity", s.price.rarity]],
  ability: s => [["costThreat", s.cost.threat || null], ["costMomentum", s.cost.momentum || null]],
  action: s => [["attribute", named("Attribute", s.attribute)], ["skill", named("Skill", s.skill)], ["difficulty", s.attribute ? s.difficulty : null], ["costThreat", s.cost || null]],
  hazard: s => [["threatCost", s.threatCost], ["attribute", named("Attribute", s.test.attribute)], ["skill", named("Skill", s.test.skill)], ["difficulty", s.test.attribute ? s.test.difficulty : null]],
  settlement: s => [["settlementTier", named("SettlementTier", s.tier)], ["techLevel", s.techLevel], ["settlementSpiritMax", s.spirit.max], ["rpMax", s.rp.max]]
};
const QUALITY_SET = { weapon: "weapon", armor: "armor", vehicle: "vehicle", action: "weapon" };

export async function cardOf(entry, doc) {
  const s = doc.system, journal = doc.documentName === "JournalEntryPage";
  const cells = (CELLS[entry.shelf]?.(s) ?? []).filter(([, value]) => !["", null, undefined].includes(value))
    .map(([field, value, tip = field]) => ({ label: loc(`Field.${field}`), tip: loc(`FieldTip.${tip}`), value }));
  if ( entry.shelf === "table" ) cells.push({ label: loc("Browser.dice"), tip: loc("Browser.diceTip"), value: doc.formula });
  if ( journal ) cells.push({ label: loc("Browser.pick.journal"), tip: loc("Browser.journalTip"), value: doc.parent.name });
  const set = QUALITY_SET[entry.shelf], parts = set ? attackParts({ damage: s.damage, qualities: s.qualities }, set) : {};
  const truths = [s?.truth, ...(Array.isArray(s?.truths) ? s.truths.map(t => t.text) : [])].filter(Boolean);
  const holds = (entry.documentName === "Actor") ? doc.items.contents.toSorted((a, b) => a.sort - b.sort).map(i => i.name) : [];
  return {
    ...entry, cells, damage: parts.damage, qualities: parts.qualities, truths: truths.join(", "), holds: holds.join(", "),
    large: (entry.shelf === "scene") || (doc.type === "image") ? (doc.src || entry.img) : null,
    from: entry.book ? loc(entry.page ? "Browser.bookPage" : "Browser.bookOnly", { book: bookName(entry.book), page: entry.page }) : (entry.origin || loc("Browser.world")),
    rows: entry.shelf === "table" ? await Promise.all(doc.results.contents.toSorted((a, b) => a.range[0] - b.range[0]).map(async r => ({
      on: r.range[0] === r.range[1] ? r.range[0] : `${r.range[0]}–${r.range[1]}`, name: r.name, text: await enrich(r.description, doc)
    }))) : null,
    text: await enrich(journal ? doc.text?.content : (s?.description ?? doc.description), doc)
  };
}

/* -------------------------------------------- */
/*  The window                                  */
/* -------------------------------------------- */

export class CompendiumBrowser extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: ID, classes: ["dnm", "dnm-light", "dnm-browser"], tag: "div",
    window: { title: "DNM.Browser.title", icon: "ra ra-telescope", resizable: true, contentClasses: ["dnm-finder"] },
    position: { width: 1160, height: 780 },
    actions: {
      shelf: CompendiumBrowser.#onShelf, toggle: CompendiumBrowser.#onToggle, clear: CompendiumBrowser.#onClear, sort: CompendiumBrowser.#onSort,
      choose: CompendiumBrowser.#onChoose, more: CompendiumBrowser.#onMore, open: CompendiumBrowser.#onOpen, give: CompendiumBrowser.#onGive, import: () => game.dnm.import(), copy: CompendiumBrowser.#onCopy
    }
  };

  static PARTS = {
    console: { template: template("apps/browser-console") },
    shelves: { template: template("apps/browser-shelves") },
    rail: { template: template("apps/browser-rail"), scrollable: [""] },
    list: { template: template("apps/browser-list"), scrollable: [".rows"] },
    card: { template: template("apps/browser-card"), templates: [template("parts/found-card")] }
  };

  /**
   * Open the one browser window.
   * @param {object} [filters]   what to look for, such as { shelf: "weapon", words: "bow" }. Anything left out starts empty.
   * @param {Actor} [actor]      whose sheet asked; what is chosen can be given to them
   */
  static open(filters, actor = null) {
    const app = foundry.applications.instances.get(ID) ?? new this();
    app.#actor = actor?.uuid ?? null;
    if ( filters ) { app.#filters = { ...B.emptyFilters(), ...filters }; app.#startSort(); }
    app.render({ force: true });
    return app;
  }

  /** Read again what changed, if the window is open. A compendium that changed is forgotten first. */
  static refresh = foundry.utils.debounce(() => foundry.applications.instances.get(ID)?.reload(), 400);
  static forget(pack) { packs.delete(pack.collection); this.refresh(); }

  #filters = B.emptyFilters();
  #sort = { by: "name", down: false };
  #shown = STEP;
  #actor = null;
  #chosen = null;
  #entries = [];
  #reading = false;

  /* -------------------------------------------- */
  /*  Data                                        */
  /* -------------------------------------------- */

  async #read() {
    const open = openPacks();
    await Promise.all(open.filter(p => !packs.has(p.collection)).map(async pack => {
      try { packs.set(pack.collection, await readPack(pack)); }
      catch ( err ) { console.warn(`Dreams and Machines | could not read ${pack.collection}`, err); }
    }));
    this.#gather(open);
  }

  #gather(open = openPacks()) {
    this.#entries = [...open.flatMap(p => packs.get(p.collection)?.entries ?? []), ...readWorld()];
  }

  /** Fetch the texts while the list is already in use, then show it again with them. */
  async #readTexts() {
    const waiting = openPacks().map(p => [p, packs.get(p.collection)]).filter(([, held]) => held && !held.full);
    if ( !waiting.length || this.#reading ) return;
    this.#reading = true;
    await Promise.all(waiting.map(async ([pack, held]) => {
      try { await readTexts(pack, held); }
      catch ( err ) { held.full = true; console.warn(`Dreams and Machines | could not read the texts in ${pack.collection}`, err); }
    }));
    this.#reading = false;
    this.#gather();
    if ( this.rendered ) this.render({ parts: ["shelves", "rail", "list"] });
  }

  async reload() {
    await this.#read();
    if ( !this.rendered ) return;
    await this.render({ parts: ["shelves", "rail", "list", "card"] });
    this.#readTexts();
  }

  /** Who "Give" hands things to: the sheet that opened this, else the chosen token, else the player's own character. */
  get #receiver() {
    const actor = (this.#actor && fromUuidSync(this.#actor)) || canvas?.tokens?.controlled[0]?.actor || game.user.character;
    return actor?.isOwner && !actor.pack ? actor : null;
  }

  /** @inheritDoc */
  async _prepareContext(options) {
    if ( options.isFirstRender ) await this.#read();
    const all = B.withoutCopies(this.#entries, this.#filters);
    const onShelf = all.filter(e => !this.#filters.shelf || (e.shelf === this.#filters.shelf));
    const offer = B.offers(onShelf, !this.#filters.shelf), f = this.#filters = B.trim(this.#filters, offer);
    return { root: this.id, f, all, offer, isGM: game.user.isGM, any: this.#entries.length > 0 };
  }

  /** @inheritDoc */
  async _preparePartContext(partId, context, options) {
    context = await super._preparePartContext(partId, context, options);
    const make = { shelves: this.#shelves, rail: this.#rail, list: this.#list, card: this.#card }[partId];
    return make ? { ...context, ...await make.call(this, context) } : context;
  }

  /** The number on a shelf counts what the search finds there. */
  #shelves({ all, f }) {
    const count = {}, held = new Set(all.map(e => e.shelf));
    for ( const e of all ) if ( B.matchesCommon(e, f) ) count[e.shelf] = (count[e.shelf] ?? 0) + 1;
    const shelf = key => ({ key, label: loc(`Browser.shelf.${key}`), tip: loc(`Browser.shelfTip.${key}`), n: count[key] ?? 0, on: f.shelf === key });
    const some = gm => Object.keys(B.SHELVES).filter(k => held.has(k) && (!!B.SHELVES[k].gm === gm)).map(shelf);
    const total = Object.values(count).reduce((a, b) => a + b, 0);
    return { ours: [{ key: "", label: loc("Browser.everything"), tip: loc("Browser.everythingTip"), n: total, on: !f.shelf }, ...some(false)], theirs: some(true) };
  }

  #rail({ all, f, offer }) {
    const books = [...Object.keys(BOOKS), ...[...offer.books.keys()].filter(b => b && !(b in BOOKS)).sort(), ""];
    return {
      picksFirst: !!B.SHELVES[f.shelf]?.gm,
      books: books.filter(b => offer.books.has(b)).map(b => ({ key: b, label: bookName(b), n: offer.books.get(b), on: f.books.includes(b) })),
      places: all.some(e => e.world) && all.some(e => !e.world) ? { "": loc("Browser.everywhere"), packs: loc("Browser.packs"), world: loc("Browser.world") } : null,
      levels: Object.entries(offer.levels).map(([key, n]) => ({
        key, label: loc(`Browser.level.${key}`), tip: loc(`Browser.levelTip.${key}`),
        steps: this.#steps(key, n).map(v => ({ v, on: !!f.levels[key]?.includes(v), none: !n.has(v), aria: `${loc(`Browser.level.${key}`)} ${v}` }))
      })),
      picks: Object.entries(offer.picks).map(([key, n]) => ({
        key, label: loc(`Browser.pick.${key}`), tip: loc(`Browser.pickTip.${key}`),
        options: [...n].map(([value, count]) => ({ value, label: `${pickName(key, value)} (${count})`, on: f.picks[key] === value })).sort((a, b) => key === "journal" ? 0 : a.label.localeCompare(b.label))
      })),
      qualities: [...offer.qualities.keys()].map(key => ({ key, ...quality(key), on: f.qualities.includes(key) })).sort((a, b) => a.name.localeCompare(b.name))
    };
  }

  #steps(key, n) {
    const [from, to] = B.LEVELS[key], top = Math.max(to, ...n.keys());
    return Array.from({ length: top - from + 1 }, (_, i) => from + i);
  }

  #list({ all, f, offer, any }) {
    const sorted = B.sortEntries(all.filter(e => B.matches(e, f)), this.#sort);
    const found = this.#sort.by === "name" && !this.#sort.down ? B.nearestFirst(sorted, f) : sorted, rows = found.slice(0, this.#shown);
    const elsewhere = f.shelf && !found.length ? all.filter(e => B.matchesCommon(e, f)).length : 0;
    // A number gets a column when at least a third of the shelf has one.
    const shelf = f.shelf ? all.filter(e => e.shelf === f.shelf) : [], common = value => shelf.filter(e => value(e) !== null).length * 3 >= shelf.length;
    const numbers = f.shelf ? [...Object.keys(offer.levels).filter(k => common(e => e.levels[k])), ...(offer.coin && common(e => e.price) ? ["price"] : [])] : [];
    const column = key => ({ key, label: loc(`Browser.column.${key}`), tip: loc("Browser.sortTip"), sorted: this.#sort.by === key, aria: this.#sort.by === key ? (this.#sort.down ? "descending" : "ascending") : "none", down: this.#sort.down });
    return {
      nameColumn: column("name"), columns: [...numbers, "book"].map(column), template: `minmax(0, 1fr) ${numbers.map(() => "58px").join(" ")} 74px`,
      count: loc(found.length === 1 ? "Browser.one" : "Browser.count", { n: found.length }), more: found.length > rows.length ? found.length - rows.length : 0,
      rows: rows.map(e => ({
        uuid: e.uuid, documentName: e.documentName, name: e.name, img: e.img || NO_PICTURE, gm: e.gm, on: e.uuid === this.#chosen,
        note: (f.inText && B.snippet(e, f.words)) || this.#note(e, !f.shelf),
        cells: numbers.map(key => ({ key, value: key === "price" ? price(e) : e.levels[key] ?? "" })),
        book: e.world ? loc("Browser.worldShort") : `${e.book || "–"} ${e.page}`, bookTip: e.world ? loc("Browser.worldTip") : (e.book ? loc(e.page ? "Browser.bookPage" : "Browser.bookOnly", { book: bookName(e.book), page: e.page }) : e.origin)
      })),
      nothing: !any ? loc(game.user.isGM ? "Browser.noContentGM" : "Browser.noContent") : (!found.length ? loc(elsewhere ? "Browser.elsewhere" : "Browser.nothing", { n: elsewhere }) : ""), elsewhere, canClear: any && !found.length && B.anyFilter(f), canImport: !any && game.user.isGM
    };
  }

  /** The line under a name. */
  #note(e, withShelf) {
    const p = e.picks, names = e.qualities.map(q => quality(q).name), out = withShelf ? [loc(`Browser.single.${e.shelf}`)] : [];
    const first = {
      weapon: () => [...e.damage.map(d => d.injury ? `${d.injury} ${d.rating}` : (d.special === "None" ? "" : d.special)), ...names],
      armor: () => [`${loc("Field.protection")} ${pair(e.protection ?? { value: 0, breaker: 0 })}`, ...names],
      gear: () => [...p.gearKind.map(k => pickName("gearKind", k)), ...p.category.map(k => pickName("category", k))].filter((n, i, a) => a.indexOf(n) === i),
      talent: () => [p.from[0] ?? pickName("talentGroup", p.talentGroup[0]), e.requires && loc("Browser.needs", { what: e.requires })],
      archetype: () => [pickName("archetypeTier", p.archetypeTier[0]), ...e.truths], pattern: () => [pickName("patternKind", p.patternKind[0]), ...p.section],
      npc: () => [pickName("npcTier", p.npcTier[0]), ...e.truths], vehicle: () => names, hazard: () => [e.threatCost && loc("Fact.threat", { n: e.threatCost })],
      structure: () => [e.requires && loc("Browser.needs", { what: e.requires })], journal: () => p.journal, ability: () => p.section, action: () => p.section, table: () => p.section, scene: () => p.section
    }[e.shelf];
    return [...out, ...(first ? first() : e.truths)].filter(Boolean).join(", ");
  }

  async #card() {
    const entry = this.#entries.find(e => e.uuid === this.#chosen);
    if ( !entry ) return { card: null };
    const doc = await fromUuid(entry.uuid);
    if ( !doc ) return { card: null, gone: true };
    const to = entry.documentName === "Item" ? this.#receiver : null, host = doc.parent ?? doc;
    return {
      card: await cardOf(entry, doc), give: to ? loc("Browser.give", { name: to.name }) : null,
      noReceiver: (entry.documentName === "Item") && !to, canCopy: !!host.pack && host.constructor.canUserCreate(game.user),
      canOpen: !((entry.shelf === "scene") && host.pack)
    };
  }

  /* -------------------------------------------- */
  /*  Listening                                   */
  /* -------------------------------------------- */

  /** @inheritDoc */
  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    const el = this.element, typed = foundry.utils.debounce(() => this.#show(["shelves", "list"]), 150);
    el.addEventListener("input", event => {
      const { name, value } = event.target;
      if ( name === "words" ) { this.#filters.words = value; typed(); }
      if ( name === "coin" ) { this.#filters.coin = value === "" ? null : Math.max(0, Number(value) || 0); typed(); }
    });
    el.addEventListener("change", event => {
      const { name, value, checked } = event.target;
      if ( name === "inText" ) { this.#filters.inText = checked; this.#show(["shelves", "list"]); }
      if ( name === "place" ) { this.#filters.place = value; this.#show(); }
      if ( name?.startsWith("pick.") ) { this.#filters.picks[name.slice(5)] = value; this.#show(["rail", "list"]); }
    });
    el.addEventListener("dragstart", event => {
      const row = event.target.closest?.("[data-uuid]");
      if ( row ) event.dataTransfer.setData("text/plain", JSON.stringify({ type: row.dataset.document, uuid: row.dataset.uuid }));
    });
    el.addEventListener("dblclick", event => { if ( event.target.closest(".rows [data-uuid]") ) this.#open(); });
    el.addEventListener("keydown", event => this.#onKey(event));
    el.querySelector("[name=words]")?.focus();
    this.#readTexts();
  }

  /** Up and down walk through the list, also straight from the search line. Enter there opens the first hit's card. */
  #onKey(event) {
    const list = [...this.element.querySelectorAll(".rows [data-action=choose]")], at = list.indexOf(document.activeElement), searching = event.target.name === "words";
    if ( !list.length || !((at >= 0) || searching) ) return;
    const next = { ArrowDown: at + 1, ArrowUp: at - 1, ...(searching ? { Enter: 0 } : {}) }[event.key];
    if ( next === undefined ) return;
    event.preventDefault();
    if ( next < 0 ) return this.element.querySelector("[name=words]").focus();
    const button = list[Math.min(next, list.length - 1)];
    button.focus();
    this.#choose(button.closest("[data-uuid]").dataset.uuid);
  }

  /** Show the list from its top again, with whatever else a filter touches. */
  async #show(parts = ["shelves", "rail", "list"]) {
    this.#shown = STEP;
    await this.render({ parts });
    this.element?.querySelector(".rows")?.scrollTo(0, 0);
  }

  /** Mark the row without drawing the list again, so a double click and a drag still find it there. */
  #choose(uuid) {
    if ( this.#chosen === uuid ) return;
    this.#chosen = uuid;
    for ( const row of this.element.querySelectorAll(".rows [data-uuid]") ) {
      const on = row.dataset.uuid === uuid;
      row.classList.toggle("on", on);
      row.querySelector("[data-action=choose]").setAttribute("aria-pressed", on);
    }
    return this.render({ parts: ["card"] });
  }

  #startSort() { this.#sort = { by: B.SHELVES[this.#filters.shelf]?.sort ?? "name", down: false }; }

  async #open() {
    const doc = this.#chosen ? await fromUuid(this.#chosen) : null;
    if ( !doc ) return;
    if ( doc.documentName === "JournalEntryPage" ) return doc.parent.sheet.render({ force: true, pageId: doc.id });
    if ( doc.documentName === "Scene" ) return doc.pack ? null : doc.view();
    return doc.sheet.render({ force: true });
  }

  static #onShelf(event, target) {
    this.#filters = { ...this.#filters, shelf: target.dataset.shelf, picks: {}, qualities: [] };
    this.#startSort();
    return this.#show();
  }

  /** Light or put out one of several: a book, a number or a quality. */
  static #onToggle(event, target) {
    const { list, key } = target.dataset, f = this.#filters, level = list in B.LEVELS, value = level ? Number(key) : key;
    const now = (level ? f.levels[list] : f[list]) ?? [], next = now.includes(value) ? now.filter(v => v !== value) : [...now, value];
    if ( level ) f.levels = { ...f.levels, [list]: next };
    else f[list] = next;
    return this.#show();
  }

  static #onClear() {
    this.#filters = { ...B.emptyFilters(), shelf: this.#filters.shelf, inText: this.#filters.inText };
    return this.#show(["console", "shelves", "rail", "list"]);
  }

  static #onSort(event, target) {
    const { key } = target.dataset;
    this.#sort = { by: key, down: (this.#sort.by === key) && !this.#sort.down };
    return this.#show(["list"]);
  }

  static #onChoose(event, target) { return this.#choose(target.closest("[data-uuid]").dataset.uuid); }
  static #onMore() { this.#shown += STEP; return this.render({ parts: ["list"] }); }
  static #onOpen() { return this.#open(); }

  /** Hand it over as if it had been dropped on the sheet, so the sheet's own rules apply. */
  static async #onGive(event, target) {
    const actor = this.#receiver, item = await fromUuid(this.#chosen);
    if ( !actor || !item ) return this.render({ parts: ["card"] });
    target.disabled = true;
    try {
      if ( await actor.sheet._onDropItem(new DragEvent("drop"), item) ) ui.notifications.info(loc("Browser.given", { item: item.name, name: actor.name }));
    } finally { target.disabled = false; }
  }

  static async #onCopy(event, target) {
    const doc = await fromUuid(this.#chosen), whole = doc?.parent ?? doc;
    if ( !whole?.pack ) return;
    target.disabled = true;
    try {
      const made = await WORLD[whole.documentName]().importFromCompendium(game.packs.get(whole.pack), whole.id);
      if ( made ) ui.notifications.info(loc("Browser.copied", { name: made.name }));
    } finally { target.disabled = false; }
  }
}

/* -------------------------------------------- */

/** Call in init: buttons at the top of the sidebar's lists, and an eye on what changes. */
export function registerBrowser() {
  const button = (app, element) => {
    const host = element.querySelector(".directory-header .header-actions");
    if ( !host || host.querySelector(".dnm-find") ) return;
    const el = document.createElement("button");
    el.type = "button";
    el.className = "dnm-find";
    el.dataset.tooltip = loc("Browser.buttonTip");
    el.innerHTML = `<i class="ra ra-telescope" inert></i><span>${loc("Browser.button")}</span>`;
    el.addEventListener("click", () => CompendiumBrowser.open());
    host.append(el);
  };
  for ( const list of ["CompendiumDirectory", "ItemDirectory", "ActorDirectory"] ) Hooks.on(`render${list}`, button);

  Hooks.on("updateCompendium", pack => CompendiumBrowser.forget(pack));
  const changed = doc => { if ( !doc.pack && !doc.parent?.pack && !(doc.parent instanceof Actor) ) CompendiumBrowser.refresh(); };
  for ( const kind of [...Object.keys(WORLD), "JournalEntryPage"] ) for ( const what of ["create", "update", "delete"] ) Hooks.on(`${what}${kind}`, changed);
  // Another token chosen is another pair of hands.
  Hooks.on("controlToken", foundry.utils.debounce(() => { const app = foundry.applications.instances.get(ID); if ( app?.rendered ) app.render({ parts: ["card"] }); }, 100));
}
