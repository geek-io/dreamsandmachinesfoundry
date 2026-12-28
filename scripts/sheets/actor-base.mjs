/** What the character, NPC and vehicle sheets share: pages, item cards and rows, truths, injuries and the buttons on them. */
import { ATTRIBUTES, SKILLS, TRUTH_KINDS, TRUTH_EFFECTS, QUALITIES } from "../config.mjs?v=0.1.4";
import { choices, loc, template } from "../util.mjs?v=0.1.4";
import { openRoll } from "../rolls.mjs?v=0.1.4";
import { collect, prepareSections } from "./fields.mjs?v=0.1.4";
import * as windows from "../apps/dialogs.mjs?v=0.1.4";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { getProperty, setProperty } = foundry.utils;
export const enrich = (text, relativeTo) => foundry.applications.ux.TextEditor.implementation.enrichHTML(text ?? "", { relativeTo, secrets: relativeTo.isOwner });
/** The parts a sheet's body may be built from. */
export const PARTIALS = ["scores", "truths", "injuries", "item-card", "item-row", "fields", "field"].map(name => template(`parts/${name}`));
/** Buttons that change nothing, so someone who may only look can still press them. */
const FREE = ["page", "showItem", "openItem", "openActor"];

export class DnmActorSheet extends HandlebarsApplicationMixin(foundry.applications.sheets.ActorSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: ["dnm", "dnm-paper", "dnm-actor"], position: { width: 820, height: 880 }, window: { resizable: true, contentClasses: ["dnm-page"] },
    form: { submitOnChange: true, closeOnSubmit: false },
    actions: {
      page: DnmActorSheet.#onPage, rollScore: DnmActorSheet.#onRollScore, window: DnmActorSheet.#onWindow, points: DnmActorSheet.#onPoints,
      openItem: DnmActorSheet.#onOpenItem, deleteItem: DnmActorSheet.#onDeleteItem, addItem: DnmActorSheet.#onAddItem, useItem: DnmActorSheet.#onUseItem, showItem: DnmActorSheet.#onShowItem,
      equip: DnmActorSheet.#onEquip, charge: DnmActorSheet.#onCharge, quantity: DnmActorSheet.#onQuantity, treat: DnmActorSheet.#onTreat,
      addEntry: DnmActorSheet.#onAddEntry, removeEntry: DnmActorSheet.#onRemoveEntry, openActor: DnmActorSheet.#onOpenActor
    }
  };

  /** Pages as [key, icon]. The first one opens. */
  static TABS = [];
  /** Lists the pages edit row by row. */
  static LISTS = ["truths"];
  /** Fields laid out by fields.mjs, if the sheet has any. */
  static FIELDS = [];

  #page = this.constructor.TABS[0][0];
  /** Items whose text is unfolded. */
  #open = new Set();

  /** Buttons that stay alive on a sheet someone may only look at. */
  get freeActions() { return FREE; }

  /** @inheritDoc */
  _toggleDisabled(disabled) {
    super._toggleDisabled(disabled);
    if ( !disabled ) return;
    const free = this.freeActions;
    for ( const button of this.element.querySelectorAll(".window-content button[data-action]") ) if ( free.includes(button.dataset.action) ) button.disabled = false;
  }

  /** @inheritDoc */
  async _prepareContext(options) {
    const actor = this.document, s = actor.system, src = s._source;
    return Object.assign(await super._prepareContext(options), {
      actor, system: s, src, editable: this.isEditable, isGM: game.user.isGM, rootId: this.id, page: this.#page,
      tabs: this.constructor.TABS.map(([key, icon]) => ({ key, icon, label: loc(`Page.${key}`), tip: loc(`Page.${key}Tip`), on: key === this.#page })),
      on: { [this.#page]: true },
      truths: src.truths.map((t, index) => ({ ...t, index })), injuries: this.itemsOf("injury").map(i => ({ id: i.id, name: i.name, rating: i.system.rating, treated: i.system.state === "treated", delayed: i.system.delayed, text: this.#injuryText(i.system) })),
      sections: prepareSections(this.constructor.FIELDS, src, !this.isEditable),
      gmNotes: game.user.isGM ? await enrich(s.gmNotes, actor) : null
    });
  }

  itemsOf(type) { return this.document.items.filter(i => i.type === type).sort((a, b) => a.sort - b.sort); }

  itemAt(target) { return this.document.items.get(target.closest("[data-id]")?.dataset.id); }

  get truthChoices() {
    return { kinds: choices(TRUTH_KINDS, "TruthKind"), effects: Object.fromEntries(["", ...TRUTH_EFFECTS].map(e => [e, loc(`Truth.${e || "any"}`)])) };
  }

  /** The four attributes and seven skills. An empty one is a score this actor does not have. */
  scores({ min = 0, shut = null } = {}) {
    const { attributes, skills } = this.document.system._source;
    const tip = kind => loc(min ? `Tip.${kind}Value` : "Npc.scoreTip");
    return {
      attributes: ATTRIBUTES.map(key => ({ key, label: loc(`Attribute.${key}`), tip: loc(`Tip.attribute.${key}`), value: attributes[key].value, none: attributes[key].value === null, shut: shut === key, min, max: min ? 16 : 30, valueTip: tip("attribute") })),
      skills: SKILLS.map(key => ({ key, label: loc(`Skill.${key}`), tip: loc(`Tip.skill.${key}`), value: skills[key].value, none: skills[key].value === null, min, max: min ? 6 : 20, valueTip: tip("skill") }))
    };
  }

  /** Hexagons for a pool: `on` up to its value. */
  points(value, max) { return Array.from({ length: Math.max(max, value) }, (_, i) => ({ n: i + 1, on: i < value, over: i >= max })); }

  #injuryText(i) {
    if ( i.delayed ) return loc("Injury.delayed");
    if ( i.state === "treated" ) return loc("Injury.treated", { done: i.bedsDone, needed: i.bedsNeeded });
    return loc(i.nonLethal ? "Injury.nonLethal" : "Injury.untreated");
  }

  /** The parts of a weapon or an action that say what it does. */
  attackParts({ damage, qualities }, set) {
    const named = key => (key in QUALITIES[set]) ? loc(`Quality.${key}.name`) : key;
    const quality = q => (q.key in QUALITIES[set]) ? { name: loc(`Quality.${q.key}.name`) + (q.value ? ` ${q.value}` : ""), tip: loc(`Quality.${q.key}.tip`) } : { name: q.key, tip: loc("Quality.other") };
    return {
      damage: damage?.map(d => ({ mode: loc(`Mode.${d.mode}`), text: `${d.injury || loc("Injury.unnamed")} ${d.rating}${d.count > 1 ? ` ×${d.count}` : ""}${(d.special || d.qualities?.length) ? ` (${[...(d.qualities ?? []).map(named), d.special].filter(Boolean).join(", ")})` : ""}` })),
      qualities: (qualities ?? []).map(quality)
    };
  }

  /** What a weapon or armor card prints. */
  async card(item) {
    const s = item.system, powered = s.powered, own = this.document.system.techLevel?.value;
    return {
      id: item.id, name: item.name, type: item.type, canAttack: (item.type === "weapon") && this.isEditable, equipped: s.equipped, usable: item.usable, sacrificed: s.sacrificed, tech: s.stock.techLevel, techOver: s.stock.techLevel > (own ?? Infinity),
      ...this.attackParts(s, item.type), protection: s.protection, ammo: item.hasQuality("ammo"), quantity: s.stock.quantity,
      powered, charged: s.power.charged, recharge: powered ? loc(`Recharge.${s.power.recharge}`) : "", open: this.#open.has(item.id), text: this.#open.has(item.id) ? await enrich(s.description, item) : null
    };
  }

  /** What one line of the item lists prints. */
  async row(item) {
    const s = item.system, open = this.#open.has(item.id), facts = [];
    if ( item.type === "gear" ) facts.push(loc(`GearKind.${s.kind}`), loc("Fact.tech", { n: s.stock.techLevel }));
    if ( s.fromSupply ) facts.push(loc("Fact.fromSupply"));
    if ( item.type === "glif" ) facts.push(loc("Fact.complexity", { n: s.complexity }));
    if ( item.type === "pattern" ) facts.push(loc(`PatternKind.${s.kind}`), ...(s.fragments.needed ? [loc("Fact.fragments", s.fragments)] : []));
    if ( item.type === "talent" ) {
      if ( s.from ) facts.push(s.from);
      if ( s.ranks.max > 1 ) facts.push(loc("Fact.rank", s.ranks));
      for ( const k of ["spirit", "momentum", "threat"] ) if ( s.cost[k] ) facts.push(loc(`Fact.${k}`, { n: s.cost[k] }));
      if ( s.uses.max ) facts.push(loc("Fact.uses", { ...s.uses, per: loc(`Per.${s.uses.per || "scene"}`) }));
    }
    return {
      id: item.id, name: item.name, img: item.img, facts: facts.join(", "), quantity: s.stock?.quantity, stock: !!s.stock, equipped: s.equipped, powered: s.powered, charged: s.power?.charged,
      canRoll: (item.type === "gear") && item.usable && this.document.canRoll, open, text: open ? (await enrich(s.description, item)) || loc("Sheet.noText") : null
    };
  }

  /** @inheritDoc */
  _processFormData(event, form, formData) {
    const data = collect(this.constructor.FIELDS, this.document.system._source, super._processFormData(event, form, formData)), src = this.document.system._source;
    // Rows come back keyed by number. Put them on top of what the row already holds, so fields the page does not show are kept.
    for ( const path of this.constructor.LISTS ) {
      const sent = getProperty(data, `system.${path}`);
      if ( !sent || Array.isArray(sent) ) continue;
      setProperty(data, `system.${path}`, getProperty(src, path).map((row, i) => ({ ...row, ...(sent[i] ?? {}) })));
    }
    return data;
  }

  /** Roll with an item: what it says it uses, or Fight for a weapon. */
  rollItem(item) {
    const { attribute, skill } = item.system.helps ?? item.system;
    return openRoll(this.document, { itemId: item.id, ...(item.type === "weapon" ? { skill: "fight" } : { ...(attribute ? { attribute } : {}), ...(skill ? { skill } : {}) }) });
  }

  /* -------------------------------------------- */
  /*  Buttons                                     */
  /* -------------------------------------------- */

  static #onPage(event, target) { this.#page = target.dataset.page; this.render(); }
  static #onRollScore(event, target) { return openRoll(this.document, { [target.dataset.kind]: target.dataset.key }); }
  static #onWindow(event, target) { return windows[target.dataset.window]?.(this.document); }

  /** Click a hexagon to fill up to it; click the last lit one to put it out. */
  static #onPoints(event, target) {
    const n = Number(target.dataset.n), { path } = target.dataset;
    return this.document.update({ [`system.${path}`]: n === getProperty(this.document.system, path) ? n - 1 : n });
  }

  static #onOpenItem(event, target) { this.itemAt(target)?.sheet.render({ force: true }); }
  static #onDeleteItem(event, target) { return this.itemAt(target)?.deleteDialog(); }
  static #onUseItem(event, target) { return this.rollItem(this.itemAt(target)); }
  static #onEquip(event, target) { const i = this.itemAt(target); return i.update({ "system.stock.equipped": !i.system.stock.equipped }); }
  static #onCharge(event, target) { const i = this.itemAt(target); return i.update({ "system.power.charged": !i.system.power.charged }); }
  static #onQuantity(event, target) { const i = this.itemAt(target); return i.update({ "system.stock.quantity": Math.max(0, i.system.stock.quantity + Number(target.dataset.delta)) }); }
  static #onTreat(event, target) { const i = this.itemAt(target); return i.update({ "system.state": i.system.state === "treated" ? "untreated" : "treated" }); }

  static #onAddItem(event, target) {
    const { type } = target.dataset;
    return this.document.createEmbeddedDocuments("Item", [{ type, name: loc("Sheet.newItem", { type: game.i18n.localize(`TYPES.Item.${type}`) }) }], { renderSheet: true });
  }

  static #onShowItem(event, target) {
    const { id } = this.itemAt(target);
    if ( !this.#open.delete(id) ) this.#open.add(id);
    this.render();
  }

  static #onAddEntry(event, target) {
    const { path } = target.dataset;
    return this.document.update({ [`system.${path}`]: [...getProperty(this.document.system._source, path), {}] });
  }

  static #onRemoveEntry(event, target) {
    const { path, index } = target.dataset;
    return this.document.update({ [`system.${path}`]: getProperty(this.document.system._source, path).toSpliced(Number(index), 1) });
  }

  static async #onOpenActor(event, target) {
    const other = await fromUuid(target.dataset.uuid);
    if ( other ) other.sheet.render({ force: true });
    else ui.notifications.warn(loc("Sheet.gone"));
  }
}
