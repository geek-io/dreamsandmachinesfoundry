import { iconFor } from "../config.mjs?v=0.1.7";

export class DnmItem extends Item {
  /** @inheritDoc */
  async _preCreate(data, options, user) {
    if ( (await super._preCreate(data, options, user)) === false ) return false;
    if ( !data.img || (data.img === Item.DEFAULT_ICON) ) this.updateSource({ img: iconFor(this.type) });
  }

  /** @inheritDoc */
  _onCreate(data, options, userId) {
    super._onCreate(data, options, userId);
    // A temperament says which kind of exhaustion this character suffers by default (PG 80).
    if ( (userId === game.user.id) && (this.type === "temperament") && (this.actor?.type === "character") ) {
      this.actor.update({ "system.exhaustion.type": this.system.exhaustion });
    }
  }

  /** Does it carry this quality? */
  hasQuality(key) { return !!this.system.qualities?.some(q => q.key === key); }

  /** An action with nothing to roll, such as a retreat, is only announced. */
  get rollable() {
    const { damage, attribute, skill } = this.system;
    return !!(damage?.length || attribute || skill);
  }

  /** A powered item that is flat cannot be used at all until it recharges (PG 134). */
  get usable() {
    const { power, stock } = this.system;
    if ( power && (power.recharge !== "none") && !power.charged ) return false;
    return !(stock && this.hasQuality("ammo") && (stock.quantity < 1));
  }
}
