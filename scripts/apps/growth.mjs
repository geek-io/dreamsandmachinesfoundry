/** Spending growth: the page the character creator and the sheet's growth window share, and that window (PG 118-121). */
import { ATTRIBUTES, SKILLS } from "../config.mjs?v=0.1.9";
import { GROWTH_MAX, addGrowth, derive } from "../rules/creation.mjs?v=0.1.9";
import { BUYS, abilitiesOf, countsAsTalent, growthOffers, spendGrowth, unsaid } from "../rules/charactermancer.mjs?v=0.1.9";
import { loadCatalog } from "../catalog.mjs?v=0.1.9";
import { choices, loc, party, template, warn } from "../util.mjs?v=0.1.9";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const NUMBERS = ["spirit", "supply", "techLevel"], LISTS = ["talent", "glif", "archetype"];
const texts = new Map();

/** An entry's own words, with links and rolls made live. */
export async function wordsOf(entry) {
  const text = entry.system.description ?? "";
  if ( texts.get(entry.uuid)?.text !== text ) texts.set(entry.uuid, { text, html: await foundry.applications.ux.TextEditor.implementation.enrichHTML(text, { secrets: false }) });
  return texts.get(entry.uuid).html;
}

const scoreName = (what, key) => loc(`${what === "attribute" ? "Attribute" : "Skill"}.${key}`);
/** What a purchase is called, on the page and in the growth log. */
export function buyLabel({ buy, name, value }) {
  if ( ["attribute", "skill"].includes(buy.what) ) return `${scoreName(buy.what, buy.key)} ${(value ?? 0) + 1}`;
  if ( NUMBERS.includes(buy.what) ) return loc(`Growth.${buy.what}`);
  if ( buy.what === "bond" ) return loc("Maker.bought.bond", { name: buy.name || loc("Growth.newBond") });
  if ( buy.what === "truth" ) return loc("Maker.bought.truth", { text: buy.text || loc("Growth.newTruth") });
  return name || loc("Maker.gone");
}

/** What an attribute or skill is for. */
export const aboutScore = key => loc(`Maker.about.${key}`);
/** A tooltip of a heading and some short paragraphs. */
const tipOf = (head, ...rest) => `${head}\n${rest.filter(Boolean).join("\n\n")}`;
const RANKS = { attribute: [15, 13, 11, 8, 6], skill: [6, 5, 4, 3, 2, 1] };
const cameFrom = (parts, name) => loc("Maker.madeOf", { parts: parts.map((p, i) => `${name(p)} ${(i && (p.value > 0)) ? "+" : ""}${p.value}`).join(", ") });
/** How good a number is, what it is for, what it does in a test and where it comes from: one line each. */
function scoreTip(what, key, name, value, parts) {
  const rank = RANKS[what].find(n => value >= n) ?? RANKS[what].at(-1);
  return tipOf(
    loc("Maker.scoreHead", { name, n: value, rank: loc(`Maker.rank.${what}.${rank}`) }), aboutScore(key), loc(`Maker.rolls.${value === 1 ? "one" : what}`, { n: value }),
    parts && (parts.length === 1 ? loc("Maker.onlyStart", { n: value }) : cameFrom(parts, p => loc.has(`Maker.part.${p.label}`) ? loc(`Maker.part.${p.label}`) : p.label))
  );
}

/** The names and colours of a character's numbers. `before` marks what the last choice changed. */
export function numberRows({ attributes, skills, parts, before }) {
  const row = kind => k => {
    const value = (kind === "Attribute" ? attributes : skills)[k], label = loc(`${kind}.${k}`);
    return { key: k, label, value, changed: before && (before[k] !== value), tip: scoreTip(kind.toLowerCase(), k, label, value, parts?.[k]) };
  };
  return { attributes: ATTRIBUTES.map(row("Attribute")), skills: SKILLS.map(row("Skill")) };
}

