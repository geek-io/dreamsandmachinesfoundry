import { SYSTEM_ID } from "../config.mjs?v=0.1.5";

/** Map pins. A pin on a map from our compendium opens its page there, so nothing has to be imported first. */
export class DnmNote extends foundry.canvas.placeables.Note {
  /** The compendium page this pin stands for, unless its journal has been brought into the world. */
  get packPage() { return this.document.entry ? null : (this.document.getFlag(SYSTEM_ID, "page") ?? null); }

  /** These pages give the adventure away, so players see the pin only once the GM has imported and shared its journal. */
  get isVisible() { return (this.packPage && !game.user.isGM) ? false : super.isVisible; }

  /** @override */
  _canView(user) { return this.packPage ? game.user.isGM : super._canView(user); }

  /** @override */
  _onClickLeft2(event) {
    const uuid = this.packPage;
    if ( !uuid ) return super._onClickLeft2(event);
    return this.#openPage(uuid);
  }

  async #openPage(uuid) {
    const page = await fromUuid(uuid);
    if ( !page ) return ui.notifications.warn(game.i18n.localize("DNM.Map.noPage"));
    return page.parent.sheet.render({ force: true, pageId: page.id });
  }
}
