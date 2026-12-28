/** A plain, working sheet for NPCs, vehicles and settlements. Their own card sheets come in a later version. */
import { ACTOR_FIELDS, collect, prepareSections } from "./fields.mjs?v=0.1.2";
import { ROW_ACTIONS } from "./item.mjs?v=0.1.2";
import { loc, template } from "../util.mjs?v=0.1.2";
import { openRoll } from "../rolls.mjs?v=0.1.2";
import { takeHit } from "../apps/dialogs.mjs?v=0.1.2";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const HOLDS = { npc: ["action", "ability", "weapon", "armor", "gear", "injury"], vehicle: ["weapon", "gear", "injury"], settlement: ["structure"] };

export class PlainActorSheet extends HandlebarsApplicationMixin(foundry.applications.sheets.ActorSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: ["dnm", "dnm-paper", "dnm-gm", "dnm-item"], position: { width: 640, height: 720 }, window: { resizable: true },
    form: { submitOnChange: true, closeOnSubmit: false },
    actions: {
      ...ROW_ACTIONS,
      openItem(event, target) { this.document.items.get(target.dataset.id)?.sheet.render({ force: true }); },
      deleteItem(event, target) { return this.document.items.get(target.dataset.id)?.deleteDialog(); },
      addItem(event, target) { return this.document.createEmbeddedDocuments("Item", [{ type: target.dataset.type, name: loc("Sheet.newItem", { type: game.i18n.localize(`TYPES.Item.${target.dataset.type}`) }) }], { renderSheet: true }); },
      useItem(event, target) { return openRoll(this.document, { itemId: target.dataset.id }); },
      roll() { return openRoll(this.document); },
      hit() { return takeHit(this.document); }
    }
  };

  static PARTS = { sheet: { template: template("actor/plain"), templates: ["parts/fields", "parts/field"].map(template), scrollable: [".dnm-scroll"] } };

  get #spec() { return ACTOR_FIELDS[this.document.type] ?? []; }

  /** @inheritDoc */
  async _prepareContext(options) {
    const actor = this.document, enrich = text => foundry.applications.ux.TextEditor.implementation.enrichHTML(text, { relativeTo: actor, secrets: actor.isOwner });
    return Object.assign(await super._prepareContext(options), {
      actor, system: actor.system, editable: this.isEditable, isGM: game.user.isGM, rootId: this.id, typeLabel: game.i18n.localize(`TYPES.Actor.${actor.type}`), tip: loc(`Tip.actor.${actor.type}`),
      sections: prepareSections(this.#spec, actor.system._source, !this.isEditable), canRoll: actor.type === "npc", canBeHit: actor.type !== "settlement",
      groups: HOLDS[actor.type].map(type => ({
        type, label: loc(`Many.${type}`), addTip: loc("Sheet.addTip", { type: game.i18n.localize(`TYPES.Item.${type}`) }),
        items: actor.items.filter(i => i.type === type).map(i => ({ id: i.id, name: i.name, img: i.img, usable: ["action", "weapon"].includes(type) }))
      })),
      description: await enrich(actor.system.description), gmNotes: game.user.isGM ? await enrich(actor.system.gmNotes) : null
    });
  }

  /** @inheritDoc */
  _processFormData(event, form, formData) {
    return collect(this.#spec, this.document.system._source, super._processFormData(event, form, formData));
  }
}
