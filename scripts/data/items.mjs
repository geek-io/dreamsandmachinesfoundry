/** The fourteen item types (plan, section 4), plus the pages and descriptions they all carry. */
import * as C from "../config.mjs?v=0.1.9";
import * as s from "./shapes.mjs?v=0.1.9";

class ItemData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return { description: s.html(), source: s.source() };
  }
}

/** Items that are bought, carried and worn. */
class StockData extends ItemData {
  static defineSchema() {
    return { ...super.defineSchema(), category: s.pick(["", ...C.CATEGORIES], ""), stock: s.stock(), power: s.power() };
  }
  get powered() { return this.power.recharge !== "none"; }
  get techLevel() { return this.stock.techLevel; }
  get equipped() { return this.stock.equipped; }
}

export class OriginData extends ItemData {
  static defineSchema() {
    return {
      ...super.defineSchema(), truth: s.str(),
      attributes: s.keyed(C.ATTRIBUTES, () => s.num()), skills: s.keyed(C.SKILLS, () => s.num()),
      modifiers: s.modifiers(), supplyKind: s.pick(C.SUPPLY_KINDS), currency: s.pick(["coin", "scards"]),
      grants: s.grants(),
      choices: s.list(s.group({ kind: s.pick(["attributes", "skills", "talents"]), count: s.num(1, { min: 1 }), amount: s.num(1, { min: 1 }), options: s.strings() })),
      conduitOnly: s.bool()
    };
  }
}

export class ArchetypeData extends ItemData {
  static defineSchema() {
    return {
      ...super.defineSchema(), tier: s.pick(C.ARCHETYPE_TIERS), truth: s.str(),
      attributeSpread: s.group({ first: s.num(3), second: s.num(2), third: s.num(1) }), attributeOptions: s.strings(),
      skillSpread: s.group({ first: s.num(2), second: s.num(1), third: s.num(1) }), skillOptions: s.strings(),
      modifiers: s.modifiers(), coin: s.num(0, { min: 0 }), goal: s.str(), talentList: s.grants(),
      equipmentChoices: s.list(s.group({ label: s.str(), grants: s.grants() })),
      growthCost: s.num(3, { min: 0 }), requires: s.group({ origin: s.str(), archetype: s.str() }),
      notFirst: s.bool(), primary: s.bool(), settlementModifiers: s.group({ spirit: s.num(), rp: s.num() })
    };
  }
}

export class TemperamentData extends ItemData {
  static defineSchema() {
    return {
      ...super.defineSchema(), truth: s.str(), attribute: s.attributeKey(), freeAttributes: s.num(1, { min: 0 }),
      skillOptions: s.strings(), bondKind: s.pick(C.BOND_KINDS), drive: s.str(), exhaustion: s.pick(C.EXHAUSTION), attitude: s.str()
    };
  }
}

export class TalentData extends ItemData {
  static defineSchema() {
    return {
      ...super.defineSchema(), group: s.pick(C.TALENT_GROUPS), from: s.str(), requires: s.str(),
      ranks: s.group({ value: s.num(1, { min: 1 }), max: s.num(1, { min: 1 }) }),
      cost: s.group({ spirit: s.num(0, { min: 0 }), momentum: s.num(0, { min: 0 }), threat: s.num(0, { min: 0 }) }),
      uses: s.group({ value: s.num(0, { min: 0 }), max: s.num(0, { min: 0 }), per: s.pick(["", "scene", "session", ...C.RESTS], "") }),
      modifiers: s.modifiers(), hidden: s.bool(), wireWrap: s.bool(), vehicle: s.bool(), rules: s.rules()
    };
  }
}

export class AbilityData extends ItemData {
  static defineSchema() {
    return { ...super.defineSchema(), cost: s.group({ threat: s.num(0, { min: 0 }), momentum: s.num(0, { min: 0 }) }), rules: s.rules() };
  }
}

