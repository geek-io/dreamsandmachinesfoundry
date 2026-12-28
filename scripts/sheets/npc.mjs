/** The NPC sheet: a stat card the GM can run from at a glance (Gamemaster's Guide 126-131, 160-168). */
import { NPC_ROLES, TIERS, WAKER } from "../config.mjs?v=0.1.6";
import { groupDefense } from "../rules/npc.mjs?v=0.1.6";
import { attackParts, choices, enrich, loc, template, warn } from "../util.mjs?v=0.1.6";
import { openRoll, pairName, rollAction } from "../rolls.mjs?v=0.1.6";
import { DnmActorSheet, PARTIALS } from "./actor-base.mjs?v=0.1.6";
import { ACTOR_FIELDS } from "./fields.mjs?v=0.1.6";

const HOLDS = ["action", "ability", "weapon", "armor", "gear", "glif", "injury"];

export class NpcSheet extends DnmActorSheet {
  static DEFAULT_OPTIONS = {
    classes: ["dnm-gm", "dnm-npc"], position: { width: 720, height: 820 },
    actions: { rollPair: NpcSheet.#onRollPair, pickAction: NpcSheet.#onPickAction, useFeature: NpcSheet.#onUseFeature }
  };

  static TABS = [["card", "ra-monster-skull"], ["details", "ra-quill-ink"]];
  static FIELDS = ACTOR_FIELDS.npc;

  static PARTS = {
    head: { template: template("actor/npc-head") },
    body: { template: template("actor/npc-body"), templates: PARTIALS, scrollable: [".dnm-scroll"] }
  };

  /** The action the d20 chose last. */
  #picked = null;

  /** @inheritDoc */
  async _prepareContext(options) {
    const actor = this.document, s = actor.system, now = actor.protection;
    const cards = await Promise.all([...this.itemsOf("weapon"), ...this.itemsOf("armor")].map(i => this.card(i)));
    const harder = actor.hasPairs ? groupDefense(s.group.size) : 0, waker = s.tier === "waker";
    return Object.assign(await super._prepareContext(options), {
      limited: actor.limited, defeated: s.defeated, waker, protection: now,
      pairs: actor.hasPairs ? ["main", "default"].map(key => {
        const path = key === "main" ? "primary" : "default";
        return { key, path, label: pairName(actor, key), tip: loc(`Npc.${key}Tip`), attribute: s._source[path].attributeValue, skill: s._source[path].skillValue };
      }) : null,
      ...this.scores(),
      hits: this.points(s.injuriesToDefeat.value, s.injuriesToDefeat.max), threats: this.points(s.personalThreat.value, s.personalThreat.max),
      showThreat: !!(s.personalThreat.max || s.personalThreat.value),
      groupNote: harder ? loc("Npc.groupHarder", { n: harder }) : "", conditionNote: waker ? loc(`Npc.condition.${s.waker.condition}`) : "",
      actions: await Promise.all(this.itemsOf("action").sort((a, b) => (a.system.range.from ?? 99) - (b.system.range.from ?? 99)).map(i => this.#action(i))),
      abilities: await Promise.all(this.itemsOf("ability").map(i => this.#ability(i))),
      cards, gear: await Promise.all([...this.itemsOf("gear"), ...this.itemsOf("glif")].map(i => this.row(i))),
      choices: {
        tiers: choices(TIERS, "Tier"), roles: choices(NPC_ROLES, "Role"), sizes: choices(WAKER.size, "Waker.size"),
        functions: choices(WAKER.function, "Waker.function"), conditions: choices(WAKER.condition, "Waker.condition"), ...this.truthChoices
      },
      description: await enrich(s.description, actor)
    });
  }

  async #action(item) {
    const s = item.system, { from, to } = s.range, test = [s.attribute && loc(`Attribute.${s.attribute}`), s.skill && loc(`Skill.${s.skill}`)].filter(Boolean).join(" + ");
    return {
      id: item.id, name: item.name, picked: item.id === this.#picked, rollable: item.rollable, cost: s.cost,
      range: from === null ? "" : (((to ?? from) === from) ? `${from}` : `${from}-${to}`),
      test: item.rollable ? [test, loc("Card.difficulty", { n: s.difficulty })].filter(Boolean).join(", ") : "",
      ...attackParts(s, "weapon"), text: await enrich(s.description, item)
    };
  }

  async #ability(item) {
    const { cost } = item.system, facts = ["threat", "momentum"].filter(k => cost[k]).map(k => loc(`Fact.${k}`, { n: cost[k] }));
    return { id: item.id, name: item.name, facts: facts.join(", "), text: await enrich(item.system.description, item) };
  }

  /** @inheritDoc */
  async _onDropItem(event, item) {
    const actor = this.document;
    if ( !actor.isOwner ) return null;
    if ( !HOLDS.includes(item.type) ) return warn("Npc.notHeld", { type: game.i18n.localize(`TYPES.Item.${item.type}`) });
    if ( (item.type === "injury") && (item.parent?.uuid !== actor.uuid) ) return actor.takeInjury({ name: item.name, ...item.system.toObject() });
    return super._onDropItem(event, item);
  }

  /* -------------------------------------------- */

  static #onRollPair(event, target) { return openRoll(this.document, { pair: target.dataset.pair }); }
  static #onUseFeature(event, target) { return this.document.useFeature(this.itemAt(target)); }

  /** Let the dice choose what it does this turn (GM 160). */
  static async #onPickAction() {
    this.#picked = (await rollAction(this.document))?.id ?? null;
    await this.render();
    this.element?.querySelector(".dnm-action.picked")?.scrollIntoView({ block: "nearest" });
  }
}
