/** The character sheet: a survivor's own field notebook page (Player's Guide 93-126). */
import { BOND_KINDS, DEPARTED } from "../config.mjs?v=0.1.9";
import { SHUT_DOWN } from "../rules/dice.mjs?v=0.1.9";
import { GROWTH_MAX } from "../rules/creation.mjs?v=0.1.9";
import { ask, choices, enrich, esc, loc, template, warn } from "../util.mjs?v=0.1.9";
import { DnmActorSheet, PARTIALS } from "./actor-base.mjs?v=0.1.9";
import * as windows from "../apps/dialogs.mjs?v=0.1.9";

const TABS = [["sheet", "ra-compass"], ["gear", "ra-ammo-bag"], ["talents", "ra-lightning-trio"], ["journal", "ra-quill-ink"]];
const ONE_ONLY = ["origin", "temperament"];

export class CharacterSheet extends DnmActorSheet {
  static DEFAULT_OPTIONS = {
    classes: ["dnm-character"],
    actions: { adjust: CharacterSheet.#onAdjust, defeated: CharacterSheet.#onDefeated }
  };

  static TABS = TABS;
  static LISTS = ["truths", "bonds", "growth.log"];

  static PARTS = {
    head: { template: template("actor/character-head") },
    body: { template: template("actor/character-body"), templates: PARTIALS, scrollable: [".dnm-scroll"] }
  };

  /** @inheritDoc */
  async _prepareContext(options) {
    const actor = this.document, s = actor.system, src = s._source;
    const of = type => this.itemsOf(type);
    const shut = s.exhaustion.active ? SHUT_DOWN[s.exhaustion.type] : null;
    const words = (sum, key) => loc(`Tip.${key}`, { parts: sum.map(p => `${p.label === "base" ? loc(`Adjust.${key}.base`) : (p.label === "bonus" ? loc("Adjust.bonusPart") : p.label)} ${p.value}`).join(", ") || "0" });
    const line = (type, item) => ({ type, label: game.i18n.localize(`TYPES.Item.${type}`), tip: loc(`Tip.item.${type}`), id: item?.id, name: item?.name, truth: item?.system.truth === item?.name ? "" : item?.system.truth, addTip: loc("Sheet.addTip", { type: game.i18n.localize(`TYPES.Item.${type}`) }) });
    const archetypes = of("archetype").sort((a, b) => b.system.primary - a.system.primary);
    const cards = await Promise.all([...of("weapon"), ...of("armor")].map(i => this.card(i)));
    return Object.assign(await super._prepareContext(options), {
      identity: [line("origin", of("origin")[0]), ...(archetypes.length ? archetypes.map(a => line("archetype", a)) : [line("archetype")]), line("temperament", of("temperament")[0])],
      ...this.scores({ min: 1, shut }),
      spirits: this.points(s.spirit.value, s.spirit.max),
      spiritTip: words(s.spirit.parts, "spirit"), supplyTip: words(s.supply.parts, "supply"), techTip: words(s.techLevel.parts, "techLevel"), growthMax: GROWTH_MAX,
      showScards: (s.scards > 0) || (of("origin")[0]?.system.currency === "scards"),
      exhaustion: s.exhaustion.active ? { name: loc(`Exhaustion.${s.exhaustion.type}.name`), text: loc("Exhaustion.banner", { attribute: loc(`Attribute.${shut}`) }) } : null,
      ready: cards.filter(c => c.equipped), stowed: cards.filter(c => !c.equipped), anyCards: cards.length > 0,
      gear: await Promise.all(of("gear").map(i => this.row(i))), secrets: await Promise.all([...of("glif"), ...of("pattern")].map(i => this.row(i))),
      talents: await Promise.all(of("talent").map(i => this.row(i))),
      given: actor.allTruths.filter(t => ["origin", "archetype", "temperament"].includes(t.from)).map(t => ({ text: t.text, from: game.i18n.localize(`TYPES.Item.${t.from}`) })),
      bonds: src.bonds.map((b, index) => ({ ...b, index })),
      choices: { bonds: choices(BOND_KINDS, "Bond"), departed: Object.fromEntries(DEPARTED.map(d => [d, loc(`Departed.${d || "here"}`)])), ...this.truthChoices },
      log: src.growth.log.map((g, index) => ({ ...g, index })),
      biography: await enrich(s.biography, actor)
    });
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

  static #onAdjust(event, target) { return windows.adjust(this.document, target.dataset.key); }
  static #onDefeated() { return this.document.update({ "system.defeated": !this.document.system.defeated, "system.dying": false }); }
}
