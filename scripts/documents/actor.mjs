import { SYSTEM_ID, iconFor } from "../config.mjs?v=0.1.7";
import { Pools } from "../pools.mjs?v=0.1.7";
import { loc, warn } from "../util.mjs?v=0.1.7";
import { secondWindCost } from "../rules/economy.mjs?v=0.1.7";
import { avoidCost, healInjury, recharges, reopenTarget } from "../rules/harm.mjs?v=0.1.7";
import { groupLoss, promote, rebuild, splitThreat, swapParts } from "../rules/npc.mjs?v=0.1.7";
import { splitAvoid } from "../rules/vehicle.mjs?v=0.1.7";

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
    if ( this.type === "vehicle" ) Object.assign(updates, { "prototypeToken.actorLink": true, "prototypeToken.disposition": data.prototypeToken?.disposition ?? CONST.TOKEN_DISPOSITIONS.NEUTRAL });
    this.updateSource(updates);
  }

  /** @inheritDoc */
  async _preUpdate(changes, options, user) {
    if ( (await super._preUpdate(changes, options, user)) === false ) return false;
    if ( this.type === "npc" ) { this.#promote(changes); this.#rebuild(changes, options); }
    // Reaching 0 Spirit exhausts a character, however it was spent (PG 80).
    if ( this.type !== "character" ) return;
    const spirit = foundry.utils.getProperty(changes, "system.spirit.value");
    if ( (spirit === 0) && (this.system.spirit.value > 0) && !this.system.exhaustion.active ) foundry.utils.setProperty(changes, "system.exhaustion.active", true);
  }

  /** A normal NPC made major starts from the numbers it had, so nothing has to be written twice (GM 129). */
  #promote(changes) {
    const tier = foundry.utils.getProperty(changes, "system.tier"), s = this.system._source;
    if ( !tier || (tier === "normal") || (s.tier !== "normal") ) return;
    const values = scores => Object.fromEntries(Object.entries(scores).map(([k, v]) => [k, v.value]));
    const made = promote({ attributes: values(s.attributes), skills: values(s.skills), base: s.default, truths: s.truths.length, injuries: s.injuriesToDefeat.max, threat: s.personalThreat.max });
    const wrap = scores => Object.fromEntries(Object.entries(scores).map(([k, value]) => [k, { value }]));
    foundry.utils.mergeObject(changes, { system: {
      attributes: wrap(made.attributes), skills: wrap(made.skills), injuriesToDefeat: { max: made.injuries },
      personalThreat: { max: made.threat, value: s.personalThreat.max ? s.personalThreat.value : made.threat }
    } });
  }

  /** A Waker's numbers follow its size, and its action table its function (GM 160-167). Numbers sent in the same change win. */
  #rebuild(changes, options) {
    const s = this.system._source, sent = foundry.utils.getProperty(changes, "system.waker") ?? {};
    const tier = foundry.utils.getProperty(changes, "system.tier") ?? s.tier, born = (tier === "waker") && (s.tier !== "waker");
    if ( (tier !== "waker") || options.dnmKeepParts ) return;
    const blank = born && [...Object.values(s.attributes), ...Object.values(s.skills)].every(v => v.value === null);
    const size = sent.size ?? s.waker.size, resized = blank || (!born && (size !== s.waker.size));
    if ( resized ) {
      // A new Waker takes the book's numbers over the ones it would have been promoted with.
      const made = rebuild(size, sent.condition ?? s.waker.condition), system = changes.system ??= {};
      changes.system = blank ? foundry.utils.mergeObject(system, made) : foundry.utils.mergeObject(made, system);
    }
    const kinds = [];
    if ( resized ) kinds.push("size");
    if ( blank || (!born && sent.function && (sent.function !== s.waker.function)) ) kinds.push("function");
    if ( kinds.length ) options.dnmParts = kinds;
  }

  /** @inheritDoc */
  _onUpdate(changes, options, userId) {
    super._onUpdate(changes, options, userId);
    if ( options.dnmParts && (userId === game.user.id) ) this.#swapParts(options.dnmParts);
  }

  /** Take off the parts of the old size or function and put on the new ones, copied from the compendium. */
  async #swapParts(kinds) {
    const partOf = item => item.getFlag(SYSTEM_ID, "waker") ?? null;
    let parts = [];
    // The system's own compendium, or else the one this world's importer filled, or else the Items tab.
    for ( const id of [`${SYSTEM_ID}.dnm-npc-parts`, "world.dnm-npc-parts"] ) if ( !parts.length ) parts = (await game.packs.get(id)?.getDocuments() ?? []).filter(partOf);
    if ( !parts.length ) parts = game.items.filter(partOf);
    if ( !parts.length ) return warn("Waker.noParts");
    const own = this.items.map(i => ({ id: i.id, name: i.name, type: i.type, part: partOf(i), ranged: (i.type === "action") && (i.system.range.from !== null) }));
    const list = parts.map(p => ({ name: p.name, type: p.type, part: partOf(p), item: p }));
    for ( const kind of kinds ) {
      const { remove, add, kept } = swapParts(kind, this.system.waker[kind], own, list);
      if ( remove.length ) await this.deleteEmbeddedDocuments("Item", remove);
      if ( add.length ) await this.createEmbeddedDocuments("Item", add.map(p => game.items.fromCompendium(p.item)));
      if ( kept ) ui.notifications.info(loc("Waker.keptActions", { name: this.name }));
      const truths = add.flatMap(p => p.part.truths ?? []);
      if ( kind === "size" ) {
        const old = this.system.toObject().truths;
        await this.update({ "system.truths": [...truths.map(text => ({ text, origin: "waker" })), ...old.filter(t => t.origin !== "waker")] });
      }
    }
    return this;
  }

  /** An NPC's injuries are counted as they are written down and as they are struck off. */
  #countInjuries(collection, documents, change, userId) {
    if ( (this.type !== "npc") || (collection !== "items") || (userId !== game.user.id) ) return;
    const n = documents.filter(i => i.type === "injury").length;
    if ( n ) this.update({ "system.injuriesToDefeat.value": Math.max(0, this.system.injuriesToDefeat.value + (n * change)) });
  }

  /** @inheritDoc */
  _onCreateDescendantDocuments(parent, collection, documents, data, options, userId) {
    super._onCreateDescendantDocuments(parent, collection, documents, data, options, userId);
    this.#countInjuries(collection, documents, 1, userId);
  }

  /** @inheritDoc */
  _onDeleteDescendantDocuments(parent, collection, documents, ids, options, userId) {
    super._onDeleteDescendantDocuments(parent, collection, documents, ids, options, userId);
    this.#countInjuries(collection, documents, -1, userId);
  }

  /** Normal NPCs roll one of two pairs of numbers, whatever the attribute and skill (GM 127). */
  get hasPairs() { return (this.type === "npc") && this.system.isNormal; }

  /**
   * The number this actor rolls with for an attribute or a skill. Null when it has none and cannot roll it.
   * @param {"main"|"default"} [pair]  For a normal NPC: what it is good at, or anything else.
   */
  score(kind, key, pair = "main") {
    const s = this.system;
    if ( this.hasPairs ) return s[pair === "default" ? "default" : "primary"][`${kind}Value`];
    const value = s[kind === "attribute" ? "attributes" : "skills"]?.[key]?.value;
    return value ?? (this.type === "npc" ? null : 0);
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

  /** How an NPC would pay this much Threat, or null when it cannot. */
  threatFor(cost) {
    const { personalThreat, allied } = this.system;
    return splitThreat(cost, { personal: personalThreat.value, pool: Pools.threat, allied });
  }

  /** Pay Threat as an NPC. Returns what was paid from where, to give back later, or null when it could not be. */
  async payThreat(cost) {
    const paid = this.threatFor(cost);
    if ( !paid ) return warn("Pools.shortThreat");
    if ( !(await Pools.change({ threat: paid.pool })) ) return null;
    if ( paid.personal ) await this.update({ "system.personalThreat.value": this.system.personalThreat.value - paid.personal });
    return paid;
  }

  async returnThreat({ personal, pool }) {
    if ( !(await Pools.change({ threat: 0 - pool })) ) return false;
    if ( personal ) await this.update({ "system.personalThreat.value": this.system.personalThreat.value + personal });
    return true;
  }

  /** Whoever sits in this seat of a vehicle and still exists. */
  crewIn(role) {
    return (this.system.crew ?? []).filter(c => c.role === role).map(c => fromUuidSync(c.uuid)).filter(a => a?.canRoll);
  }

  /** What this actor can avoid an injury with: Spirit, Threat, or for a vehicle its Resilient points and its pilot's (PG 87, 174, 176). */
  avoidMeans(cost) {
    if ( this.type === "character" ) return { can: this.system.spirit.value >= cost, have: this.system.spirit.value, kind: "spirit" };
    if ( this.type === "npc" ) return { can: !!this.threatFor(cost), have: this.system.personalThreat.value + Pools.threat, kind: this.system.allied ? "ally" : "threat" };
    const pilot = this.crewIn("pilot")[0], own = this.system.resilient?.value ?? 0;
    const plan = splitAvoid(cost, { resilient: own, pilot: Infinity });
    return { can: !plan.pilot || !!pilot?.avoidMeans(plan.pilot).can, have: own, kind: "vehicle", plan, pilot };
  }

  /** Pay to avoid an injury. */
  async payToAvoid(cost) {
    const means = this.avoidMeans(cost);
    if ( !means.can ) return false;
    if ( means.kind === "spirit" ) return this.spendSpirit(cost);
    if ( means.kind !== "vehicle" ) return !!(await this.payThreat(cost));
    const { resilient, pilot } = means.plan;
    if ( pilot && !means.pilot.isOwner ) { warn("Vehicle.pilotPays", { pilot: means.pilot.name }); return false; }
    if ( pilot && !(await means.pilot.payToAvoid(pilot)) ) return false;
    if ( resilient ) await this.update({ "system.resilientSpent": this.system.resilientSpent + resilient });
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

  /** Suffer an Injury. It defeats the character, and re-opens the worst one that was being treated (PG 87-88). In a group it takes one of them out (GM 128). */
  async takeInjury({ name, rating = 1, nonLethal = false, deadly = false, delayed = false, count = 1 }) {
    if ( this.hasPairs && (this.system.group.size > 1) ) {
      const left = groupLoss(this.system.group.size, count);
      await this.update({ "system.group.size": left.size });
      if ( !(count = left.injuries) ) return;
    }
    const reopened = delayed ? null : reopenTarget(this.injuries);
    if ( reopened ) await this.items.get(reopened).update({ "system.state": "untreated", "system.bedsDone": 0 });
    await this.createEmbeddedDocuments("Item", Array.from({ length: count }, () => ({
      type: "injury", name: name || loc("Injury.unnamed"), system: { rating, nonLethal, deadly, delayed }
    })));
    if ( delayed ) return;
    if ( this.type === "character" ) await this.update({ "system.defeated": true, "system.dying": deadly });
  }

  /** Use an ability, or an action that needs no dice: pay for it and say so in chat. */
  async useFeature(item) {
    const { cost } = item.system, threat = typeof cost === "number" ? cost : cost.threat;
    if ( threat && !(await this.payThreat(threat)) ) return null;
    const text = await foundry.applications.ux.TextEditor.implementation.enrichHTML(item.system.description, { relativeTo: item });
    const content = `<div class="dnm-note"><p><strong>${foundry.utils.escapeHTML(item.name)}</strong>${threat ? ` (${loc("Fact.threat", { n: threat })})` : ""}</p>${text}</div>`;
    return ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor: this }), content }, { messageMode: game.settings.get("core", "messageMode") });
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
