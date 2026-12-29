/** The importer: reads a book, a scan or a file in this browser, shows what it found, and writes what the GM keeps. */
import { BOOKS, SYSTEM_ID, iconFor } from "../config.mjs?v=0.1.7";
import { describe } from "../rules/browse.mjs?v=0.1.7";
import { esc, loc, template } from "../util.mjs?v=0.1.7";
import { whichBook } from "../importer/book.mjs?v=0.1.7";
import { entriesFromJson } from "../importer/json.mjs?v=0.1.7";
import { KINDS, numbersOf, review, setNumber, toDocument } from "../importer/plan.mjs?v=0.1.7";
import { isPicture, openPdf, pageList } from "../importer/pdf.mjs?v=0.1.7";
import { readBook, readText } from "../importer/read.mjs?v=0.1.7";
import { PLACES, readHeld, write } from "../importer/writer.mjs?v=0.1.7";
import { CompendiumBrowser, cardOf } from "./browser.mjs?v=0.1.7";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const ID = "dnm-importer", ACCEPT = ".pdf,.txt,.md,.markdown,.json,image/png,image/jpeg,image/webp";
const kindOfFile = f => /\.pdf$/i.test(f.name) || (f.type === "application/pdf") ? "pdf" : /\.json$/i.test(f.name) ? "json" : /\.(txt|md|markdown)$/i.test(f.name) ? "text" : /^image\/(png|jpeg|webp)$/.test(f.type) || /\.(png|jpe?g|webp)$/i.test(f.name) ? "picture" : null;
const FILE_ICON = { pdf: "ra-book", json: "ra-gears", text: "ra-scroll-unfurled", picture: "ra-eye-monster" };

/** Let the browser draw between two pieces of work. */
const breathe = () => new Promise(resolve => setTimeout(resolve));

