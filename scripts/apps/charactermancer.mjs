/** The character creator: nine steps to a new character, a chat card that keeps the draft, and the GM's approval (PG 91-117). */
import { SYSTEM_ID, iconFor } from "../config.mjs?v=0.1.9";
import { GROWTH_MAX, bondCount } from "../rules/creation.mjs?v=0.1.9";
import { STEPS, actorData, archetypesFor, blankDraft, build, normalizeDraft } from "../rules/charactermancer.mjs?v=0.1.9";
import { findVehicle, loadCatalog } from "../catalog.mjs?v=0.1.9";
import { ask, attackParts, choices, esc, loc, party, template, warn } from "../util.mjs?v=0.1.9";
import { aboutScore, buyLabel, changeBuys, drawAfterPress, growthPage, itemFrom, lookAt, numberRows, poolRows, returnBonds, whereFrom, wordsOf } from "./growth.mjs?v=0.1.9";
import { Importer } from "./importer.mjs?v=0.1.9";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const MAIN = { origin: "origin", archetype: "archetype", temperament: "temperament" };
/** Lists of the draft that are filled by pressing options. */
const LISTS = ["originAttributes", "originSkills", "originTalents", "freeAttributes", "archetypeTalents", "glifs", "patterns", "fragments"];
/** Single values of the draft that are filled by pressing an option. */
const SINGLES = ["origin", "archetype", "temperament", "bestSkill", "temperamentSkill", "vehicle"];

const cardOf = message => message?.getFlag(SYSTEM_ID, "maker") ?? null;
const draftOf = card => { try { return normalizeDraft(JSON.parse(card.draft)); } catch { return blankDraft(); } };
const mayOpen = card => game.user.isGM || (card.owner === game.user.id);

