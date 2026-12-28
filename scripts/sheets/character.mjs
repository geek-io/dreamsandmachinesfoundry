/** The character sheet: a survivor's own field notebook page (Player's Guide 93-126). */
import { ATTRIBUTES, SKILLS, BOND_KINDS, DEPARTED, TRUTH_KINDS, TRUTH_EFFECTS, QUALITIES } from "../config.mjs?v=0.1.2";
import { SHUT_DOWN } from "../rules/dice.mjs?v=0.1.2";
import { GROWTH_MAX } from "../rules/creation.mjs?v=0.1.2";
import { ask, choices, esc, loc, template, warn } from "../util.mjs?v=0.1.2";
import { openRoll } from "../rolls.mjs?v=0.1.2";
import * as windows from "../apps/dialogs.mjs?v=0.1.2";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const TABS = [["sheet", "ra-compass"], ["gear", "ra-ammo-bag"], ["talents", "ra-lightning-trio"], ["journal", "ra-quill-ink"]];
const ONE_ONLY = ["origin", "temperament"];
const enrich = (text, actor) => foundry.applications.ux.TextEditor.implementation.enrichHTML(text ?? "", { relativeTo: actor, secrets: actor.isOwner });

export class CharacterSheet extends HandlebarsApplicationMixin(foundry.applications.sheets.ActorSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: ["dnm", "dnm-paper", "dnm-character"], position: { width: 820, height: 880 }, window: { resizable: true, contentClasses: ["dnm-page"] },
    form: { submitOnChange: true, closeOnSubmit: false },
    actions: {
      page: CharacterSheet.#onPage, rollScore: CharacterSheet.#onRollScore, spirit: CharacterSheet.#onSpirit, adjust: CharacterSheet.#onAdjust,
      openItem: CharacterSheet.#onOpenItem, deleteItem: CharacterSheet.#onDeleteItem, addItem: CharacterSheet.#onAddItem, useItem: CharacterSheet.#onUseItem,
      equip: CharacterSheet.#onEquip, charge: CharacterSheet.#onCharge, quantity: CharacterSheet.#onQuantity, treat: CharacterSheet.#onTreat, showItem: CharacterSheet.#onShowItem,
      addEntry: CharacterSheet.#onAddEntry, removeEntry: CharacterSheet.#onRemoveEntry, openBond: CharacterSheet.#onOpenBond, defeated: CharacterSheet.#onDefeated,
      window: CharacterSheet.#onWindow
    }
  };

  static PARTS = {
    head: { template: template("actor/character-head") },
    body: { template: template("actor/character-body"), templates: ["parts/item-card", "parts/item-row"].map(template), scrollable: [".dnm-scroll"] }
  };

  #page = "sheet";
  /** Items whose text is unfolded. */
  #open = new Set();

  /** @inheritDoc */
  async _prepareContext(options) {
    const actor = this.document, s = actor.system, src = s._source;
    const of = type => actor.items.filter(i => i.type === type).sort((a, b) => a.sort - b.sort);
    const shut = s.exhaustion.active ? SHUT_DOWN[s.exhaustion.type] : null;
    const words = (sum, key) => loc(`Tip.${key}`, { parts: sum.map(p => `${p.label === "base" ? loc(`Adjust.${key}.base`) : (p.label === "bonus" ? loc("Adjust.bonusPart") : p.label)} ${p.value}`).join(", ") || "0" });
    const line = (type, item) => ({ type, label: game.i18n.localize(`TYPES.Item.${type}`), tip: loc(`Tip.item.${type}`), id: item?.id, name: item?.name, truth: item?.system.truth, addTip: loc("Sheet.addTip", { type: game.i18n.localize(`TYPES.Item.${type}`) }) });
    const archetypes = of("archetype").sort((a, b) => b.system.primary - a.system.primary);
    const cards = await Promise.all([...of("weapon"), ...of("armor")].map(i => this.#card(i)));
    return Object.assign(await super._prepareContext(options), {
      actor, system: s, src, editable: this.isEditable, isGM: game.user.isGM, rootId: this.id, page: this.#page,
      tabs: TABS.map(([key, icon]) => ({ key, icon, label: loc(`Page.${key}`), tip: loc(`Page.${key}Tip`), on: key === this.#page })),
      on: { [this.#page]: true },
      identity: [line("origin", of("origin")[0]), ...(archetypes.length ? archetypes.map(a => line("archetype", a)) : [line("archetype")]), line("temperament", of("temperament")[0])],
      attributes: ATTRIBUTES.map(key => ({ key, label: loc(`Attribute.${key}`), tip: loc(`Tip.attribute.${key}`), value: src.attributes[key].value, shut: shut === key })),
      skills: SKILLS.map(key => ({ key, label: loc(`Skill.${key}`), tip: loc(`Tip.skill.${key}`), value: src.skills[key].value })),
      spirits: Array.from({ length: Math.max(s.spirit.max, s.spirit.value) }, (_, i) => ({ n: i + 1, on: i < s.spirit.value, over: i >= s.spirit.max })),
      spiritTip: words(s.spirit.parts, "spirit"), supplyTip: words(s.supply.parts, "supply"), techTip: words(s.techLevel.parts, "techLevel"), growthMax: GROWTH_MAX,
      showScards: (s.scards > 0) || (of("origin")[0]?.system.currency === "scards"),
      exhaustion: s.exhaustion.active ? { name: loc(`Exhaustion.${s.exhaustion.type}.name`), text: loc("Exhaustion.banner", { attribute: loc(`Attribute.${shut}`) }) } : null,
      ready: cards.filter(c => c.equipped), stowed: cards.filter(c => !c.equipped), anyCards: cards.length > 0,
      gear: await Promise.all(of("gear").map(i => this.#row(i))), secrets: await Promise.all([...of("glif"), ...of("pattern")].map(i => this.#row(i))),
      talents: await Promise.all(of("talent").map(i => this.#row(i))),
      injuries: of("injury").map(i => ({ id: i.id, name: i.name, rating: i.system.rating, treated: i.system.state === "treated", delayed: i.system.delayed, text: this.#injuryText(i.system) })),
      truths: src.truths.map((t, index) => ({ ...t, index })), given: actor.allTruths.filter(t => ["origin", "archetype", "temperament"].includes(t.from)).map(t => ({ text: t.text, from: game.i18n.localize(`TYPES.Item.${t.from}`) })),
      bonds: src.bonds.map((b, index) => ({ ...b, index })),
      choices: { bonds: choices(BOND_KINDS, "Bond"), departed: Object.fromEntries(DEPARTED.map(d => [d, loc(`Departed.${d || "here"}`)])), kinds: choices(TRUTH_KINDS, "TruthKind"), effects: Object.fromEntries(["", ...TRUTH_EFFECTS].map(e => [e, loc(`Truth.${e || "any"}`)])) },
      log: src.growth.log.map((g, index) => ({ ...g, index })),
      biography: await enrich(s.biography, actor), gmNotes: game.user.isGM ? await enrich(s.gmNotes, actor) : null
    });
  }

  #injuryText(i) {
    if ( i.delayed ) return loc("Injury.delayed");
    if ( i.state === "treated" ) return loc("Injury.treated", { done: i.bedsDone, needed: i.bedsNeeded });
    return loc(i.nonLethal ? "Injury.nonLethal" : "Injury.untreated");
  }

  /** What a weapon or armor card prints. */
  async #card(item) {
    const s = item.system, powered = s.powered, techOver = s.stock.techLevel > this.document.system.techLevel.value;
    const quality = q => (q.key in QUALITIES[item.type]) ? { name: loc(`Quality.${q.key}.name`), tip: loc(`Quality.${q.key}.tip`) } : { name: q.key, tip: loc("Quality.other") };
    return {
      id: item.id, name: item.name, type: item.type, isWeapon: item.type === "weapon", equipped: s.equipped, usable: item.usable, sacrificed: s.sacrificed, tech: s.stock.techLevel, techOver,
      damage: s.damage?.map(d => ({ mode: loc(`Mode.${d.mode}`), text: `${d.injury || loc("Injury.unnamed")} ${d.rating}${d.count > 1 ? ` ×${d.count}` : ""}${d.special ? ` (${d.special})` : ""}` })),
      protection: s.protection, qualities: (s.qualities ?? []).map(quality), ammo: item.hasQuality("ammo"), quantity: s.stock.quantity,
      powered, charged: s.power.charged, recharge: powered ? loc(`Recharge.${s.power.recharge}`) : "", open: this.#open.has(item.id), text: this.#open.has(item.id) ? await enrich(s.description, item) : null
    };
  }

  async #row(item) {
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
      canRoll: (item.type === "gear") && item.usable, open, text: open ? (await enrich(s.description, item)) || loc("Sheet.noText") : null
    };
  }

  /** @inheritDoc */
  _processFormData(event, form, formData) {
    const data = super._processFormData(event, form, formData), src = this.document.system._source;
    // Rows come back keyed by number. Put them on top of what the row already holds, so fields the page does not show are kept.
    for ( const path of ["truths", "bonds", "growth.log"] ) {
      const sent = foundry.utils.getProperty(data, `system.${path}`);
      if ( !sent || Array.isArray(sent) ) continue;
      foundry.utils.setProperty(data, `system.${path}`, foundry.utils.getProperty(src, path).map((row, i) => ({ ...row, ...(sent[i] ?? {}) })));
    }
    return data;
  }

  /* -------------------------------------------- */
  /*  Drops                                       */
  /* -------------------------------------------- */

  /** @inheritDoc */
  async _onDropItem(event, item) {
    const actor = this.document;
    if ( !actor.isOwner ) return null;
    if ( item.parent?.uuid === actor.uuid ) return super._onDropItem(event, item);
    if ( ["ability", "action", "structure", "hazard"].includes(item.type) ) return warn("Sheet.notForCharacters", { type: game.i18n.localize(`TYPES.Item.${item.type}`) });
    if ( item.type === "injury" ) return actor.takeInjury({ name: item.name, ...item.system.toObject() });
    if ( ONE_ONLY.includes(item.type) ) {
      const old = actor.items.filter(i => i.type === item.type);
      if ( old.length ) {
        const sure = await ask({ title: item.name, content: `<p>${esc(loc("Sheet.replace", { old: old[0].name, item: item.name }))}</p>`, buttons: [{ action: "yes", label: loc("Sheet.doReplace"), tip: loc("Sheet.doReplaceTip"), icon: "ra ra-cycle", default: true }] });
        if ( !sure ) return null;
        await actor.deleteEmbeddedDocuments("Item", old.map(i => i.id));
      }
    }
    return super._onDropItem(event, item);
  }

  /** A character dropped here becomes a bond (PG 92). */
  async _onDropActor(event, other) {
    const actor = this.document;
    if ( !actor.isOwner || (other.uuid === actor.uuid) || actor.system.bonds.some(b => b.uuid === other.uuid) ) return null;
    await actor.update({ "system.bonds": [...actor.system._source.bonds, { name: other.name, uuid: other.uuid }] });
    return other;
  }

  /* -------------------------------------------- */
  /*  Buttons                                     */
  /* -------------------------------------------- */

  #item(target) { return this.document.items.get(target.closest("[data-id]")?.dataset.id); }

  static #onPage(event, target) { this.#page = target.dataset.page; this.render(); }
  static #onRollScore(event, target) { return openRoll(this.document, { [target.dataset.kind]: target.dataset.key }); }
  static #onAdjust(event, target) { return windows.adjust(this.document, target.dataset.key); }
  static #onWindow(event, target) { return windows[target.dataset.window]?.(this.document); }
  static #onOpenItem(event, target) { this.#item(target)?.sheet.render({ force: true }); }
  static #onDeleteItem(event, target) { return this.#item(target)?.deleteDialog(); }
  static #onUseItem(event, target) { return openRoll(this.document, { itemId: this.#item(target).id, ...(this.#item(target).type === "weapon" ? { skill: "fight" } : this.#helped(this.#item(target))) }); }
  static #onDefeated() { return this.document.update({ "system.defeated": !this.document.system.defeated, "system.dying": false }); }

  /** The attribute and skill a tool says it helps with. */
  #helped(item) {
    const { attribute, skill } = item.system.helps ?? {};
    return { ...(attribute ? { attribute } : {}), ...(skill ? { skill } : {}) };
  }

  /** Click a hexagon to have that much Spirit; click the last lit one to lose it. */
  static #onSpirit(event, target) {
    const n = Number(target.dataset.n), now = this.document.system.spirit.value;
    return this.document.update({ "system.spirit.value": n === now ? n - 1 : n });
  }

  static #onAddItem(event, target) {
    const type = target.dataset.type;
    return this.document.createEmbeddedDocuments("Item", [{ type, name: loc("Sheet.newItem", { type: game.i18n.localize(`TYPES.Item.${type}`) }) }], { renderSheet: true });
  }

  static #onEquip(event, target) { const i = this.#item(target); return i.update({ "system.stock.equipped": !i.system.stock.equipped }); }
  static #onCharge(event, target) { const i = this.#item(target); return i.update({ "system.power.charged": !i.system.power.charged }); }
  static #onQuantity(event, target) { const i = this.#item(target); return i.update({ "system.stock.quantity": Math.max(0, i.system.stock.quantity + Number(target.dataset.delta)) }); }
  static #onTreat(event, target) { const i = this.#item(target); return i.update({ "system.state": i.system.state === "treated" ? "untreated" : "treated" }); }

  static #onShowItem(event, target) {
    const { id } = this.#item(target);
    if ( !this.#open.delete(id) ) this.#open.add(id);
    this.render();
  }

  static #onAddEntry(event, target) {
    const { path } = target.dataset;
    return this.document.update({ [`system.${path}`]: [...foundry.utils.getProperty(this.document.system._source, path), {}] });
  }

  static #onRemoveEntry(event, target) {
    const { path, index } = target.dataset;
    return this.document.update({ [`system.${path}`]: foundry.utils.getProperty(this.document.system._source, path).toSpliced(Number(index), 1) });
  }

  static async #onOpenBond(event, target) {
    const other = await fromUuid(target.dataset.uuid);
    if ( other ) other.sheet.render({ force: true });
    else warn("Sheet.gone");
  }
}