export class ActionData extends ItemData {
  static defineSchema() {
    return {
      ...super.defineSchema(), range: s.group({ from: s.maybe({ min: 1, max: 20 }), to: s.maybe({ min: 1, max: 20 }) }),
      attribute: s.attributeKey(), skill: s.skillKey(), difficulty: s.num(1, { min: 0 }),
      damage: s.list(s.damage()), qualities: s.qualities(), cost: s.num(0, { min: 0 })
    };
  }
}

export class WeaponData extends StockData {
  static defineSchema() {
    return {
      ...super.defineSchema(),
      damage: new foundry.data.fields.ArrayField(s.damage(), { initial: () => [{ label: "", mode: "melee", injury: "", rating: 1, count: 1, special: "" }] }),
      qualities: s.qualities(), ammoFor: s.str(), loaded: s.bool(true)
    };
  }
}

export class ArmorData extends StockData {
  static defineSchema() {
    return { ...super.defineSchema(), protection: s.protection(), qualities: s.qualities(), modifiers: s.modifiers(), sacrificed: s.bool() };
  }
}

export class GearData extends StockData {
  static defineSchema() {
    return {
      ...super.defineSchema(), kind: s.pick(C.GEAR_KINDS), uses: s.pool(), attachedTo: s.str(), implanted: s.bool(),
      helps: s.helps(), modifiers: s.modifiers(), price: s.str(), fromSupply: s.bool()
    };
  }
}

export class GlifData extends ItemData {
  static defineSchema() {
    return { ...super.defineSchema(), complexity: s.num(1, { min: 1, max: 4 }), navigation: s.bool(), combination: s.strings() };
  }
  prepareDerivedData() { this.threatToIgnore = this.complexity; }
}

export class PatternData extends ItemData {
  static defineSchema() {
    return {
      ...super.defineSchema(), kind: s.pick(["item", "nanogram"]), difficulty: s.num(1, { min: 0 }), atoma: s.str(), resultUuid: s.str(),
      nanogram: s.group({ kind: s.str(), attribute: s.attributeKey(), skill: s.skillKey() }),
      words: s.str(), gestures: s.str(), fragments: s.group({ found: s.num(0, { min: 0 }), needed: s.num(0, { min: 0 }) })
    };
  }
}

export class InjuryData extends ItemData {
  static defineSchema() {
    return {
      ...super.defineSchema(), rating: s.num(1, { min: 0 }), state: s.pick(["untreated", "treated"]),
      untreatedBeds: s.num(0, { min: 0 }), bedsDone: s.num(0, { min: 0 }), delayed: s.bool(), deadly: s.bool(), nonLethal: s.bool()
    };
  }
  prepareDerivedData() { this.bedsNeeded = this.rating * 2; }
}

export class StructureData extends ItemData {
  static defineSchema() {
    return {
      ...super.defineSchema(), techLevel: s.num(0, { min: 0, max: 7 }), scale: s.num(1, { min: 0 }), buildTime: s.str(), requires: s.str(),
      rpOverride: s.maybe({ min: 0 }), coinOverride: s.maybe({ min: 0 }), progress: s.num(0, { min: 0 }),
      improvements: s.list(s.group({ name: s.str(), text: s.str(), quest: s.str(), reward: s.str(), rpCost: s.num(), coinCost: s.num(), built: s.bool() })),
      eventTable: s.str()
    };
  }
  prepareDerivedData() {
    this.rpCost = this.rpOverride ?? (this.techLevel * this.scale);
    this.coinCost = this.coinOverride ?? (3 * this.techLevel);
  }
}

export class HazardData extends ItemData {
  static defineSchema() {
    return {
      ...super.defineSchema(), threatCost: s.num(0, { min: 0 }),
      test: s.group({ attribute: s.attributeKey(), skill: s.skillKey(), difficulty: s.num(1, { min: 0 }) }), damage: s.damage(), truth: s.str()
    };
  }
}

export const ITEM_MODELS = {
  origin: OriginData, archetype: ArchetypeData, temperament: TemperamentData, talent: TalentData, ability: AbilityData, action: ActionData,
  weapon: WeaponData, armor: ArmorData, gear: GearData, glif: GlifData, pattern: PatternData, injury: InjuryData,
  structure: StructureData, hazard: HazardData
};