export class Charactermancer extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    classes: ["dnm", "dnm-paper", "dnm-maker"], tag: "div",
    window: { title: "DNM.Maker.title", icon: "ra ra-player", resizable: true, contentClasses: ["dnm-page"] }, position: { width: 1180, height: 820 },
    actions: {
      go: Charactermancer.#onGo, choose: Charactermancer.#onChoose, order: Charactermancer.#onOrder, gear: Charactermancer.#onGear,
      addTruth: Charactermancer.#onAddTruth, dropTruth: Charactermancer.#onDropTruth, portrait: Charactermancer.#onPortrait,
      buy: Charactermancer.#onBuys, unbuy: Charactermancer.#onBuys, shelf: Charactermancer.#onShelf, look: (event, target) => lookAt(target),
      save: Charactermancer.#onSave, send: Charactermancer.#onSend, approve: Charactermancer.#onApprove, changes: Charactermancer.#onChanges, import: () => Importer.open()
    }
  };

  static PARTS = {
    rail: { template: template("apps/maker-rail"), scrollable: [""] },
    page: { template: template("apps/maker-page"), templates: [template("parts/maker-growth"), template("parts/maker-cards")], scrollable: [""] },
    record: { template: template("apps/maker-record"), scrollable: [""] },
    foot: { template: template("apps/maker-foot") }
  };

  /** Start a new character, or go back to the one that has not been saved yet. */
  static create() {
    const open = [...foundry.applications.instances.values()].find(a => (a instanceof this) && !a.messageId);
    const app = open ?? new this();
    app.render({ force: true });
    return app;
  }

  /** Open the draft a chat card holds. One that has become a character opens the character. */
  static async open(message) {
    const card = cardOf(message);
    if ( !card || !mayOpen(card) ) return warn("Maker.notYours");
    const actor = card.status === "done" ? await fromUuid(card.actor) : null;
    if ( actor ) return actor.sheet.render({ force: true });
    const app = [...foundry.applications.instances.values()].find(a => (a instanceof this) && (a.messageId === message.id)) ?? new this({ message });
    app.render({ force: true });
    return app;
  }

  constructor({ message = null, ...options } = {}) {
    super({ id: `dnm-maker-${message?.id ?? foundry.utils.randomID()}`, ...options });
    if ( message ) this.#read(message);
    else {
      this.#draft.players = Math.max(2, game.users.filter(u => !u.isGM).length);
      this.#saved = JSON.stringify(this.#draft);
    }
  }

  messageId = null;
  #draft = blankDraft();
  #saved = "";
  #card = { status: "draft", owner: game.user.id, note: "", revision: 0 };
  #step = "origin";
  #shelf = "talent";
  #cat = null;
  #built = null;
  #before = null;
  #numbers = null;
  #busy = false;

  get #message() { return this.messageId ? game.messages.get(this.messageId) ?? null : null; }
  get #dirty() { return JSON.stringify(this.#draft) !== this.#saved; }

  #read(message) {
    const { draft, ...card } = cardOf(message);
    this.messageId = message.id;
    this.#card = { status: "draft", note: "", revision: 0, ...card };
    this.#draft = draftOf({ draft });
    this.#saved = JSON.stringify(this.#draft);
    if ( (this.#card.status === "sent") && game.user.isGM ) this.#step = "review";
  }

  /** The card changed somewhere else. Follow it, unless that would throw away what is being written here. */
  follow(message) {
    const card = cardOf(message);
    if ( !card || (card.revision === this.#card.revision) ) return;
    if ( card.status === "done" ) return this.close({ sure: true });
    if ( this.#dirty ) return warn("Maker.changedElsewhere");
    this.#read(message);
    this.render();
  }

  /* -------------------------------------------- */
  /*  What the window shows                       */
  /* -------------------------------------------- */

  /** @inheritDoc */
  async _prepareContext() {
    const cat = this.#cat = await loadCatalog(), d = this.#draft, b = this.#built = build(cat, d), gm = game.user.isGM;
    const numbers = { ...b.attributes, ...b.skills, spirit: b.spirit.max, supply: b.supply.max, techLevel: b.techLevel.value };
    if ( this.#numbers && Object.keys(numbers).some(k => numbers[k] !== this.#numbers[k]) ) this.#before = this.#numbers;
    this.#numbers = numbers;
    const empty = !cat.of("origin").length || !cat.of("archetype").length || !cat.of("temperament").length;
    const at = STEPS.indexOf(this.#step), hard = b.open.filter(o => !o.soft);
    const page = empty ? {} : await this[`_${this.#step}Page`](cat, d, b);
    return {
      root: this.id, d, gm, empty, step: this.#step, is: { [this.#step]: true }, page,
      heading: loc(`Maker.step.${this.#step}.name`), lead: loc(`Maker.step.${this.#step}.lead`),
      rail: STEPS.map((key, i) => {
        const left = b.open.filter(o => (o.step === key) && !o.soft).length, value = this.#railValue(key, d, b);
        return { key, n: i + 1, name: loc(`Maker.step.${key}.name`), value, on: key === this.#step, done: this.#isDone(key, left, value, d, b), tip: loc(`Maker.step.${key}.tip`) };
      }),
      record: this.#record(d, b), canBuy: true,
      back: STEPS[at - 1], next: STEPS[at + 1], nextName: STEPS[at + 1] && loc(`Maker.step.${STEPS[at + 1]}.name`), left: hard.filter(o => o.step === this.#step).map(o => this.#openText(o)),
      ready: b.ready, saved: !!this.messageId, dirty: this.#dirty, sent: this.#card.status === "sent", review: this.#step === "review", hasOwner: gm && (this.#card.owner !== game.user.id)
    };
  }

  #isDone(key, left, value, d, b) {
    if ( key === "bonds" ) return b.bonds.every(x => x.name);
    return (key === "review") || ((key === "growth") && !d.growth) ? b.ready : !left && !!value;
  }

  #openText(o) { return loc(`Maker.open.${o.code}`, o.data); }

  #railValue(key, d, b) {
    if ( key in MAIN ) return b[key]?.name ?? "";
    switch ( key ) {
      case "talents": return b.origin && b.archetype ? loc("Maker.count.talents", { n: b.originTalents.length + b.archetypeTalents.length + b.abilities.fixed.length + b.first.fixed.length }) : "";
      case "equipment": return b.archetype ? loc("Maker.count.gear", { n: b.gear.length }) : "";
      case "bonds": return loc("Maker.count.of", { n: b.bonds.filter(x => x.name).length, of: b.bondsDue });
      case "finish": return d.name.trim();
      case "growth": return d.growth ? loc("Maker.count.growth", { n: b.price + b.grown.spent, of: d.growth }) : loc("Maker.count.noGrowth");
      default: return b.ready ? loc("Maker.count.ready") : loc("Maker.count.open", { n: b.open.filter(o => !o.soft).length });
    }
  }

  /** The page being filled in on the right: everything the choices add up to. */
  #record(d, b) {
    const names = list => list.map(e => e.name).join(", "), money = [b.money.coin && `${b.money.coin} ${loc("Field.coin")}`, b.money.scards && `${b.money.scards} ${loc("Field.scards")}`].filter(Boolean).join(", ");
    const lines = [
      ["origin", b.origin?.name], ["archetype", names(b.grown.now.archetypes)], ["temperament", b.temperament?.name], ["talent", names(b.talents)], ["glif", names(b.glifs)],
      ["gear", b.archetype ? [names(b.gear), money].filter(Boolean).join(", ") : ""], ["pattern", names([...b.patterns.complete, ...b.patterns.fragments])], ["vehicle", b.vehicle], ["bonds", b.bonds.filter(x => x.name).map(x => `${x.name} (${loc(`Bond.${x.kind}`).toLowerCase()})`).join(", ")]
    ];
    return {
      name: d.name, img: d.img || iconFor("character"), pools: b.origin && b.archetype ? poolRows(b, this.#before) : [], waiting: !(b.origin && b.archetype),
      ...numberRows({ ...b, before: this.#before }), lines: lines.filter(([, text]) => text).map(([key, text]) => ({ label: loc(`Maker.line.${key}`), text }))
    };
  }

  /** The options of one of the three big choices, and the chosen one in full. */
  async #bigChoice(field, options, entry, facts) {
    return {
      field, options: options.map(e => ({ key: e.uuid, name: e.name, img: e.img, on: e.uuid === entry?.uuid, from: [e.system.source?.book, e.system.source?.page].filter(Boolean).join(" "), tip: loc("Maker.pickTip", { name: e.name }) })),
      entry: entry && { uuid: entry.uuid, name: entry.name, truth: entry.system.truth?.toLowerCase() === entry.name.toLowerCase() ? "" : entry.system.truth, text: await wordsOf(entry), facts: facts.filter(f => f[1]).map(([label, value]) => ({ label: loc(label), value })) }
    };
  }

  /** A row of things to press. `max` says how many may be lit. */
  #chips(field, what, keys, picked, max, { prefix, data } = {}) {
    return { field, max, label: loc(`Maker.ask.${what}`, { n: max, ...data }), left: Math.max(0, max - picked.length), options: keys.map(key => ({ key, name: prefix ? loc(`${prefix}.${key}`) : key, on: picked.includes(key), tip: (prefix ? `${aboutScore(key)}\n\n` : "") + loc(`Maker.askTip.${what}`, data) })) };
  }

  static #plus = (n, label) => n ? `${label} ${n > 0 ? "+" : ""}${n}` : "";
  #modifiers(m) { return ["spirit", "supply", "techLevel"].map(k => Charactermancer.#plus(m?.[k], loc(`Maker.pool.${k}`))).filter(Boolean).join(", "); }

  async _originPage(cat, d, b) {
    const o = b.origin?.system, c = b.choice, fixed = [...Object.entries(o?.attributes ?? {}).map(([k, v]) => Charactermancer.#plus(v, loc(`Attribute.${k}`))), ...Object.entries(o?.skills ?? {}).map(([k, v]) => Charactermancer.#plus(v, loc(`Skill.${k}`)))].filter(Boolean).join(", ");
    return {
      ...await this.#bigChoice("origin", cat.of("origin"), b.origin, [["Maker.fact.raises", fixed], ["Maker.fact.adds", this.#modifiers(o?.modifiers)], ["Maker.fact.abilities", [...b.abilities.fixed, ...b.abilities.options].map(t => t.name).join(", ")]]),
      asks: [["originAttributes", "Attribute"], ["originSkills", "Skill"]].filter(([f]) => c[f].count).map(([f, prefix]) => this.#chips(f, f, c[f].options, c[f].picked, c[f].count, { prefix, data: { amount: c[f].amount } }))
    };
  }

  async _archetypePage(cat, d, b) {
    const { open, shut, price } = archetypesFor(cat, b.origin, d.growth), a = b.archetype?.system, asks = [];
    // One that no longer fits stays in sight until another is chosen, so nobody wonders where it went.
    const page = await this.#bigChoice("archetype", b.archetype && !open.includes(b.archetype) ? [b.archetype, ...open] : open, b.archetype, [["Maker.fact.adds", this.#modifiers(a?.modifiers)], ["Maker.fact.costs", b.price ? loc("Maker.growthCost", { n: b.price }) : ""], ["Maker.fact.goal", a?.goal]]);
    if ( a ) asks.push(this.#chips("bestSkill", "bestSkill", a.skillOptions, [d.bestSkill].filter(k => a.skillOptions.includes(k)), 1, { prefix: "Skill", data: { first: a.skillSpread.first, second: a.skillSpread.second } }));
    return {
      ...page, asks, shut: shut.length ? { n: shut.length, names: shut.map(x => `${x.name} (${price(x)})`).join(", ") } : null,
      order: a ? a.attributeOptions.map(key => ({ key, name: loc(`Attribute.${key}`), slots: b.spread.map((n, slot) => ({ slot, n, on: b.order[slot] === key, label: loc("Maker.orderTip", { name: loc(`Attribute.${key}`), n }), tip: `${loc("Maker.orderTip", { name: loc(`Attribute.${key}`), n })}\n${aboutScore(key)}` })) })) : null
    };
  }

  async _temperamentPage(cat, d, b) {
    const t = b.temperament?.system, skills = t?.skillOptions ?? [], asks = [];
    if ( t ) {
      if ( t.freeAttributes ) asks.push(this.#chips("freeAttributes", "freeAttributes", b.free, b.freeAttributes, t.freeAttributes, { prefix: "Attribute" }));
      if ( skills.length ) asks.push(this.#chips("temperamentSkill", "temperamentSkill", skills, [d.temperamentSkill].filter(k => skills.includes(k)), 1, { prefix: "Skill" }));
    }
    return {
      ...await this.#bigChoice("temperament", cat.of("temperament"), b.temperament, [["Maker.fact.raises", t?.attribute && Charactermancer.#plus(1, loc(`Attribute.${t.attribute}`))], ["Maker.fact.bond", t && loc(`Bond.${t.bondKind}`)], ["Maker.fact.exhaustion", t && loc(`ExhaustionName.${t.exhaustion}`)]]), asks
    };
  }

  /** Entries to pick from, each with what it says. */
  async #cards(field, what, options, picked, max, note = whereFrom) {
    return {
      field, max, label: loc(`Maker.ask.${what}`, { n: max }), left: Math.max(0, max - picked.length), tip: loc(`Maker.askTip.${what}`),
      options: await Promise.all(options.map(async e => ({ key: e.uuid, uuid: e.uuid, name: e.name, note: note(e), on: picked.includes(e), text: await wordsOf(e) })))
    };
  }

  async _talentsPage(cat, d, b) {
    const given = [...b.abilities.fixed, ...b.first.fixed], cards = [];
    if ( b.abilities.options.length ) cards.push(await this.#cards("originTalents", "originTalents", b.abilities.options, b.originTalents, b.abilities.count));
    if ( b.first.options.length ) cards.push(await this.#cards("archetypeTalents", "archetypeTalents", b.first.options, b.archetypeTalents, b.first.count));
    if ( b.lore ) {
      // Only what still fits beside the ones already chosen, leaving 1 for each still to come.
      const used = b.startGlifs.reduce((n, g) => n + g.system.complexity, 0), to = b.lore.count - b.startGlifs.length;
      const fits = g => b.startGlifs.includes(g) || (b.lore.count === 1 ? g.system.complexity <= b.lore.total : to ? used + g.system.complexity + to - 1 <= b.lore.total : false);
      cards.push({ ...await this.#cards("glifs", "glifs", cat.of("glif").filter(fits), b.startGlifs, b.lore.count), help: loc("Maker.glifHelp", { n: b.lore.total, used }) });
    }
    return { waiting: !b.origin || !b.archetype, given: await Promise.all(given.map(async e => ({ uuid: e.uuid, name: e.name, note: whereFrom(e), text: await wordsOf(e) }))), cards };
  }

  /** What a piece of gear is, in a line. */
  #gearNote(o) {
    const s = o.entry?.system, parts = s?.damage ? attackParts(s, "weapon") : { damage: [], qualities: s?.qualities ? attackParts({ qualities: s.qualities }, "armor").qualities : [] };
    return [
      s?.stock?.techLevel ? loc("Fact.tech", { n: s.stock.techLevel }) : "", ...(parts.damage ?? []).map(x => `${x.mode}: ${x.text}`), s?.protection?.value ? loc("Maker.protection", { n: s.protection.value }) : "",
      parts.qualities.map(q => q.name).join(", "), o.coin ? `+${o.coin} ${loc("Field.coin")}` : "", o.scards ? `+${o.scards} ${loc("Field.scards")}` : "", s?.fragments ? loc("Maker.needsFragments", { n: s.fragments.needed }) : ""
    ].filter(Boolean).join(". ");
  }

  async _equipmentPage(cat, d, b) {
    const option = (o, on) => ({ key: o.key, uuid: o.entry?.uuid ?? "", name: o.name, note: o.entry ? this.#gearNote(o) : "", on });
    const groups = [];
    for ( const g of b.kit.groups ) {
      if ( g.kind === "replaced" ) { groups.push({ label: g.label, help: loc("Maker.replaced") }); continue; }
      if ( g.kind === "patterns" ) {
        for ( const [field, what, max, list] of [["patterns", "patterns", g.complete, b.patterns.complete], ["fragments", "fragments", g.fragments, b.patterns.fragments]] ) {
          if ( max ) groups.push({ field, action: "choose", max, label: loc(`Maker.ask.${what}`, { n: max }), left: Math.max(0, max - list.length), tip: loc(`Maker.askTip.${what}`), options: g.options.filter(o => (field === "patterns") || !b.patterns.complete.includes(o.entry)).map(o => option(o, list.includes(o.entry))) });
        }
        continue;
      }
      const help = [g.beyond && loc("Maker.beyond", { n: g.beyond, tech: b.techLevel.value }), g.aboveTech && loc("Maker.aboveTech"), (g.kind === "weapon") && b.kit.must && loc("Maker.mustCarry", { weapon: b.kit.must })].filter(Boolean).join(" ");
      groups.push({ action: "gear", group: g.index, label: g.label, help, left: g.chosen ? 0 : 1, tip: loc("Maker.askTip.gear"), given: g.options.length === 1, options: g.options.map(o => option(o, o === g.chosen)), nothing: !g.options.length });
    }
    if ( b.vehicles.length ) groups.push({ field: "vehicle", action: "choose", max: 1, label: loc("Maker.ask.vehicle"), left: b.vehicle ? 0 : 1, tip: loc("Maker.askTip.vehicle"), options: b.vehicles.map(v => ({ key: v, name: v, note: "", on: v === b.vehicle })) });
    const given = b.gear.filter(g => g.given);
    if ( given.length ) groups.push({ label: loc("Maker.fromTalents"), given: true, options: given.map(g => option({ key: g.entry.uuid, ...g }, true)) });
    return { waiting: !b.origin || !b.archetype, groups, money: [b.money.coin && loc("Maker.moneyCoin", { n: b.money.coin }), b.money.scards && loc("Maker.moneyScards", { n: b.money.scards })].filter(Boolean).join(" ") };
  }

  async _bondsPage(cat, d, b) {
    const people = party(), kinds = choices(["supportive", "rivalry"], "Bond"), usual = bondCount(d.players || 2);
    return {
      why: b.bondsDue > usual ? loc("Maker.bondsMore", { n: usual, more: b.bondsDue - usual }) : loc("Maker.bondsUsual", { n: usual }), kinds,
      people: Object.fromEntries([["", loc("Maker.someoneElse")], ...people.map(a => [a.uuid, a.name])]),
      rows: b.bonds.map((x, index) => ({ ...x, index, fixed: !index && !!b.bondKind, why: !index && b.bondKind ? loc("Maker.bondFixed", { name: b.temperament.name, kind: loc(`Bond.${b.bondKind}`).toLowerCase() }) : loc("Maker.bondKindTip") }))
    };
  }

  async _finishPage(cat, d, b) {
    return { goal: b.archetype?.system.goal, given: [b.origin, ...b.grown.now.archetypes, b.temperament].filter(e => e?.system.truth).map(e => ({ from: e.name, text: e.system.truth })), truths: d.truths.map((text, index) => ({ text, index })), mayBrowse: game.user.can("FILES_BROWSE"), img: d.img || iconFor("character") };
  }

  async _growthPage(cat, d, b) {
    const budget = d.growth - b.price;
    return { waiting: !b.origin || !b.archetype || !b.temperament, price: b.price ? loc("Maker.pricePaid", { n: b.price, name: b.archetype.name }) : "", keep: loc("Maker.keep", { n: GROWTH_MAX }), growth: await growthPage(cat, { base: b.ungrown, budget, buys: d.buys, shelf: this.#shelf }) };
  }

  async _reviewPage(cat, d, b) {
    const { status, note } = this.#card, row = o => ({ step: o.step, stepName: loc(`Maker.step.${o.step}.name`), text: this.#openText(o) });
    const users = game.users.filter(u => !u.isGM || (u.id === this.#card.owner));
    return {
      hard: b.open.filter(o => !o.soft).map(row), soft: b.open.filter(o => o.soft).map(row), status: loc(`Maker.status.${status}`), note, showNote: note && (status === "changes"),
      owner: this.#card.owner, owners: Object.fromEntries(users.map(u => [u.id, u.name])), bought: b.grown.rows.map(r => ({ label: buyLabel(r), cost: r.cost })), growth: d.growth,
      next: loc(!b.ready ? "Maker.nextOpen" : game.user.isGM ? "Maker.nextGm" : (status === "sent") && !this.#dirty ? "Maker.nextWait" : "Maker.nextPlayer")
    };
  }

  /* -------------------------------------------- */
  /*  Listening                                   */
  /* -------------------------------------------- */

  /** @inheritDoc */
  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    const draw = drawAfterPress(this);
    this.element.addEventListener("input", event => { if ( ["INPUT", "TEXTAREA"].includes(event.target.tagName) ) this.#write(event.target); });
    this.element.addEventListener("change", event => { if ( this.#write(event.target) ) draw(); });
  }

  /** @inheritDoc */
  _onRender(context, options) {
    super._onRender(context, options);
    if ( this.#shown === this.#step ) return;
    this.#shown = this.#step;
    const page = this.element.querySelector(".maker-page");
    page.scrollTop = 0;
    this.element.querySelector(".maker-rail .on")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
  #shown = null;

  /** Put what a field says into the draft. Returns whether the field was one of the draft's. */
  #write({ name, value }) {
    const d = this.#draft;
    if ( name === "owner" ) { this.#card.owner = value; return true; }
    if ( name === "note" ) { this.#card.note = value; return false; }
    if ( ["name", "pronouns", "short", "long", "biography"].includes(name) ) { d[name] = value; return true; }
    if ( ["players", "growth"].includes(name) ) { d[name] = Math.max(0, Math.min(name === "players" ? 12 : 200, Math.trunc(Number(value)) || 0)); return true; }
    const [, list, index, field] = name?.match(/^(truths|bonds)\.(\d+)(?:\.(uuid|name|kind|note))?$/) ?? [];
    if ( list === "truths" ) { d.truths[index] = value; return true; }
    if ( list === "bonds" ) {
      while ( d.bonds.length <= Number(index) ) d.bonds.push({ uuid: "", name: "", kind: this.#built?.bonds[d.bonds.length]?.kind ?? "supportive", note: "" });
      const bond = d.bonds[index];
      bond[field] = value;
      if ( field === "uuid" ) bond.name = value ? fromUuidSync(value)?.name ?? "" : "";
      return true;
    }
    const buys = changeBuys(d.buys, { name, value });
    if ( buys ) d.buys = buys;
    return !!buys;
  }

  static #onGo(event, target) { this.#step = target.dataset.step; return this.render(); }

  static #onChoose(event, target) {
    const { field, key, max } = target.dataset, d = this.#draft;
    if ( SINGLES.includes(field) ) {
      if ( d[field] === key ) return;
      d[field] = key;
      // Another archetype has other equipment, so the old picks would be guesses.
      if ( field === "archetype" ) d.gear = {};
    }
    else if ( LISTS.includes(field) ) {
      // What is no longer on offer makes room.
      const shown = new Set([...this.element.querySelectorAll(`[data-action=choose][data-field=${field}]`)].map(e => e.dataset.key)), list = d[field].filter(k => shown.has(k));
      d[field] = list.includes(key) ? list.filter(k => k !== key) : [...list, key].slice(-Math.max(1, Number(max)));
    }
    return this.render();
  }

  /** Give an attribute a place. Whoever held it takes the place this one had, and the last one left falls into the last place. */
  static #onOrder(event, target) {
    const { key } = target.dataset, slot = Number(target.dataset.slot), options = this.#built.archetype.system.attributeOptions;
    const order = this.#draft.attributeOrder.map(k => options.includes(k) ? k : ""), was = order.indexOf(key), out = order[slot];
    if ( was >= 0 ) order[was] = out;
    order[slot] = key;
    const left = options.filter(k => !order.includes(k)), gaps = order.flatMap((k, i) => k ? [] : [i]);
    if ( (left.length === 1) && (gaps.length === 1) ) order[gaps[0]] = left[0];
    this.#draft.attributeOrder = order;
    return this.render();
  }

  static #onGear(event, target) { this.#draft.gear[target.dataset.group] = target.dataset.key; return this.render(); }

  static async #onAddTruth() {
    this.#draft.truths.push("");
    await this.render();
    this.element.querySelector(`[name="truths.${this.#draft.truths.length - 1}"]`)?.focus();
  }
  static #onDropTruth(event, target) { this.#draft.truths.splice(Number(target.dataset.index), 1); return this.render(); }

  static #onPortrait() {
    return new foundry.applications.apps.FilePicker.implementation({ type: "image", current: this.#draft.img, callback: path => { this.#draft.img = path; this.render(); } }).browse();
  }

  static #onBuys(event, target) { this.#draft.buys = changeBuys(this.#draft.buys, { action: target.dataset.action, data: target.dataset }) ?? this.#draft.buys; return this.render(); }
  static #onShelf(event, target) { this.#shelf = target.dataset.shelf; return this.render(); }

  /* -------------------------------------------- */
  /*  The chat card, and approval                 */
  /* -------------------------------------------- */

  /** Write the draft to its card. Someone who may not change the card gets a new one. */
  async #store(status, more = {}) {
    const d = this.#draft, b = build(this.#cat ?? await loadCatalog(), d), old = this.#message, author = old?.canUserModify(game.user, "update");
    const maker = {
      status, owner: this.#card.owner, note: status === "changes" ? this.#card.note : "", revision: this.#card.revision + 1, actor: "", ...more, draft: JSON.stringify(d),
      summary: { name: d.name.trim(), img: d.img, line: [b.origin, ...b.grown.now.archetypes, b.temperament].filter(Boolean).map(e => e.name).join(", "), open: b.open.filter(o => !o.soft).length }
    };
    const whisper = [...new Set([...game.users.filter(u => u.isGM).map(u => u.id), maker.owner])], before = this.#card;
    // Known before the change comes back, so the window does not take its own change for someone else's.
    this.#card = { ...this.#card, ...maker };
    try {
      if ( author ) await old.update({ whisper, flags: { [SYSTEM_ID]: { maker } } });
      else this.messageId = (await ChatMessage.create({ content: `<p>${esc(maker.summary.name || loc("Maker.unnamed"))}</p>`, whisper, flags: { [SYSTEM_ID]: { maker } } })).id;
    }
    catch ( err ) { this.#card = before; throw err; }
    this.#saved = maker.draft;
  }

  /** One press at a time, and the buttons say so. */
  async #work(fn) {
    if ( this.#busy ) return;
    this.#busy = true;
    try { await fn(); }
    finally { this.#busy = false; if ( this.rendered ) await this.render(); }
  }

  static #onSave() {
    return this.#work(async () => {
      // A sent draft stays with the GM. What was sent back stays sent back until the player hands it in again.
      await this.#store(this.#card.status);
      ui.notifications.info(loc("Maker.saved"));
    });
  }

  static #onSend() {
    return this.#work(async () => {
      if ( !this.#built.ready ) return warn("Maker.nextOpen");
      await this.#store("sent");
      ui.notifications.info(loc("Maker.sentNote"));
    });
  }

  static #onChanges() {
    return this.#work(async () => {
      if ( !this.#card.note.trim() ) return warn("Maker.needNote");
      await this.#store("changes");
      await this.close({ sure: true });
    });
  }

  static #onApprove() {
    return this.#work(async () => {
      if ( !game.user.isGM ) return;
      const now = cardOf(this.#message);
      if ( now && ((now.status === "done") || (now.revision !== this.#card.revision)) ) return warn("Maker.changedElsewhere");
      const cat = this.#cat = await loadCatalog(), d = this.#draft, b = build(cat, d);
      if ( !b.ready ) return warn("Maker.nextOpen");
      const owner = game.users.get(this.#card.owner), ownership = { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE, ...(owner && !owner.isGM ? { [owner.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER } : {}) };
      const data = actorData(d, b, { item: itemFrom, truthLabel: loc("Maker.part.growth"), growthLabel: buyLabel, plainItem: name => ({ name, type: "gear", img: iconFor("gear") }) });
      const actor = await Actor.implementation.create({ ...data, ownership });
      if ( !actor ) return;
      await this.#store("done", { actor: actor.uuid });
      if ( owner && !owner.isGM && !owner.character ) await owner.update({ character: actor.id });
      await returnBonds(actor, data.system.bonds);
      if ( b.vehicle ) await this.#makeVehicle(b.vehicle, ownership);
      ui.notifications.info(loc("Maker.made", { name: actor.name }));
      await this.close({ sure: true });
      actor.sheet.render({ force: true });
    });
  }

  async #makeVehicle(name, ownership) {
    const found = await findVehicle(name);
    if ( !found ) return warn("Maker.noVehicle", { name });
    const { _id, folder, sort, ...data } = found.toObject();
    return Actor.implementation.create({ ...data, ownership, _stats: { compendiumSource: found.uuid } });
  }

  /** @inheritDoc */
  async close(options = {}) {
    if ( options.sure || !this.rendered || !this.#dirty ) return super.close(options);
    if ( this.#asking ) return this;
    this.#asking = true;
    const answer = await ask({
      title: loc("Maker.leave.title"), content: `<p>${esc(loc("Maker.leave.text"))}</p>`,
      buttons: [
        { action: "stay", label: loc("Maker.leave.stay"), tip: loc("Maker.leave.stayTip"), icon: "ra ra-quill-ink", callback: () => "stay" },
        { action: "drop", label: loc("Maker.leave.drop"), tip: loc("Maker.leave.dropTip"), icon: "ra ra-cancel", callback: () => "drop" },
        { action: "save", label: loc("Maker.save"), tip: loc("Maker.saveTip"), icon: "ra ra-speech-bubble", default: true, callback: () => "save" }
      ]
    }).finally(() => { this.#asking = false; });
    if ( answer === "save" ) await this.#store(this.#card.status);
    return ["save", "drop"].includes(answer) ? super.close(options) : this;
  }
  #asking = false;
}

/* -------------------------------------------- */

async function drawCard(message, html) {
  const card = cardOf(message);
  if ( !card || !message.isContentVisible ) return;
  html.classList.add("dnm", "dnm-light", "dnm-card");
  const mine = mayOpen(card), { summary: s = {} } = card, body = html.querySelector(".message-content");
  const button = card.status === "done" ? "sheet" : game.user.isGM && (card.status === "sent") ? "look" : "go";
  body.innerHTML = await foundry.applications.handlebars.renderTemplate(template("chat/maker"), {
    name: s.name || loc("Maker.unnamed"), img: s.img || iconFor("character"), line: s.line, status: loc(`Maker.status.${card.status}`), kind: card.status, note: card.status === "changes" ? card.note : "",
    open: (card.status === "draft") && s.open ? loc("Maker.count.open", { n: s.open }) : "", mine, button: loc(`Maker.card.${button}`), tip: loc(`Maker.card.${button}Tip`)
  });
  body.querySelector("button")?.addEventListener("click", () => Charactermancer.open(message));
}

/** Call in init. */
export function registerCharactermancer() {
  Hooks.on("renderChatMessageHTML", drawCard);
  const windows = message => [...foundry.applications.instances.values()].filter(a => (a instanceof Charactermancer) && (a.messageId === message.id));
  Hooks.on("updateChatMessage", message => { for ( const app of windows(message) ) app.follow(message); });
  // Without its card a draft is a new one again.
  Hooks.on("deleteChatMessage", message => { for ( const app of windows(message) ) app.messageId = null; });
  Hooks.on("renderActorDirectory", (app, element) => {
    const host = element.querySelector(".directory-header .header-actions");
    if ( !host || host.querySelector(".dnm-make") ) return;
    const el = document.createElement("button");
    el.type = "button";
    el.className = "dnm-make";
    el.dataset.tooltip = loc("Maker.buttonTip");
    el.innerHTML = `<i class="ra ra-player" inert></i><span>${loc("Maker.button")}</span>`;
    el.addEventListener("click", () => Charactermancer.create());
    host.append(el);
  });
}
