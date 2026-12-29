/** The vehicle sheet: what it is, who is aboard and what they can do with it (Player's Guide 172-176). */
import { COVER, SEATS } from "../config.mjs?v=0.1.7";
import { ask, attackParts, choices, enrich, esc, loc, template, warn } from "../util.mjs?v=0.1.7";
import { myActor, openRoll } from "../rolls.mjs?v=0.1.7";
import { ram, repair } from "../apps/dialogs.mjs?v=0.1.7";
import { DnmActorSheet, PARTIALS } from "./actor-base.mjs?v=0.1.7";
import { ACTOR_FIELDS } from "./fields.mjs?v=0.1.7";

const HOLDS = ["weapon", "gear", "injury"];

export class VehicleSheet extends DnmActorSheet {
  static DEFAULT_OPTIONS = {
    classes: ["dnm-vehicle"], position: { width: 760, height: 820 },
    actions: { drive: VehicleSheet.#onDrive, ram: VehicleSheet.#onRam, mend: VehicleSheet.#onMend, resilient: VehicleSheet.#onResilient }
  };

  static TABS = [["vehicle", "ra-wrench"], ["details", "ra-quill-ink"]];
  static LISTS = ["truths", "crew"];
  static FIELDS = ACTOR_FIELDS.vehicle;

  static PARTS = {
    head: { template: template("actor/vehicle-head") },
    body: { template: template("actor/vehicle-body"), templates: PARTIALS, scrollable: [".dnm-scroll"] }
  };

  /** Whoever sits at the wheel or the guns may use them, also when the vehicle is not theirs to change. */
  get freeActions() {
    const free = [...super.freeActions, "mend"];
    if ( this.#mine("pilot").length ) free.push("drive", "ram");
    if ( this.#gunners.length ) free.push("useItem");
    return free;
  }

  #mine(role) { return this.document.crewIn(role).filter(a => a.isOwner); }

  /** The gunners, or the pilot when nobody else is there to shoot. */
  get #gunners() {
    const all = this.document.crewIn("gunner"), mine = all.filter(a => a.isOwner);
    return all.length ? mine : this.#mine("pilot");
  }

  /** @inheritDoc */
  async _prepareContext(options) {
    const actor = this.document, s = actor.system, crew = s._source.crew;
    const cards = await Promise.all(this.itemsOf("weapon").map(i => this.card(i))), shoots = this.#gunners.length > 0;
    return Object.assign(await super._prepareContext(options), {
      limited: actor.limited, defeated: s.defeated, mends: true, mayDrive: this.#mine("pilot").length > 0,
      hits: this.points(s.injuriesToDefeat.value, s.injuriesToDefeat.max), resilient: this.points(s.resilient.value, s.resilient.max),
      qualities: attackParts(s, "vehicle").qualities, hasCover: ["covered", "concealed"].includes(s.cover.type),
      crew: crew.map((c, index) => {
        const who = fromUuidSync(c.uuid);
        return { ...c, index, name: who?.name ?? c.name, img: who?.img, gone: !who };
      }),
      aboard: loc("Vehicle.aboard", { n: crew.length, max: s.passengers }), crowded: crew.length > s.passengers,
      cards: cards.map(c => ({ ...c, canAttack: shoots || this.isEditable })), gear: await Promise.all(this.itemsOf("gear").map(i => this.row(i))),
      choices: { covers: choices(COVER, "Cover"), seats: choices(SEATS, "Seat"), ...this.truthChoices },
      description: await enrich(s.description, actor)
    });
  }

  /** A mounted weapon is fired by a gunner: Quickness and Fight (PG 173). */
  async rollItem(item) {
    const shooters = this.#gunners;
    if ( !shooters.length ) return warn("Vehicle.noGunner");
    const shooter = shooters.length > 1 ? await this.#choose(shooters) : shooters[0];
    return shooter ? openRoll(shooter, { itemId: item.id, attribute: "quickness", skill: "fight", vehicle: this.document.uuid }) : null;
  }

  async #choose(actors) {
    const options = actors.map(a => `<option value="${esc(a.uuid)}">${esc(a.name)}</option>`).join("");
    const uuid = await ask({
      title: loc("Vehicle.whoShoots"), content: `<label class="dnm-row" data-tooltip="${esc(loc("Vehicle.gunnerTip"))}"><span>${esc(loc("Seat.gunner"))}</span><select name="uuid" autofocus>${options}</select></label>`,
      buttons: [{ action: "ok", label: loc("Do.attack"), tip: loc("Tip.attack"), icon: "ra ra-crossed-swords", default: true, callback: (e, b) => b.form.elements.uuid.value }]
    });
    return actors.find(a => a.uuid === uuid) ?? null;
  }

  /* -------------------------------------------- */
  /*  Drops                                       */
  /* -------------------------------------------- */

  /** @inheritDoc */
  async _onDropItem(event, item) {
    const actor = this.document;
    if ( !actor.isOwner ) return null;
    if ( !HOLDS.includes(item.type) ) return warn("Vehicle.notHeld", { type: game.i18n.localize(`TYPES.Item.${item.type}`) });
    return super._onDropItem(event, item);
  }

  /** Whoever is dropped here climbs aboard. The first one drives. */
  async _onDropActor(event, other) {
    const actor = this.document, crew = actor.system._source.crew;
    if ( !actor.isOwner || crew.some(c => c.uuid === other.uuid) ) return null;
    if ( !other.canRoll ) return warn("Vehicle.notCrew");
    if ( other.pack ) return warn("Vehicle.notWorld");
    await actor.update({ "system.crew": [...crew, { uuid: other.uuid, name: other.name, role: crew.some(c => c.role === "pilot") ? "passenger" : "pilot" }] });
    return other;
  }

  /* -------------------------------------------- */
  /*  Buttons                                     */
  /* -------------------------------------------- */

  /** The pilot, if it is someone this user plays. Says why not otherwise. */
  #pilot() { return this.#mine("pilot")[0] ?? warn("Vehicle.noPilot"); }

  static #onDrive() {
    const pilot = this.#pilot();
    return pilot && openRoll(pilot, { attribute: "quickness", skill: "operate", vehicle: this.document.uuid, drive: true });
  }

  /** Ramming: Resolve and Operate, and the farther it came the harder it hits (PG 174). */
  static async #onRam() {
    const pilot = this.#pilot(), rating = pilot && await ram(this.document);
    if ( !rating ) return null;
    return openRoll(pilot, {
      attribute: "resolve", skill: "operate", difficulty: 1, vehicle: this.document.uuid, drive: true,
      strike: { injury: loc("Vehicle.crushed"), rating, breaker: true }, note: loc("Vehicle.ramNote", { name: this.document.name, rating })
    });
  }

  static #onMend() {
    const mender = myActor();
    return mender ? repair(this.document, mender, openRoll) : warn("Roll.noActor");
  }

  static #onResilient(event, target) {
    const { value, max } = this.document.system.resilient, n = Number(target.dataset.n);
    return this.document.update({ "system.resilientSpent": max - (n === value ? n - 1 : n) });
  }
}
