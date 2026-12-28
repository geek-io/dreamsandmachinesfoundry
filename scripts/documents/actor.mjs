import { SYSTEM_ID, iconFor } from "../config.mjs?v=0.1.2";
import { Pools } from "../pools.mjs?v=0.1.2";
import { loc, warn } from "../util.mjs?v=0.1.2";
import { secondWindCost } from "../rules/economy.mjs?v=0.1.2";
import { avoidCost, healInjury, recharges, reopenTarget } from "../rules/harm.mjs?v=0.1.2";

export class DnmActor extends Actor {
  /** @inheritDoc */
  async _preCreate(data, options, user) {
    if ( (await super._preCreate(data, options, user)) === false ) return false;
    const updates = {};
    if ( !data.img || (data.img === CONST.DEFAULT_TOKEN) ) {
      updates.img = iconFor(this.type);
      if ( !data.prototypeToken?.texture?.src ) updates["prototypeToken.texture.src"] = updates.img;
    }
    if ( this.type === "character" ) {
      updates.prototypeToken = foundry.utils.mergeObject({ actorLink: true, disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY, sight: { enabled: true } }, data.prototypeToken ?? {});
      if ( updates["prototypeToken.texture.src"] ) foundry.utils.setProperty(updates.prototypeToken, "texture.src", updates["prototypeToken.texture.src"]);
      delete updates["prototypeToken.texture.src"];
    }
    this.updateSource(updates);
  }

  /** @inheritDoc */
  async _preUpdate(changes, options, user) {
    if ( (await super._preUpdate(changes, options, user)) === false ) return false;
    // Reaching 0 Spirit exhausts a character, however it was spent (PG 80).
    if ( this.type !== "character" ) return;
    const spirit = foundry.utils.getProperty(changes, "system.spirit.value");
    if ( (spirit === 0) && (this.system.spirit.value > 0) && !this.system.exhaustion.active ) foundry.utils.setProperty(changes, "system.exhaustion.active", true);
  }

  /** The number this actor rolls with for an attribute or a skill. */
  score(kind, key) {
    const s = this.system;
    if ( this.type === "npc" ) {
      const own = s[kind === "attribute" ? "attributes" : "skills"][key]?.value;
      if ( own !== null && own !== undefined ) return own;
      return s.primary[kind] === key ? s.primary[`${kind}Value`] : s.default[`${kind}Value`];
    }
    return s[kind === "attribute" ? "attributes" : "skills"]?.[key]?.value ?? 0;
  }

  get canRoll() { return ["character", "npc"].includes(this.type); }

  /** Every truth about this actor: written ones, those its origin, archetypes and temperament give, and injuries. */
  get allTruths() {
    const list = (this.system.truths ?? []).filter(t => t.text).map(t => ({ text: t.text, effect: t.effect, count: t.count, from: "own" }));
    for ( const item of this.items ) {
      if ( ["origin", "archetype", "temperament"].includes(item.type) && item.system.truth ) list.push({ text: item.system.truth, effect: "", count: 1, from: item.type });
      if ( (item.type === "injury") && !item.system.delayed ) list.push({ text: item.name, effect: "", count: 1, from: "injury" });
    }
    return list;
  }

  /** Protection from worn armor, ordinary and against Breaker weapons. The best piece counts. */
  get protection() {
    const worn = this.items.filter(i => (i.type === "armor") && i.system.equipped && !i.system.sacrificed).map(i => i.system.protection);
    const base = this.system.protection ? [this.system.protection] : [];
    const all = [...worn, ...base];
    return { value: Math.max(0, ...all.map(p => p.value)), breaker: Math.max(0, ...all.map(p => p.breaker)) };
  }

  async spendSpirit(amount) {
    if ( amount <= 0 ) return true;
    const { value } = this.system.spirit;
    if ( value < amount ) { warn("Spirit.short", { need: amount, have: value }); return false; }
    await this.update({ "system.spirit.value": value - amount });
    return true;
  }

  async gainSpirit(amount, { endExhaustion = false } = {}) {
    const { value, max } = this.system.spirit;
    const updates = { "system.spirit.value": Math.max(value, Math.min(max, value + amount)) };
    if ( endExhaustion ) updates["system.exhaustion.active"] = false;
    return this.update(updates);
  }

