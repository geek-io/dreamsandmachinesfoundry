/** The window before the dice: everything that goes into a test, with a running summary (Player's Guide 62-74). */
import { ATTRIBUTES, SKILLS } from "../config.mjs?v=0.1.3";
import { choices, loc, party, template } from "../util.mjs?v=0.1.3";
import { compose, itemOf, pairName, performRoll } from "../rolls.mjs?v=0.1.3";
import { groupDefense } from "../rules/npc.mjs?v=0.1.3";
import { handling } from "../rules/vehicle.mjs?v=0.1.3";
import { Pools } from "../pools.mjs?v=0.1.3";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const LIMITS = { difficulty: [0, 9], range: [1, 5], extraMomentum: [0, 9], group: [0, 99] };

export class RollWindow extends HandlebarsApplicationMixin(ApplicationV2) {
  /** The attribute last rolled with each skill, and the other way round, for each actor. */
  static #pairs = new Map();

  static DEFAULT_OPTIONS = {
    id: "dnm-roll-{id}", tag: "form", classes: ["dnm", "dnm-light", "dnm-roll"],
    position: { width: 480, height: "auto" }, window: { resizable: true, icon: "ra ra-perspective-dice-random", contentClasses: ["dnm-roll-body"] },
    form: { handler: RollWindow.#onForm, submitOnChange: true, closeOnSubmit: false },
    actions: {
      pair: RollWindow.#onPair, pick: RollWindow.#onPick, step: RollWindow.#onStep, buy: RollWindow.#onBuy, truth: RollWindow.#onTruth, mode: RollWindow.#onMode,
      addHelper: RollWindow.#onAddHelper, removeHelper: RollWindow.#onRemoveHelper, roll: RollWindow.#onRoll
    }
  };

  static PARTS = { body: { template: template("apps/roll"), scrollable: [""] } };

  constructor(actor, test = {}, options = {}) {
    super(options);
    this.actor = actor;
    const pair = RollWindow.#pairs.get(actor.uuid) ?? {};
    const skill = test.skill ?? pair.skillFor?.[test.attribute] ?? pair.skill ?? "move";
    this.test = {
      difficulty: 1, range: 1, bought: 0, itemId: "", damageIndex: 0, discharge: false, trained: false, unbraced: false,
      truths: {}, talents: {}, helpers: [], pair: "main", group: 0, vehicle: null, strike: null, extraMomentum: 0, mode: "test", hidden: false, isFollowUp: false, contestOf: null, note: "",
      ...test, skill, attribute: test.attribute ?? pair.attributeFor?.[skill] ?? pair.attribute ?? "quickness"
    };
    if ( actor.type === "npc" ) this.#npcStart(test);
    if ( this.test.itemId && (test.difficulty === undefined) ) this.#attackDifficulty();
    this.#circumstances = this.#findCircumstances();
    for ( const c of this.#circumstances ) if ( c.on ) this.test.truths[c.key] = { effect: c.effect, count: c.count, text: c.text };
  }

  /** What the vehicle and the target add to the list of truths. Found once, when the window opens. */
  #circumstances = [];

  /** An NPC starts from its own complication range, a group's helpers and scores it has. */
  #npcStart(test) {
    const { system } = this.actor, t = this.test;
    t.range = test.range ?? system.range;
    if ( this.actor.hasPairs ) t.group = Math.max(0, system.group.size - 1);
    else for ( const [kind, keys] of [["attribute", ATTRIBUTES], ["skill", SKILLS]] ) {
      if ( this.actor.score(kind, t[kind]) === null ) t[kind] = keys.find(k => this.actor.score(kind, k) !== null) ?? t[kind];
    }
  }

  #findCircumstances() {
    const list = [], { test, actor } = this, add = (key, text, more = {}) => list.push({ key, text, effect: "harder", count: 1, on: true, ...more });
    const vehicle = test.vehicle ? fromUuidSync(test.vehicle) : null;
    if ( vehicle ) {
      const seats = vehicle.system.crew.filter(c => c.uuid === actor.uuid).map(c => c.role);
      // The pilot at the guns is doing both jobs. While driving, only the player knows, so that one starts unticked (PG 172).
      const shoots = !test.drive && seats.includes("pilot"), mayShoot = test.drive && !vehicle.system.crew.some(c => c.role === "gunner") && vehicle.items.some(i => i.type === "weapon");
      for ( const key of handling({ qualities: vehicle.system.qualities, role: test.drive ? "pilot" : "gunner", both: shoots || mayShoot }) ) add(key, loc(`Vehicle.hinder.${key}`), { on: (key !== "splitFocus") || shoots, from: "vehicle" });
      vehicle.allTruths.forEach((t, i) => add(`vehicle${i}`, t.text, { effect: t.from === "injury" ? "harder" : t.effect, count: t.count, on: t.from === "injury", from: "vehicle" }));
    }
    // A group that can defend itself is harder to hit. At range it needs cover, so that one starts unticked (GM 128).
    const target = itemOf(actor, test) ? game.user.targets.first()?.actor : null;
    const harder = target?.hasPairs ? groupDefense(target.system.group.size) : 0;
    if ( harder ) add("group", loc("Npc.groupOf", { name: target.name, n: target.system.group.size }), { count: harder, on: itemOf(actor, test).system.damage?.[0]?.mode === "melee", from: "group" });
    return list;
  }

