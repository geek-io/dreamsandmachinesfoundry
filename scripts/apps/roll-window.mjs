/** The window before the dice: everything that goes into a test, with a running summary (Player's Guide 62-74). */
import { ATTRIBUTES, SKILLS } from "../config.mjs?v=0.1.2";
import { choices, loc, party, template } from "../util.mjs?v=0.1.2";
import { compose, performRoll } from "../rolls.mjs?v=0.1.2";
import { Pools } from "../pools.mjs?v=0.1.2";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const LIMITS = { difficulty: [0, 9], range: [1, 5], extraMomentum: [0, 9] };

export class RollWindow extends HandlebarsApplicationMixin(ApplicationV2) {
  /** The attribute last rolled with each skill, and the other way round, for each actor. */
  static #pairs = new Map();

  static DEFAULT_OPTIONS = {
    id: "dnm-roll-{id}", tag: "form", classes: ["dnm", "dnm-light", "dnm-roll"],
    position: { width: 480, height: "auto" }, window: { resizable: true, icon: "ra ra-perspective-dice-random", contentClasses: ["dnm-roll-body"] },
    form: { handler: RollWindow.#onForm, submitOnChange: true, closeOnSubmit: false },
    actions: {
      pick: RollWindow.#onPick, step: RollWindow.#onStep, buy: RollWindow.#onBuy, truth: RollWindow.#onTruth, mode: RollWindow.#onMode,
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
      truths: {}, talents: {}, helpers: [], extraMomentum: 0, mode: "test", hidden: false, isFollowUp: false, contestOf: null, note: "",
      ...test, skill, attribute: test.attribute ?? pair.attributeFor?.[skill] ?? pair.attribute ?? "quickness"
    };
    if ( this.test.itemId && (test.difficulty === undefined) ) this.#attackDifficulty();
  }

  get title() { return loc("Roll.title", { name: this.actor.name }); }

  get #item() { return this.actor.items.get(this.test.itemId) ?? null; }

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
    return [...own, ...scene].map(t => ({ ...t, state: this.test.truths[t.key]?.effect ?? "" }));
  }

  /** @inheritDoc */
  async _prepareContext() {
    const { actor, test } = this;
    const c = compose(actor, test), item = this.#item, npc = c.npc;
    const damage = ["weapon", "action"].includes(item?.type) ? item.system.damage : [];
    const have = npc ? Pools.threat : actor.system.spirit.value;
    const usable = actor.items.filter(i => ["weapon", "gear", "action", "armor"].includes(i.type) && ((i.type !== "gear") || ["tool", "rig", "implant", "attachment", "consumable", "other"].includes(i.system.kind)) && !i.system.sacrificed);
    const range = 21 - c.range;
    const summary = [];
    if ( c.autoFail ) summary.push(loc("Roll.sum.autoFail", { type: loc(`Exhaustion.${actor.system.exhaustion.type}.name`) }));
    if ( c.spirit ) summary.push(loc(npc ? "Roll.sum.npcCost" : "Roll.sum.spirit", { n: c.spirit }));
    if ( c.threat ) summary.push(loc(npc ? "Roll.sum.npcCost" : "Roll.sum.threat", { n: c.threat }));
    if ( c.bonusMomentum ) summary.push(loc("Roll.sum.bonus", { n: c.bonusMomentum }));
    if ( (c.difficulty === 0) && !test.contestOf ) summary.push(loc("Roll.sum.zero"));
    const notes = c.notes.map(n => n.key === "tech" ? loc(n.trained ? "Roll.note.techTrained" : "Roll.note.tech", n)
      : loc(`Roll.note.${n.key}`, { type: loc(`Exhaustion.${n.type}.name`), attribute: loc(`Attribute.${test.attribute}`) }));
    return {
      rootId: this.id, actor, test, npc, item, damage: damage.length > 1 ? damage.map((d, i) => ({ value: i, label: `${loc(`Mode.${d.mode}`)}: ${d.injury} ${d.rating}${d.label ? ` (${d.label})` : ""}`, selected: i === test.damageIndex })) : null,
      attributes: ATTRIBUTES.map(key => ({ key, label: loc(`Attribute.${key}`), tip: loc(`Tip.attribute.${key}`), value: actor.score("attribute", key), on: key === test.attribute })),
      skills: SKILLS.map(key => ({ key, label: loc(`Skill.${key}`), tip: loc(`Tip.skill.${key}`), value: actor.score("skill", key), on: key === test.skill })),
      dice: Array.from({ length: 5 }, (_, i) => ({ n: i - 1, fixed: i < 2, on: i < c.dice, free: (i >= 2 + test.bought) && (i < c.dice) })),
      buyTip: loc(npc ? "Roll.buyNpcTip" : "Roll.buyTip", { have }), have: loc(npc ? "Roll.haveThreat" : "Roll.haveSpirit", { n: have }),
      defend: test.mode === "defend", isGM: game.user.isGM,
      items: [{ value: "", label: loc("Roll.noItem"), selected: !item }, ...usable.map(i => ({ value: i.id, label: i.usable ? i.name : loc("Roll.flat", { name: i.name }), selected: i.id === test.itemId, disabled: !i.usable }))],
      canDischarge: item?.system.power && (item.system.power.recharge !== "none") && item.system.power.charged && item.system.power.canDischarge,
      dischargeTip: loc(item?.type === "weapon" ? "Roll.dischargeWeaponTip" : "Roll.dischargeTip"),
      overTech: c.notes.some(n => n.key === "tech"), heavy: item?.hasQuality("heavy"),
      truths: this.#truths().map(t => ({ ...t, stateLabel: t.state ? loc(`Truth.${t.state}`) : loc("Roll.truthOff"), from: loc(`Roll.from.${t.scene ? "scene" : t.from}`) })),
      talents: actor.items.filter(i => ["talent", "ability"].includes(i.type) && (i.system.rules.length || i.system.cost.spirit || i.system.cost.threat || i.system.uses?.max)).map(i => ({
        id: i.id, name: i.name, on: !!test.talents[i.id], spent: !!(i.system.uses?.max && !i.system.uses.value),
        tip: i.system.rules.map(r => loc(`Rule.${r.key}`, { n: r.value }) + (r.when ? ` (${r.when})` : "")).join(" ") || loc("Roll.talentTip")
      })),
      helpers: test.helpers.map((h, i) => ({ ...h, index: i })), friends: Object.fromEntries(party(actor).map(a => [a.uuid, a.name])), canHelp: party(actor).length > test.helpers.length,
      attributeChoices: choices(ATTRIBUTES, "Attribute"), skillChoices: choices(SKILLS, "Skill"),
      shown: { dice: c.dice, difficulty: c.difficulty, range: range === 20 ? "20" : `${range}-20` }, changed: (c.difficulty !== null) && (c.difficulty !== test.difficulty),
      notes, summary, short: c.spirit > have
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

  static #onPick(event, target) { this.test[target.dataset.kind] = target.dataset.key; this.render(); }

  static #onStep(event, target) {
    const { key, delta } = target.dataset, [min, max] = LIMITS[key];
    this.test[key] = Math.max(min, Math.min(max, this.test[key] + Number(delta)));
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