  /** Spirit now, Threat for it. Once per scene unless the world setting says otherwise (PG 77, 82). */
  async adrenaline(spirit) {
    if ( this.system.exhaustion.active ) return warn("Adrenaline.exhausted");
    const often = game.settings.get(SYSTEM_ID, "adrenalineAlways");
    if ( !often && this.getFlag(SYSTEM_ID, "adrenaline") ) return warn("Adrenaline.used");
    const cost = secondWindCost(spirit);
    if ( !(await Pools.change({ threat: cost })) ) return null;
    await this.gainSpirit(spirit);
    await this.setFlag(SYSTEM_ID, "adrenaline", true);
    const rivals = game.actors.filter(a => (a.type === "character") && a.hasPlayerOwner && a.system.bonds.some(b => (b.uuid === this.uuid) && (b.kind === "rivalry") && !b.departed));
    for ( const rival of rivals ) await Pools.giveSpirit(rival.uuid, 1);
    await this.report("Adrenaline.done", { spirit, threat: cost, rivals: rivals.map(r => r.name).join(", ") }, rivals.length ? "Adrenaline.rivals" : null);
    return true;
  }

  /** A line in chat saying what happened. */
  async report(key, data = {}, second = null) {
    const lines = [key, second].filter(Boolean).map(k => `<p>${foundry.utils.escapeHTML(loc(k, { name: this.name, ...data }))}</p>`);
    return ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor: this }), content: `<div class="dnm-note">${lines.join("")}</div>` });
  }

  /** Suffer an Injury. It defeats the character, and re-opens the worst one that was being treated (PG 87-88). */
  async takeInjury({ name, rating = 1, nonLethal = false, deadly = false, delayed = false, count = 1 }) {
    const reopened = delayed ? null : reopenTarget(this.injuries);
    if ( reopened ) await this.items.get(reopened).update({ "system.state": "untreated", "system.bedsDone": 0 });
    await this.createEmbeddedDocuments("Item", Array.from({ length: count }, () => ({
      type: "injury", name: name || loc("Injury.unnamed"), system: { rating, nonLethal, deadly, delayed }
    })));
    if ( delayed ) return;
    if ( this.type === "character" ) await this.update({ "system.defeated": true, "system.dying": deadly });
    else if ( this.system.injuriesToDefeat && (this.type === "npc") ) await this.update({ "system.injuriesToDefeat.value": this.system.injuriesToDefeat.value + count });
  }

  get injuries() {
    return this.items.filter(i => i.type === "injury").map(i => ({ id: i.id, name: i.name, ...i.system.toObject() }));
  }

  avoidCost(rating, breaker = false) {
    const p = this.protection;
    return avoidCost({ rating, protection: p.value, breakerProtection: p.breaker, breaker });
  }

  /** Everything a rest does except the Spirit, which can be shared: recharging, healing, waking (PG 78-80, 88). */
  async recover(rest, { fullDay = false } = {}) {
    const items = [], gone = [];
    let threat = 0, recharged = 0;
    for ( const item of this.items ) {
      const s = item.system;
      if ( (item.type === "injury") && !s.delayed && (rest === "bed") ) {
        const healed = healInjury(s, { fullDay });
        threat += healed.threat;
        if ( healed.healed ) gone.push(item.id);
        else items.push({ _id: item.id, "system.rating": healed.rating, "system.bedsDone": healed.bedsDone ?? s.bedsDone, "system.untreatedBeds": healed.untreatedBeds ?? s.untreatedBeds });
      }
      else if ( s.power && !s.power.charged && recharges(rest, s.power.recharge) && !s.fromSupply ) {
        items.push({ _id: item.id, "system.power.charged": true });
        recharged++;
      }
      else if ( (item.type === "talent") && s.uses.max && recharges(rest, s.uses.per) ) items.push({ _id: item.id, "system.uses.value": s.uses.max });
    }
    if ( items.length ) await this.updateEmbeddedDocuments("Item", items);
    if ( gone.length ) await this.deleteEmbeddedDocuments("Item", gone);
    if ( threat ) await Pools.change({ threat });
    return { healed: gone.length, threat, recharged };
  }
}