/** Everything the growth page shows. */
export async function growthPage(cat, { base, budget, buys, editable = true, truths = [], except = null, shelf = "talent" }) {
  const spent = spendGrowth(cat, base, budget, buys), offers = growthOffers(cat, spent.now, Math.max(0, spent.left)), people = party(except);
  const chip = o => ({
    what: o.what, key: o.key ?? "", cost: o.cost, off: !o.affordable || !editable, label: o.key ? scoreName(o.what, o.key) : loc(`Growth.${o.what}`), to: o.key ? o.value + 1 : null,
    tip: loc(o.affordable ? `Growth.${o.what}Tip` : "Maker.tooDear", { n: o.cost }) + (o.key ? `\n\n${aboutScore(o.key)}` : "")
  });
  const listed = offers.filter(o => (o.what === shelf) && o.affordable), known = spent.now.talents.filter(countsAsTalent).length;
  return {
    left: spent.left, spent: spent.spent, editable, shelf,
    rows: spent.rows.map(r => ({
      index: r.index, label: buyLabel(r), cost: r.cost, wrong: r.wrong, bond: r.buy.what === "bond", truth: r.buy.what === "truth", ...r.buy,
      people: Object.fromEntries([["", loc("Maker.someoneElse")], ...people.map(a => [a.uuid, a.name])]), kinds: choices(["supportive", "rivalry"], "Bond"),
      truths: truths.length ? Object.fromEntries([[-1, loc("Maker.truthNew")], ...truths.map((t, i) => [i, loc("Maker.truthInstead", { text: t })])]) : null,
      abilities: r.buy.what === "archetype" && cat.get(r.buy.key) ? abilitiesOf(cat, cat.get(r.buy.key)).map(a => ({ uuid: a.uuid, name: a.name, on: r.buy.pick === a.uuid })) : null
    })),
    numbers: offers.filter(o => ["attribute", "skill", ...NUMBERS, "bond", "truth"].includes(o.what)).map(chip),
    shelves: LISTS.map(k => ({ key: k, label: loc(`Maker.shelf.${k}`), tip: loc(`Maker.shelfTip.${k}`), on: k === shelf, n: offers.filter(o => (o.what === k) && o.affordable).length })),
    list: await Promise.all(listed.map(async o => ({ what: o.what, key: o.key, name: o.entry.name, cost: o.cost, from: whereFrom(o.entry), text: await wordsOf(o.entry) }))),
    nothing: listed.length ? null : loc(`Maker.noOffers.${shelf}`, { n: known })
  };
}

/** "Fixer, PG 105": where an entry belongs and where to read it. */
export const whereFrom = e => [e.type === "talent" ? (e.system.from || loc(`TalentGroup.${e.system.group}`)) : e.type === "archetype" ? loc(`ArchetypeTier.${e.system.tier}`) : e.type === "glif" ? loc("Fact.complexity", { n: e.system.complexity }) : "", [e.system.source?.book, e.system.source?.page].filter(Boolean).join(" ")].filter(Boolean).join(", ");

/** Change the list of purchases from what was pressed or chosen on the growth page. Returns the new list, or null when nothing changed. */
export function changeBuys(buys, { action, data, name, value }) {
  if ( (action === "buy") && BUYS.includes(data.what) ) return [...buys, { what: data.what, key: data.key ?? "", uuid: "", name: "", kind: "supportive", note: "", text: "", pick: "", replaces: -1 }];
  if ( action === "unbuy" ) return buys.toSpliced(Number(data.index), 1);
  const [, index, field] = name?.match(/^buys\.(\d+)\.(uuid|name|kind|text|pick|replaces)$/) ?? [];
  if ( !field || !buys[index] ) return null;
  const buy = { ...buys[index], [field]: field === "replaces" ? Number(value) : value };
  if ( field === "uuid" ) buy.name = value ? fromUuidSync(value)?.name ?? "" : "";
  return buys.with(Number(index), buy);
}

/**
 * Draw a window again after a field changed. Leaving a field by pressing a button changes the field first,
 * and drawing right then would take the button away from under the press, so wait until it is over.
 */
export function drawAfterPress(app) {
  let pressing = false, waiting = false;
  app.element.addEventListener("pointerdown", () => {
    pressing = true;
    // The click comes right after the release.
    const over = () => setTimeout(() => { pressing = false; if ( waiting ) { waiting = false; if ( app.rendered ) app.render(); } });
    for ( const end of ["pointerup", "pointercancel"] ) window.addEventListener(end, over, { once: true, capture: true });
  }, { capture: true });
  // A moment later even without a press, so the Tab key has reached the next field before this one is replaced.
  return () => { if ( pressing ) waiting = true; else setTimeout(() => app.rendered && app.render()); };
}

/** An entry as it goes onto a character. */
export const itemFrom = (entry, system = {}) => ({ name: entry.name, type: entry.type, img: entry.img, system: { ...foundry.utils.deepClone(entry.system), ...system }, _stats: { compendiumSource: entry.copyOf || entry.uuid } });

