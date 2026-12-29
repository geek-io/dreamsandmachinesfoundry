/** The sheet for every item type. What each type shows is listed in fields.mjs. */
import { ITEM_FIELDS, collect, prepareSections } from "./fields.mjs?v=0.1.9";
import { loc, template, warn } from "../util.mjs?v=0.1.9";

const { HandlebarsApplicationMixin } = foundry.applications.api;

/** Add and remove rows of a list, and open or drop the entries of a grant list. Shared with the plain actor sheets. */
export const ROW_ACTIONS = {
  async addRow(event, target) {
    const list = foundry.utils.getProperty(this.document.system._source, target.dataset.path) ?? [];
    await this.document.update({ [`system.${target.dataset.path}`]: [...list, {}] });
  },
  async removeRow(event, target) {
    const list = foundry.utils.getProperty(this.document.system._source, target.dataset.path) ?? [];
    await this.document.update({ [`system.${target.dataset.path}`]: list.toSpliced(Number(target.dataset.index), 1) });
  },
  async clearLink(event, target) {
    await this.document.update({ [`system.${target.dataset.path}`]: "" });
  },
  async openGrant(event, target) {
    const doc = await fromUuid(target.dataset.uuid);
    if ( doc ) doc.sheet.render({ force: true });
    else warn("Sheet.gone");
  }
};

export class DnmItemSheet extends HandlebarsApplicationMixin(foundry.applications.sheets.ItemSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: ["dnm", "dnm-paper", "dnm-item"], position: { width: 560, height: 640 }, window: { resizable: true },
    form: { submitOnChange: true, closeOnSubmit: false }, actions: ROW_ACTIONS
  };

  static PARTS = { sheet: { template: template("item/item"), templates: ["parts/fields", "parts/field"].map(template), scrollable: [".dnm-scroll"] } };

  get #spec() { return ITEM_FIELDS[this.document.type] ?? []; }

  /** @inheritDoc */
  async _prepareContext(options) {
    const item = this.document;
    return Object.assign(await super._prepareContext(options), {
      item, system: item.system, editable: this.isEditable, typeLabel: game.i18n.localize(`TYPES.Item.${item.type}`), tip: loc(`Tip.item.${item.type}`),
      sections: prepareSections(this.#spec, item.system._source, !this.isEditable), rootId: this.id,
      description: await foundry.applications.ux.TextEditor.implementation.enrichHTML(item.system.description, { relativeTo: item, secrets: item.isOwner }),
      machine: ["glif", "pattern"].includes(item.type)
    });
  }

  /** @inheritDoc */
  _processFormData(event, form, formData) {
    return collect(this.#spec, this.document.system._source, super._processFormData(event, form, formData));
  }

  /** An item dropped here joins the list it was dropped on, or the first list there is. */
  async _onDropItem(event, dropped) {
    const lists = this.#spec.flatMap(s => s.fields).filter(f => f.kind === "grants");
    if ( !lists.length || !this.isEditable || (dropped.uuid === this.document.uuid) ) return;
    const at = event.target.closest?.("[data-grants]")?.dataset.grants;
    const path = lists.find(l => l.path === at)?.path ?? lists[0].path;
    const list = foundry.utils.getProperty(this.document.system._source, path);
    if ( list.some(g => g.uuid === dropped.uuid) ) return;
    await this.document.update({ [`system.${path}`]: [...list, { uuid: dropped.uuid, name: dropped.name, choose: "" }] });
  }
}