export class Importer extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: ID, classes: ["dnm", "dnm-light", "dnm-browser", "dnm-importer"], tag: "div",
    window: { title: "DNM.Importer.title", icon: "ra ra-book", resizable: true, contentClasses: ["dnm-finder"] },
    position: { width: 1100, height: 760 },
    actions: {
      pick: Importer.#onPick, drop: Importer.#onDrop, read: Importer.#onRead, stop: Importer.#onStop, kind: Importer.#onKind, all: Importer.#onAll,
      choose: Importer.#onChoose, write: Importer.#onWrite, again: Importer.#onAgain, browse: Importer.#onBrowse
    }
  };

  static PARTS = { stage: { template: template("apps/importer"), templates: [template("parts/found-card")], scrollable: [".rows", ".scroll", ".kinds"] } };

  /** Open the one importer window. Only for the GM. */
  static open() {
    if ( !game.user.isGM ) return ui.notifications.warn(loc("Importer.gmOnly"));
    const app = foundry.applications.instances.get(ID) ?? new this();
    app.render({ force: true });
    return app;
  }

  #step = "source";
  #files = [];
  #form = { text: "", book: "", pages: "", pictures: false };
  #place = "packs";
  #books = [];
  #skipped = [];
  #kind = "";
  #chosen = null;
  #held = null;
  #work = null;
  #result = null;

  /* -------------------------------------------- */
  /*  Data                                        */
  /* -------------------------------------------- */

  get #rows() { return this.#books.flatMap(b => b.rows); }
  #row(id) { return this.#rows.find(r => r.key === id); }

  /** @inheritDoc */
  async _prepareContext() {
    const make = { source: this.#sourceContext, reading: this.#readingContext, review: this.#reviewContext, writing: this.#readingContext, done: this.#doneContext }[this.#step];
    return { root: this.id, step: this.#step, [this.#step]: true, working: ["reading", "writing"].includes(this.#step), ...await make.call(this) };
  }

  #sourceContext() {
    const types = this.#files.map(f => kindOfFile(f.file));
    return {
      form: this.#form, accept: ACCEPT, books: Object.values(BOOKS), hasPdf: types.includes("pdf"), ready: !!(this.#files.length || this.#form.text.trim()),
      files: this.#files.map((f, i) => ({ index: i, name: f.file.name, icon: FILE_ICON[types[i]], size: foundry.utils.formatFileSize(f.file.size, { decimalPlaces: 1 }), problem: f.problem }))
    };
  }

  #readingContext() { return { work: this.#work, stoppable: this.#step === "reading" }; }

  async #reviewContext() {
    const rows = this.#rows, kinds = KINDS.filter(k => rows.some(r => r.entry.type === k)), on = rows.filter(r => r.on);
    if ( !kinds.includes(this.#kind) ) this.#kind = kinds[0] ?? "";
    const list = rows.filter(r => r.entry.type === this.#kind).sort((a, b) => a.entry.name.localeCompare(b.entry.name)), chosen = this.#row(this.#chosen);
    if ( chosen?.entry.type !== this.#kind ) this.#chosen = list[0]?.key ?? null;
    const many = this.#books.length > 1, count = state => rows.filter(r => r.state === state).length;
    return {
      kinds: kinds.map(k => {
        const all = rows.filter(r => r.entry.type === k);
        return { key: k, label: k === "character" ? loc("Importer.sheets") : loc(`Browser.shelf.${k}`), tip: loc("Importer.kindTip", { tip: k === "character" ? loc("Importer.sheetsTip") : loc(`Browser.shelfTip.${k}`), n: all.filter(r => r.on).length, of: all.length }), n: all.filter(r => r.on).length, of: all.length, on: k === this.#kind };
      }),
      rows: list.map(r => ({
        key: r.key, name: r.entry.name, on: r.on, chosen: r.key === this.#chosen, img: this.#picture(r.entry), page: `${many ? `${r.book || "–"} ` : ""}${r.entry.page}`, state: r.state, notes: r.entry.notes.length,
        note: [r.like && loc("Importer.sameName", { where: [r.like.where, r.like.book && `${r.like.book} ${r.like.page}`].filter(Boolean).join(", ") }), r.state !== "new" && loc(`Importer.state.${r.entry.type === "character" ? "character" : r.state}`, { where: r.held.where, name: r.held.name }), ...r.entry.notes].filter(Boolean).join(" ")
      })),
      allOn: list.length > 0 && list.every(r => r.on), n: on.length, replaced: on.filter(r => (r.state === "here") && (r.entry.type !== "character")).length,
      books: this.#books.map((b, i) => ({ index: i, code: b.code, name: b.name, known: b.code in BOOKS, blank: !b.code })).filter(b => !b.blank),
      places: Object.fromEntries(PLACES.map(p => [p, loc(`Importer.place.${p}`)])), place: this.#place, placeTip: loc(`Importer.placeTip.${this.#place}`),
      summary: [loc("Importer.found", { n: rows.length }), count("here") && loc("Importer.foundHere", { n: count("here") }), count("elsewhere") && loc("Importer.foundElsewhere", { n: count("elsewhere") })].filter(Boolean).join(" "),
      skipped: this.#skipped, nothing: !rows.length, card: await this.#cardContext(this.#row(this.#chosen))
    };
  }

  #doneContext() {
    const r = this.#result;
    return {
      result: r, lines: [
        r.made && loc(r.made === 1 ? "Importer.madeOne" : "Importer.made", { n: r.made }), r.replaced && loc("Importer.replaced", { n: r.replaced }),
        r.filed && loc(`Importer.into.${this.#place}`, { folder: loc("Importer.folder") }), r.characters.length && loc("Importer.madeCharacters", { names: r.characters.join(", ") }),
        r.simple.length && loc("Importer.simple", { names: r.simple.join(", ") })
      ].filter(Boolean), failed: r.failed
    };
  }

  #documentOf(row) {
    const doc = toDocument(row, { id: foundry.utils.randomID(), uuidOf: () => null, icon: (name, type) => name ? `systems/${SYSTEM_ID}/assets/icons/${name}.svg` : iconFor(type) });
    return [doc, foundry.utils.getDocumentClass(row.entry.kind)];
  }
  #picture(entry) { return ["Item", "Actor", "RollTable"].includes(entry.kind) ? this.#documentOf({ entry, book: "" })[0].img ?? iconFor("gear") : `systems/${SYSTEM_ID}/assets/icons/scroll-unfurled.svg`; }

  /** The same card the compendium browser shows, with the numbers open for correction. */
  async #cardContext(row) {
    if ( !row ) return null;
    const { entry } = row, base = { key: row.key, name: entry.name, notes: entry.notes, numbers: numbersOf(entry).map(n => ({ ...n, label: loc(n.label) })) };
    if ( entry.kind === "JournalEntry" ) return { ...base, img: this.#picture(entry), pages: entry.pages?.map(p => ({ name: p.name, page: p.page, level: p.level })) ?? [], from: loc("Importer.pageCount", { n: entry.pages?.length ?? 0 }) };
    try {
      const [raw, cls] = this.#documentOf(row), doc = new cls(raw), card = await cardOf(describe(raw, { documentName: entry.kind, uuid: "" }) ?? { shelf: "", img: raw.img, documentName: entry.kind }, doc);
      const wants = (entry.wants ?? []).map(w => w.name).join(", ");
      const open = new Set(base.numbers.map(n => n.label));
      return { ...card, ...base, cells: card.cells?.filter(c => !open.has(c.label)), text: card.text?.replace(/<p class="dnm-note-line">.*?<\/p>/gs, ""), holds: wants || card.holds, uuid: "", from: entry.page ? loc("Importer.onPage", { page: entry.page }) : "" };
    }
    catch ( err ) { console.warn(`Dreams and Machines | could not show ${entry.name}`, err); return { ...base, text: esc(err.message) }; }
  }

  /* -------------------------------------------- */
  /*  Listening                                   */
  /* -------------------------------------------- */

  /** @inheritDoc */
  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    const el = this.element;
    el.addEventListener("change", event => this.#onChange(event.target));
    el.addEventListener("input", event => {
      if ( event.target.name !== "text" ) return;
      this.#form.text = event.target.value;
      el.querySelector("[data-action=read]").disabled = !(this.#files.length || this.#form.text.trim());
    });
    const over = on => el.querySelector(".import-drop")?.classList.toggle("over", on);
    el.addEventListener("dragover", event => { if ( (this.#step === "source") && event.dataTransfer.types.includes("Files") ) { event.preventDefault(); over(true); } });
    el.addEventListener("dragleave", event => { if ( !el.contains(event.relatedTarget) ) over(false); });
    el.addEventListener("drop", event => {
      if ( (this.#step !== "source") || !event.dataTransfer.files.length ) return;
      event.preventDefault();
      over(false);
      this.#addFiles(event.dataTransfer.files);
    });
  }

  /** @inheritDoc */
  _onClose(options) {
    super._onClose(options);
    if ( this.#work ) this.#work.stopped = true;
  }

  #onChange(field) {
    const { name, value, checked } = field, row = this.#row(field.closest("[data-key]")?.dataset.key);
    if ( name === "files" ) return this.#addFiles(field.files);
    if ( ["book", "pages"].includes(name) ) { this.#form[name] = value; return; }
    if ( name === "pictures" ) { this.#form.pictures = checked; return; }
    if ( name === "place" ) return this.#setPlace(value);
    if ( name === "on" ) { row.on = checked; return this.render(); }
    if ( name === "name" ) { if ( value.trim() ) row.entry.name = value.trim(); return this.render(); }
    if ( name?.startsWith("number.") ) { setNumber(row.entry, name.slice(7), value === "" ? null : Math.max(0, Math.trunc(Number(value) || 0))); return this.render(); }
    if ( name?.startsWith("bookName.") ) { if ( value.trim() ) this.#books[name.slice(9)].name = value.trim(); return this.render(); }
  }

  #addFiles(files) {
    for ( const file of files ) {
      if ( !kindOfFile(file) ) ui.notifications.warn(loc("Importer.wrongFile", { name: file.name }));
      else if ( !this.#files.some(f => (f.file.name === file.name) && (f.file.size === file.size)) ) this.#files.push({ file });
    }
    return this.render();
  }

  /** What counts as "already there" depends on where things go. */
  #setPlace(place) {
    this.#place = place;
    for ( const b of this.#books ) this.#mark(b, b.rows);
    return this.render();
  }

  /** Mark what is there already. Ticks the GM changed by hand stay, as long as the entry's state does. */
  #mark(book, before = []) {
    const old = new Map(before.map(r => [r.entry, r]));
    book.rows = review(book.rows.map(r => r.entry ?? r), book, this.#held, this.#place).map((r, i) => {
      const was = old.get(r.entry);
      return { ...r, key: was?.key ?? `${book.index}-${i}`, on: was && (was.state === r.state) ? was.on : r.on };
    });
  }

  /* -------------------------------------------- */
  /*  Reading                                     */
  /* -------------------------------------------- */

  #progress(label, done = 0, total = 0) {
    Object.assign(this.#work, { label, done, total, percent: total ? Math.round(100 * done / total) : 0 });
    const el = this.element?.querySelector(".import-work");
    if ( !el ) return;
    el.querySelector(".label").textContent = label;
    el.querySelector(".bar").style.setProperty("--done", `${this.#work.percent}%`);
    el.querySelector(".bar").setAttribute("aria-valuenow", this.#work.percent);
  }
  #check() { if ( this.#work.stopped ) throw Object.assign(new Error("stopped"), { code: "stopped" }); }

  /** The book typed in by hand: one of the game's, or a new one with a code of its own. */
  #about(title) {
    const typed = this.#form.book.trim();
    if ( !typed ) return { title };
    const { code, name } = whichBook(typed, []);
    return { code, name, title: typed };
  }

  async #read() {
    this.#work = { label: "", percent: 0, stopped: false };
    this.#step = "reading";
    this.#books = [];
    this.#skipped = [];
    await this.render();
    let ocr = null;
    const eyes = async () => (ocr ??= await import("../importer/ocr.mjs?v=0.1.5").then(m => m.openOcr()));
    try {
      const pictures = this.#files.filter(f => kindOfFile(f.file) === "picture");
      for ( const f of this.#files ) {
        const type = kindOfFile(f.file), title = f.file.name;
        delete f.problem;
        try {
          if ( type === "pdf" ) this.#found(await this.#readPdf(f.file, eyes));
          if ( type === "text" ) this.#found(readText(await f.file.text(), this.#about(title)));
          if ( type === "json" ) this.#found({ book: { code: "", name: "" }, ...entriesFromJson(await f.file.text(), title) });
          // All pictures together are pages of one book.
          if ( f === pictures[0] ) this.#found(await this.#readPictures(pictures, eyes));
        }
        catch ( err ) {
          if ( err.code === "stopped" ) throw err;
          console.error(`Dreams and Machines | could not read ${title}`, err);
          f.problem = loc(["password", "broken"].includes(err.code) ? `Importer.problem.${err.code}` : "Importer.problem.other", { message: err.message });
          this.#skipped.push(`${title}: ${f.problem}`);
        }
        this.#check();
      }
      if ( this.#form.text.trim() ) this.#found(readText(this.#form.text, this.#about(loc("Importer.pasted"))));
      this.#progress(loc("Importer.comparing"), 1, 1);
      this.#held = await readHeld();
      this.#books.forEach((b, index) => { b.index = index; this.#mark(b); });
      this.#kind = "";
      this.#step = "review";
    }
    catch ( err ) {
      if ( err.code !== "stopped" ) { console.error("Dreams and Machines | import failed", err); ui.notifications.error(loc("Importer.problem.other", { message: err.message })); }
      this.#step = "source";
    }
    finally { this.#work = null; ocr?.close(); }
    if ( this.rendered ) await this.render();
  }

  #found({ book, entries, warnings }) {
    for ( const w of warnings ) this.#skipped.push(loc(w.what === "json" ? "Importer.jsonSkipped" : "Importer.partFailed", { what: w.what, message: w.message }));
    this.#books.push({ code: book.code, name: book.name, rows: entries });
  }

  async #readPdf(file, eyes) {
    this.#progress(loc("Importer.opening", { name: file.name }));
    const pdf = await openPdf(file);
    try {
      const wanted = pageList(this.#form.pages, pdf.total), pages = [], blank = [];
      for ( const [i, n] of wanted.entries() ) {
        this.#progress(loc("Importer.readingPage", { name: file.name, n: i + 1, total: wanted.length }), i, wanted.length);
        const page = await pdf.page(n);
        if ( isPicture(page) ) blank.push(n); else pages.push(page);
        if ( i % 5 === 0 ) await breathe();
        this.#check();
      }
      // A book of scans has no text at all. A few pages without text are art, and are read only when asked for.
      if ( blank.length && (this.#form.pictures || (blank.length > pages.length)) ) {
        for ( const [i, n] of blank.entries() ) {
          this.#progress(loc("Importer.scanningPage", { name: file.name, n: i + 1, total: blank.length }), i, blank.length);
          const read = await (await eyes()).read(await pdf.picture(n), n);
          // An open book on one scan: the second page stays in order, right behind the first.
          read.forEach((p, k) => pages.push({ ...p, n: n + (k * .5) }));
          this.#check();
        }
        pages.sort((a, b) => a.n - b.n);
      }
      else if ( blank.length ) this.#skipped.push(loc(blank.length === 1 ? "Importer.pictureOne" : "Importer.picturePages", { n: blank.length, name: file.name, pages: blank.slice(0, 12).join(", ") + (blank.length > 12 ? "…" : "") }));
      this.#progress(loc("Importer.sorting", { name: file.name }), 1, 1);
      await breathe();
      return readBook(pages, this.#about([file.name, pdf.title]));
    }
    finally { await pdf.close(); }
  }

  async #readPictures(list, eyes) {
    const { pictureOf } = await import("../importer/ocr.mjs?v=0.1.5"), pages = [];
    for ( const [i, f] of list.entries() ) {
      this.#progress(loc("Importer.scanningPage", { name: f.file.name, n: i + 1, total: list.length }), i, list.length);
      await breathe();
      pages.push(...await (await eyes()).read(await pictureOf(f.file), pages.length + 1));
      this.#check();
    }
    return readBook(pages, this.#about(loc("Importer.photos")));
  }

  /* -------------------------------------------- */
  /*  Buttons                                     */
  /* -------------------------------------------- */

  static #onPick() { this.element.querySelector("[name=files]").click(); }
  static #onDrop(event, target) { this.#files.splice(Number(target.dataset.index), 1); return this.render(); }
  static #onRead() { return this.#read(); }
  static #onStop() { if ( this.#work ) this.#work.stopped = true; }

  static #onKind(event, target) {
    this.#kind = target.dataset.kind;
    this.#chosen = null;
    return this.render().then(() => this.element.querySelector(".rows")?.scrollTo(0, 0));
  }

  /** Tick or clear every row of this kind. */
  static #onAll(event, target) {
    const rows = this.#rows.filter(r => r.entry.type === this.#kind), on = !rows.every(r => r.on);
    for ( const r of rows ) r.on = on;
    return this.render();
  }

  static #onChoose(event, target) {
    this.#chosen = target.closest("[data-key]").dataset.key;
    return this.render();
  }

  static async #onWrite() {
    this.#work = { label: "", percent: 0 };
    this.#step = "writing";
    await this.render();
    try {
      this.#result = await write(this.#books, { place: this.#place, held: this.#held, step: (n, total) => this.#progress(loc("Importer.writing", { n, total }), n, total) });
      this.#step = "done";
    }
    catch ( err ) {
      console.error("Dreams and Machines | import failed", err);
      ui.notifications.error(loc("Importer.problem.other", { message: err.message }));
      // Part of it may be written: look again at what is there.
      this.#held = await readHeld();
      for ( const b of this.#books ) this.#mark(b, b.rows);
      this.#step = "review";
    }
    this.#work = null;
    CompendiumBrowser.refresh();
    if ( this.rendered ) await this.render();
  }

  static #onAgain() {
    this.#step = "source";
    this.#books = [];
    if ( this.#result ) { this.#files = []; this.#form.text = ""; this.#form.book = ""; this.#form.pages = ""; }
    this.#result = null;
    return this.render();
  }

  static #onBrowse() { CompendiumBrowser.open(); }
}

/* -------------------------------------------- */

/** Call in init: a setting for the names of other books, and a button for the GM at the top of the compendium list. */
export function registerImporter() {
  game.settings.register(SYSTEM_ID, "books", { scope: "world", config: false, type: Object, default: {} });
  const button = (app, element) => {
    const host = element.querySelector(".directory-header .header-actions");
    if ( !game.user.isGM || !host || host.querySelector(".dnm-import") ) return;
    const el = document.createElement("button");
    el.type = "button";
    el.className = "dnm-import";
    el.dataset.tooltip = loc("Importer.buttonTip");
    el.innerHTML = `<i class="ra ra-book" inert></i><span>${loc("Importer.button")}</span>`;
    el.addEventListener("click", () => Importer.open());
    host.append(el);
  };
  for ( const list of ["CompendiumDirectory", "ItemDirectory", "ActorDirectory"] ) Hooks.on(`render${list}`, button);
}