  get title() { return loc("Roll.title", { name: this.actor.name }); }

  get #item() { return itemOf(this.actor, this.test); }

  /** Melee starts at Difficulty 1 and ranged at 2 (PG 85). An NPC's action has its own. */
  #attackDifficulty() {
    const item = this.#item;
    if ( !item || this.test.contestOf ) return;
    if ( item.type === "action" ) this.test.difficulty = item.system.difficulty;
    if ( item.type === "weapon" ) this.test.difficulty = item.system.damage[this.test.damageIndex]?.mode === "ranged" ? 2 : 1;
  }

  /** Truths that could matter: the actor's own and the scene's. Keyed so a tick survives a redraw. */
  #truths() {
    const own = this.actor.allTruths.map((t, i) => ({ ...t, key: `own${i}`, scene: false }));
    const scene = Pools.truths.map((t, i) => ({ text: t.text, effect: "", count: 1, key: `scene${i}`, scene: true }));
    return [...this.#circumstances, ...own, ...scene].map(t => ({ ...t, state: this.test.truths[t.key]?.effect ?? "" }));
  }

  /** @inheritDoc */
  async _prepareContext() {
    const { actor, test } = this;
    const c = compose(actor, test), item = this.#item, npc = c.npc;
    const damage = ["weapon", "action"].includes(item?.type) ? item.system.damage : [];
    const have = npc ? actor.system.personalThreat.value + Pools.threat : actor.system.spirit.value, allied = npc && actor.system.allied;
    const mounted = test.vehicle ? fromUuidSync(test.vehicle)?.items.filter(i => i.type === "weapon") ?? [] : [];
    const usable = [...mounted, ...actor.items].filter(i => ["weapon", "gear", "action", "armor"].includes(i.type) && ((i.type !== "gear") || ["tool", "rig", "implant", "attachment", "consumable", "other"].includes(i.system.kind)) && !i.system.sacrificed);
    const range = 21 - c.range;
    const summary = [];
    if ( c.autoFail ) summary.push(loc("Roll.sum.autoFail", { type: loc(`Exhaustion.${actor.system.exhaustion.type}.name`) }));
    if ( npc && (c.spirit + c.threat) ) {
      const paid = actor.threatFor(c.spirit + c.threat);
      if ( paid?.personal ) summary.push(loc("Roll.sum.personal", { n: paid.personal }));
      if ( paid?.pool ) summary.push(loc(paid.pool > 0 ? "Roll.sum.threat" : "Roll.sum.npcCost", { n: Math.abs(paid.pool) }));
    }
    if ( !npc && c.spirit ) summary.push(loc("Roll.sum.spirit", { n: c.spirit }));
    if ( !npc && c.threat ) summary.push(loc("Roll.sum.threat", { n: c.threat }));
    if ( c.bonusMomentum ) summary.push(loc("Roll.sum.bonus", { n: c.bonusMomentum }));
    if ( (c.difficulty === 0) && !test.contestOf ) summary.push(loc("Roll.sum.zero"));
    const notes = c.notes.map(n => n.key === "tech" ? loc(n.trained ? "Roll.note.techTrained" : "Roll.note.tech", n)
      : loc(`Roll.note.${n.key}`, { type: loc(`Exhaustion.${n.type}.name`), attribute: loc(`Attribute.${test.attribute}`) }));
    return {
      rootId: this.id, actor, test, npc, item, damage: damage.length > 1 ? damage.map((d, i) => ({ value: i, label: `${loc(`Mode.${d.mode}`)}: ${d.injury} ${d.rating}${d.label ? ` (${d.label})` : ""}`, selected: i === test.damageIndex })) : null,
      pairs: actor.hasPairs ? ["main", "default"].map(key => ({ key, label: pairName(actor, key), tip: loc(`Npc.${key}Tip`), attribute: actor.score("attribute", "", key), skill: actor.score("skill", "", key), on: key === test.pair })) : null,
      groupMax: actor.hasPairs ? actor.system.group.size - 1 : 0,
      attributes: ATTRIBUTES.map(key => ({ key, label: loc(`Attribute.${key}`), tip: loc(`Tip.attribute.${key}`), value: actor.score("attribute", key), none: actor.score("attribute", key) === null, on: key === test.attribute })),
      skills: SKILLS.map(key => ({ key, label: loc(`Skill.${key}`), tip: loc(`Tip.skill.${key}`), value: actor.score("skill", key), none: actor.score("skill", key) === null, on: key === test.skill })),
      dice: Array.from({ length: 5 }, (_, i) => ({ n: i - 1, fixed: i < 2, on: i < c.dice, free: (i >= 2 + test.bought) && (i < c.dice) })),
      buyTip: loc(allied ? "Roll.buyAllyTip" : (npc ? "Roll.buyNpcTip" : "Roll.buyTip"), { have }), have: loc(allied ? "Roll.addsThreat" : (npc ? "Roll.haveThreat" : "Roll.haveSpirit"), { n: have }),
      defend: test.mode === "defend", isGM: game.user.isGM,
      items: [{ value: "", label: loc("Roll.noItem"), selected: !item }, ...usable.map(i => ({ value: i.id, label: i.usable ? i.name : loc("Roll.flat", { name: i.name }), selected: i.id === test.itemId, disabled: !i.usable }))],
      canDischarge: item?.system.power && (item.system.power.recharge !== "none") && item.system.power.charged && item.system.power.canDischarge,
      dischargeTip: loc(item?.type === "weapon" ? "Roll.dischargeWeaponTip" : "Roll.dischargeTip"),
      overTech: c.notes.some(n => n.key === "tech"), heavy: item?.hasQuality("heavy"),
      truths: this.#truths().map(t => ({ ...t, stateLabel: t.state ? loc(`Truth.${t.state}`) : loc("Roll.truthOff"), from: loc(`Roll.from.${t.scene ? "scene" : t.from}`), many: t.count > 1 ? t.count : 0 })),
      talents: actor.items.filter(i => ["talent", "ability"].includes(i.type) && (i.system.rules.length || i.system.cost.spirit || i.system.cost.threat || i.system.uses?.max)).map(i => ({
        id: i.id, name: i.name, on: !!test.talents[i.id], spent: !!(i.system.uses?.max && !i.system.uses.value),
        tip: i.system.rules.map(r => loc(`Rule.${r.key}`, { n: r.value }) + (r.when ? ` (${r.when})` : "")).join(" ") || loc("Roll.talentTip")
      })),
      helpers: test.helpers.map((h, i) => ({ ...h, index: i })), friends: Object.fromEntries(party(actor).map(a => [a.uuid, a.name])), canHelp: party(actor).length > test.helpers.length,
      attributeChoices: choices(ATTRIBUTES, "Attribute"), skillChoices: choices(SKILLS, "Skill"),
      shown: { dice: c.dice, difficulty: c.difficulty, range: range === 20 ? "20" : `${range}-20` }, changed: (c.difficulty !== null) && (c.difficulty !== test.difficulty),
      notes, summary, short: npc ? !actor.threatFor(c.spirit + c.threat) : c.spirit > have, shortText: loc(npc ? "Roll.shortThreat" : "Roll.short")
    };
  }

  static #onForm(event, form, formData) {
    const { helpers, talents, ...data } = foundry.utils.expandObject(formData.object);
    const itemBefore = this.test.itemId, damageBefore = this.test.damageIndex;
    Object.assign(this.test, data);
    this.test.damageIndex = Number(this.test.damageIndex) || 0;
    if ( talents ) this.test.talents = talents;
    if ( helpers ) this.test.helpers = Object.values(helpers);
    if ( this.test.itemId !== itemBefore ) Object.assign(this.test, { damageIndex: 0, discharge: false, trained: false, unbraced: false });
    if ( (this.test.itemId !== itemBefore) || (this.test.damageIndex !== damageBefore) ) {
      const item = this.#item;
      if ( item?.type === "weapon" ) this.test.skill = "fight";
      if ( item?.type === "action" ) Object.assign(this.test, { attribute: item.system.attribute || this.test.attribute, skill: item.system.skill || this.test.skill });
      if ( item?.system.helps?.skill ) this.test.skill = item.system.helps.skill;
      this.#attackDifficulty();
    }
    this.render();
  }

  static #onPair(event, target) { this.test.pair = target.dataset.pair; this.render(); }

  static #onPick(event, target) { this.test[target.dataset.kind] = target.dataset.key; this.render(); }

  static #onStep(event, target) {
    const { key, delta } = target.dataset, [min, max] = LIMITS[key];
    const most = key === "group" ? this.actor.system.group.size - 1 : max;
    this.test[key] = Math.max(min, Math.min(most, this.test[key] + Number(delta)));
    this.render();
  }

  static #onBuy(event, target) {
    const n = Number(target.dataset.n);
    this.test.bought = this.test.bought === n ? n - 1 : n;
    this.render();
  }

  /** One click makes the test easier, the next harder, the next leaves it alone. */
  static #onTruth(event, target) {
    const truth = this.#truths().find(t => t.key === target.dataset.key);
    if ( !truth ) return;
    const order = truth.effect === "harder" ? ["", "harder", "easier"] : ["", "easier", "harder"];
    const effect = order[(order.indexOf(truth.state) + 1) % 3];
    this.test.truths[truth.key] = { effect, count: truth.count, text: truth.text };
    this.render();
  }

  static #onMode(event, target) { this.test.mode = target.dataset.mode; this.render(); }

  static #onAddHelper() {
    const free = party(this.actor).find(a => !this.test.helpers.some(h => h.uuid === a.uuid));
    if ( free ) this.test.helpers.push({ uuid: free.uuid, attribute: this.test.attribute, skill: this.test.skill });
    this.render();
  }

  static #onRemoveHelper(event, target) { this.test.helpers.splice(Number(target.dataset.index), 1); this.render(); }

  static async #onRoll(event, target) {
    target.disabled = true;
    const { attribute, skill } = this.test;
    const pair = RollWindow.#pairs.get(this.actor.uuid) ?? { skillFor: {}, attributeFor: {} };
    pair.skillFor[attribute] = skill;
    pair.attributeFor[skill] = attribute;
    RollWindow.#pairs.set(this.actor.uuid, { ...pair, attribute, skill });
    if ( await performRoll(this.actor, this.test) ) this.close();
    else target.disabled = false;
  }
}
