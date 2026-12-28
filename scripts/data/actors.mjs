/** The four actor types (plan, section 3). */
import * as C from "../config.mjs?v=0.1.2";
import * as s from "./shapes.mjs?v=0.1.2";
import { derive } from "../rules/creation.mjs?v=0.1.2";

const { TypeDataModel } = foundry.abstract;

export class CharacterData extends TypeDataModel {
  static defineSchema() {
    return {
      pronouns: s.str(),
      attributes: s.keyed(C.ATTRIBUTES, () => s.group({ value: s.num(6, { min: 1, max: 16 }) })),
      skills: s.keyed(C.SKILLS, () => s.group({ value: s.num(1, { min: 1, max: 6 }) })),
      spirit: s.group({ value: s.num(3, { min: 0 }), bonus: s.num() }),
      supply: s.group({ value: s.num(1, { min: 0 }), bonus: s.num() }),
      techLevel: s.group({ bonus: s.num() }),
      coin: s.num(2, { min: 0 }), scards: s.num(0, { min: 0 }),
      growth: s.group({ value: s.num(0, { min: 0, max: 10 }), spent: s.num(0, { min: 0 }), log: s.list(s.group({ what: s.str(), cost: s.num(), note: s.str() })) }),
      exhaustion: s.group({ active: s.bool(), type: s.pick(C.EXHAUSTION) }),
      truths: s.list(s.truth()),
      goals: s.group({ short: s.str(), long: s.str() }),
      bonds: s.list(s.group({
        name: s.str(), uuid: s.str(), kind: s.pick(C.BOND_KINDS), note: s.str(), departed: s.pick(C.DEPARTED, ""),
        attribute: s.num(0, { min: 0 }), skill: s.num(0, { min: 0 })
      })),
      secretTruth: s.group({ text: s.str(), revealed: s.bool() }),
      defeated: s.bool(), dying: s.bool(), biography: s.html(), gmNotes: s.html()
    };
  }

  prepareDerivedData() {
    const items = Array.from(this.parent.items, i => ({
      name: i.name, type: i.type, modifiers: i.system.modifiers, equipped: i.system.equipped && !i.system.sacrificed,
      qualities: Array.isArray(i.system.qualities) ? i.system.qualities.map(q => q.key) : []
    }));
    const made = derive({
      resolve: this.attributes.resolve.value, operate: this.skills.operate.value, items,
      spiritBonus: this.spirit.bonus, supplyBonus: this.supply.bonus, techBonus: this.techLevel.bonus
    });
    Object.assign(this.spirit, made.spirit);
    Object.assign(this.supply, made.supply);
    Object.assign(this.techLevel, made.techLevel);
    this.supply.kind = this.parent.items.find(i => i.type === "origin")?.system.supplyKind ?? "any";
  }
}

export class NpcData extends TypeDataModel {
  static defineSchema() {
    return {
      tier: s.pick(C.TIERS), role: s.pick(C.NPC_ROLES), truths: s.list(s.truth()),
      primary: s.group({ attribute: s.pick(C.ATTRIBUTES), attributeValue: s.num(9, { min: 0 }), skill: s.pick(C.SKILLS), skillValue: s.num(2, { min: 0 }) }),
      default: s.group({ attributeValue: s.num(8, { min: 0 }), skillValue: s.num(1, { min: 0 }) }),
      attributes: s.keyed(C.ATTRIBUTES, () => s.group({ value: s.maybe({ min: 0 }) })),
      skills: s.keyed(C.SKILLS, () => s.group({ value: s.maybe({ min: 0 }) })),
      personalThreat: s.pool(),
      injuriesToDefeat: s.group({ value: s.num(0, { min: 0 }), max: s.num(1, { min: 1 }), note: s.str() }),
      protection: s.protection(), group: s.group({ size: s.num(1, { min: 1 }), leader: s.str() }),
      waker: s.group({ size: s.pick(C.WAKER.size), function: s.pick(C.WAKER.function), condition: s.pick(C.WAKER.condition, "intact") }),
      price: s.group({ coin: s.maybe({ min: 0 }), scards: s.maybe({ min: 0 }), rarity: s.maybe({ min: 1, max: 8 }) }),
      actionTable: s.bool(), description: s.html(), gmNotes: s.html()
    };
  }
}

export class VehicleData extends TypeDataModel {
  static defineSchema() {
    return {
      stock: s.stock(), truths: s.list(s.truth()), speed: s.num(1, { min: 0 }), scale: s.num(1, { min: 0 }), protection: s.protection(),
      cover: s.group({ type: s.pick(C.COVER), value: s.num(0, { min: 0 }) }), passengers: s.num(1, { min: 0 }), qualities: s.qualities(),
      crew: s.list(s.group({ uuid: s.str(), name: s.str(), role: s.pick(["pilot", "gunner", "passenger"]) })), drawnBy: s.num(0, { min: 0 }),
      description: s.html(), gmNotes: s.html()
    };
  }
  prepareDerivedData() {
    const tough = this.qualities.find(q => q.key === "tough")?.value ?? 0;
    const taken = this.parent.items.filter(i => i.type === "injury").length;
    this.injuriesToDefeat = { value: taken, max: Math.max(1, this.scale + tough) };
  }
}

export class SettlementData extends TypeDataModel {
  static defineSchema() {
    return {
      tier: s.pick(["outpost", "village"]), spirit: s.pool(), rp: s.pool(), techLevel: s.num(0, { min: 0, max: 7 }),
      goals: s.group({ short: s.str(), long: s.str() }), truths: s.list(s.truth()), issues: s.strings(),
      slots: s.list(s.group({ structureId: s.str(), npcUuid: s.str(), note: s.str() })),
      residents: s.list(s.group({ uuid: s.str(), name: s.str(), bond: s.str(), note: s.str() })),
      description: s.html(), gmNotes: s.html()
    };
  }
}

export const ACTOR_MODELS = { character: CharacterData, npc: NpcData, vehicle: VehicleData, settlement: SettlementData };