/** Give the other character of a new bond the same bond back (PG 118). Only for someone who may change them. */
export async function returnBonds(actor, bonds) {
  for ( const b of bonds ) {
    const other = b.uuid ? await fromUuid(b.uuid) : null;
    if ( (other?.type !== "character") || other.pack || !other.isOwner || (other.uuid === actor.uuid) || other.system.bonds.some(x => x.uuid === actor.uuid) ) continue;
    await other.update({ "system.bonds": [...other.system._source.bonds, { name: actor.name, uuid: actor.uuid, kind: b.kind }] });
  }
}

/* -------------------------------------------- */
/*  The window for a finished character          */
/* -------------------------------------------- */

export class GrowthWindow extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    classes: ["dnm", "dnm-paper", "dnm-maker", "dnm-growing"], tag: "div",
    window: { icon: "ra ra-sprout", resizable: true, contentClasses: ["dnm-page"] }, position: { width: 960, height: 760 },
    actions: { buy: GrowthWindow.#onBuys, unbuy: GrowthWindow.#onBuys, shelf: GrowthWindow.#onShelf, gain: GrowthWindow.#onGain, spend: GrowthWindow.#onSpend, look: (event, target) => lookAt(target) }
  };

  static PARTS = {
    page: { template: template("apps/growth"), templates: [template("parts/maker-growth")], scrollable: [".maker-page"] },
    record: { template: template("apps/maker-record"), scrollable: [""] },
    foot: { template: template("apps/growth-foot") }
  };

  static open(actor) {
    const id = `dnm-growth-${actor.id}`, app = foundry.applications.instances.get(id) ?? new this({ id, actor });
    app.render({ force: true });
    return app;
  }

  constructor({ actor, ...options }) {
    super(options);
    this.actor = actor;
    actor.apps[this.id] = this;
  }

  #buys = [];
  #shelf = "talent";
  #cat = null;

  get title() { return loc("Growth.title", { name: this.actor.name }); }

  /** The character as the rules read it. Its own items are matched to the catalog by where they came from, or by name. */
  #base() {
    const cat = this.#cat, s = this.actor.system, values = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v.value]));
    const same = i => cat.get(i._stats.compendiumSource) ?? cat.list.find(e => (e.type === i.type) && (e.name === i.name)) ?? { uuid: i.uuid, type: i.type, name: i.name, img: i.img, system: i.system.toObject() };
    const of = type => this.actor.items.filter(i => i.type === type).map(same);
    return { attributes: values(s._source.attributes), skills: values(s._source.skills), techLevel: s.techLevel.value, origin: of("origin")[0] ?? null, temperament: of("temperament")[0] ?? null, archetypes: of("archetype"), talents: of("talent"), glifs: of("glif") };
  }

  /** @inheritDoc */
  async _prepareContext() {
    const cat = this.#cat = await loadCatalog(), a = this.actor, s = a.system, base = this.#base(), { now, left, rows } = spendGrowth(cat, base, s.growth.value, this.#buys);
    const wrong = rows.some(r => r.wrong) || (unsaid(cat, rows).length > 0);
    const made = derive({
      resolve: now.attributes.resolve, operate: now.skills.operate, spiritBonus: s.spirit.bonus + now.spirit, supplyBonus: s.supply.bonus + now.supply, techBonus: s.techLevel.bonus + now.tech,
      items: [...a.items.map(i => ({ name: i.name, type: i.type, primary: i.system.primary, modifiers: i.system.modifiers, equipped: i.system.equipped, qualities: Array.isArray(i.system.qualities) ? i.system.qualities.map(q => q.key) : [] })), ...now.talents.slice(base.talents.length).map(t => ({ name: t.name, type: "talent", modifiers: t.system.modifiers }))]
    });
    return {
      root: this.id, growth: await growthPage(cat, { base, budget: s.growth.value, buys: this.#buys, truths: s._source.truths.map(t => t.text), except: a, shelf: this.#shelf, editable: a.isOwner }),
      held: s.growth.value, full: s.growth.value >= GROWTH_MAX, left, canSpend: a.isOwner && this.#buys.length && !wrong, any: this.#buys.length > 0, open: unsaid(cat, rows).map(code => loc(`Maker.open.${code}`)), canBuy: a.isOwner, gains: [1, 2, 3, 5], max: GROWTH_MAX,
      record: {
        name: a.name, img: a.img, ...numberRows({ ...now, before: { ...base.attributes, ...base.skills } }),
        pools: poolRows(made, { spirit: s.spirit.max, supply: s.supply.max, techLevel: s.techLevel.value }),
        lines: [["archetype", now.archetypes], ["talent", now.talents], ["glif", now.glifs]].filter(([, l]) => l.length).map(([type, l]) => ({ label: loc(`Browser.shelf.${type}`), text: l.map(e => e.name).join(", ") }))
      }
    };
  }

  /** @inheritDoc */
  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    const draw = drawAfterPress(this);
    this.element.addEventListener("input", event => {
      const { name, value, tagName } = event.target;
      if ( tagName === "INPUT" ) this.#buys = changeBuys(this.#buys, { name, value }) ?? this.#buys;
    });
    this.element.addEventListener("change", event => {
      const next = changeBuys(this.#buys, event.target);
      if ( next ) { this.#buys = next; draw(); }
    });
  }

  /** @inheritDoc */
  _onClose(options) {
    super._onClose(options);
    delete this.actor.apps[this.id];
  }

  static #onBuys(event, target) {
    this.#buys = changeBuys(this.#buys, { action: target.dataset.action, data: target.dataset }) ?? this.#buys;
    return this.render();
  }

  static #onShelf(event, target) { this.#shelf = target.dataset.shelf; return this.render(); }

  static #onGain(event, target) {
    const { growth } = this.actor.system;
    return this.actor.update({ "system.growth.value": Math.max(0, addGrowth(growth.value, Number(target.dataset.n))) });
  }

  static async #onSpend(event, target) {
    target.disabled = true;
    const a = this.actor, s = a.system, src = s._source, base = this.#base(), { now, rows, left, spent } = spendGrowth(this.#cat, base, s.growth.value, this.#buys);
    if ( !rows.length || rows.some(r => r.wrong) || unsaid(this.#cat, rows).length ) return this.render();
    const truths = [...src.truths], updates = {
      "system.growth.value": left, "system.growth.spent": s.growth.spent + spent, "system.growth.log": [...src.growth.log, ...rows.map(r => ({ what: buyLabel(r), cost: r.cost, note: "" }))],
      "system.spirit.bonus": s.spirit.bonus + now.spirit, "system.supply.bonus": s.supply.bonus + now.supply, "system.techLevel.bonus": s.techLevel.bonus + now.tech,
      "system.bonds": [...src.bonds, ...now.bonds.map(({ name, uuid, kind }) => ({ name, uuid, kind }))]
    };
    for ( const k of ATTRIBUTES ) if ( now.attributes[k] !== base.attributes[k] ) updates[`system.attributes.${k}.value`] = now.attributes[k];
    for ( const k of SKILLS ) if ( now.skills[k] !== base.skills[k] ) updates[`system.skills.${k}.value`] = now.skills[k];
    for ( const t of now.truths ) {
      if ( truths[t.replaces] ) truths[t.replaces] = t.text ? { ...truths[t.replaces], text: t.text } : null;
      else truths.push({ text: t.text, kind: "personal" });
    }
    updates["system.truths"] = truths.filter(Boolean);
    const fresh = [...now.archetypes.slice(base.archetypes.length).map(e => itemFrom(e, { primary: false })), ...now.talents.slice(base.talents.length).map(e => itemFrom(e)), ...now.glifs.slice(base.glifs.length).map(e => itemFrom(e))];
    this.#buys = [];
    await a.update(updates);
    if ( fresh.length ) await a.createEmbeddedDocuments("Item", fresh);
    if ( game.user.isGM ) await returnBonds(a, now.bonds);
    ui.notifications.info(loc("Maker.grown", { name: a.name, n: spent }));
    return this.close();
  }
}

/** Maximum Spirit, maximum Supply and Tech Level, for the record beside the page. */
export function poolRows(made, before = null) {
  const words = (key, value, parts) => tipOf(
    `${loc(`Maker.pool.${key}`)} ${value}`, aboutScore(key),
    parts.length && cameFrom(parts, p => p.label === "base" ? loc(`Adjust.${key}.base`) : (p.label === "bonus" ? loc("Maker.part.growth") : p.label))
  );
  const row = (key, value) => ({ key, label: loc(`Maker.pool.${key}`), value, tip: words(key, value, made[key].parts), changed: before && (before[key] !== value) });
  return [row("spirit", made.spirit.max), row("supply", made.supply.max), row("techLevel", made.techLevel.value)];
}

/** Open the entry behind a button, to read all of it. */
export async function lookAt(target) {
  const doc = await fromUuid(target.closest("[data-uuid]").dataset.uuid);
  return doc ? doc.sheet.render({ force: true }) : warn("Sheet.gone");
}
